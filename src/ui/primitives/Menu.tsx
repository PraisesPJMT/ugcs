import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import { SearchField } from './Field';
import styles from './Menu.module.css';

export interface MenuItemDef<V extends string = string> {
  value: V;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  /** Draw a divider above this item. */
  divider?: boolean;
  /** Group heading drawn above the first item of each group (OPS-09 modes). */
  group?: string;
  /** Why a disabled item is unavailable, shown under it ("Stabilize needs an RC link"). */
  reason?: string;
}

export interface MenuProps<V extends string> {
  items: MenuItemDef<V>[];
  selected?: V | undefined;
  onSelect: (value: V) => void;
  onClose?: () => void;
  /** listbox for Dropdown, menu for action menus. */
  role?: 'listbox' | 'menu';
  id?: string;
  'aria-label'?: string | undefined;
  /** Filter field at the top; typing narrows the items by label. */
  search?: { placeholder: string; shortcut?: string } | undefined;
}

/**
 * Figma: Menu 4:220 / Menu/Item 4:219. Flat overlay: surface/primary + 1 px
 * border/strong. Arrow keys move, Enter selects, Esc closes, letters jump.
 */
export function Menu<V extends string>({
  items,
  selected,
  onSelect,
  onClose,
  role = 'menu',
  id,
  search,
  ...aria
}: MenuProps<V>) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((i) => i.label.toLowerCase().includes(q)) : items;
  const enabled = shown.filter((i) => !i.disabled);
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      enabled.findIndex((i) => i.value === selected),
    ),
  );
  const ref = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (search) searchRef.current?.querySelector('input')?.focus();
    else ref.current?.focus();
  }, [search]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setActive((a) => (a + 1) % enabled.length);
    else if (e.key === 'ArrowUp') setActive((a) => (a - 1 + enabled.length) % enabled.length);
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(enabled.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') {
      const item = enabled[active];
      if (item) onSelect(item.value);
    } else if (e.key === 'Escape' || e.key === 'Tab') onClose?.();
    else if (search) return;
    else {
      const i = enabled.findIndex((it) => it.shortcut?.toLowerCase() === e.key.toLowerCase());
      if (i >= 0 && enabled[i]) onSelect(enabled[i].value);
      return;
    }
    e.preventDefault();
  };

  const activeValue = enabled[Math.min(active, enabled.length - 1)]?.value;
  const list = (
    <ul
      ref={ref}
      id={id}
      role={role}
      tabIndex={-1}
      className={styles.menu}
      aria-activedescendant={activeValue ? `${id ?? 'menu'}-${activeValue}` : undefined}
      onKeyDown={onKey}
      {...(search ? {} : aria)}
    >
      {shown.map((item, n) => {
        const isSel = item.value === selected;
        const header = item.group && item.group !== shown[n - 1]?.group ? item.group : null;
        return [
          item.divider && <hr key={`${item.value}-div`} className={styles.divider} />,
          header && (
            <li
              key={`${item.value}-group`}
              role="presentation"
              className={cx(styles.group, 'ugcs-type-label-instrument')}
            >
              {header}
            </li>
          ),
          <li
            key={item.value}
            id={`${id ?? 'menu'}-${item.value}`}
            role={role === 'listbox' ? 'option' : 'menuitemradio'}
            aria-selected={role === 'listbox' ? isSel : undefined}
            aria-checked={role === 'menu' ? isSel : undefined}
            aria-disabled={item.disabled || undefined}
            className={cx(
              styles.item,
              item.value === activeValue && styles.active,
              'ugcs-type-body-default',
            )}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => !item.disabled && onSelect(item.value)}
          >
            {isSel && <Icon name="check" />}
            <span className={styles.label}>{item.label}</span>
            {item.shortcut && (
              <span className={cx(styles.shortcut, 'ugcs-type-readout-xs')}>{item.shortcut}</span>
            )}
          </li>,
          item.disabled && item.reason && (
            <li
              key={`${item.value}-reason`}
              role="presentation"
              className={cx(styles.reason, 'ugcs-type-body-dense')}
            >
              {item.reason}
            </li>
          ),
        ];
      })}
    </ul>
  );
  if (!search) return list;
  return (
    <div className={styles.searchMenu} role="group" {...aria}>
      <div
        ref={searchRef}
        className={styles.search}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Home', 'End'].includes(e.key)) onKey(e);
        }}
      >
        <SearchField
          value={query}
          onChange={(v) => {
            setQuery(v);
            setActive(0);
          }}
          placeholder={search.placeholder}
          label={search.placeholder}
          {...(search.shortcut ? { shortcut: search.shortcut } : {})}
        />
      </div>
      {list}
    </div>
  );
}
