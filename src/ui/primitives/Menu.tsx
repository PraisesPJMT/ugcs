import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import styles from './Menu.module.css';

export interface MenuItemDef<V extends string = string> {
  value: V;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  /** Draw a divider above this item. */
  divider?: boolean;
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
  ...aria
}: MenuProps<V>) {
  const enabled = items.filter((i) => !i.disabled);
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      enabled.findIndex((i) => i.value === selected),
    ),
  );
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => ref.current?.focus(), []);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setActive((a) => (a + 1) % enabled.length);
    else if (e.key === 'ArrowUp') setActive((a) => (a - 1 + enabled.length) % enabled.length);
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(enabled.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') {
      const item = enabled[active];
      if (item) onSelect(item.value);
    } else if (e.key === 'Escape' || e.key === 'Tab') onClose?.();
    else {
      const i = enabled.findIndex((it) => it.shortcut?.toLowerCase() === e.key.toLowerCase());
      if (i >= 0 && enabled[i]) onSelect(enabled[i].value);
      return;
    }
    e.preventDefault();
  };

  const activeValue = enabled[active]?.value;
  return (
    <ul
      ref={ref}
      id={id}
      role={role}
      tabIndex={-1}
      className={styles.menu}
      aria-activedescendant={activeValue ? `${id ?? 'menu'}-${activeValue}` : undefined}
      onKeyDown={onKey}
      {...aria}
    >
      {items.map((item) => {
        const isSel = item.value === selected;
        return [
          item.divider && <hr key={`${item.value}-div`} className={styles.divider} />,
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
        ];
      })}
    </ul>
  );
}
