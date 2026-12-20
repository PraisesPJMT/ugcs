import { useEffect, useId, useRef, useState } from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import { Menu, type MenuItemDef } from './Menu';
import styles from './Field.module.css';

export interface DropdownProps<V extends string> {
  label?: string;
  value: V;
  options: MenuItemDef<V>[];
  onChange: (value: V) => void;
  disabled?: boolean;
}

/** Figma: Dropdown 4:198 — Default / Hover / Open / Disabled; opens a Menu. */
export function Dropdown<V extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: DropdownProps<V>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div ref={root} className={cx(styles.field, styles.select, disabled && styles.disabled)}>
      {label && (
        <span id={`${id}-label`} className={cx(styles.label, 'ugcs-type-label-micro')}>
          {label}
        </span>
      )}
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        className={cx(
          styles.control,
          styles.md,
          styles.trigger,
          open && styles.open,
          'ugcs-type-body-default',
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-labelledby={label ? `${id}-label ${id}-value` : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span id={`${id}-value`} className={styles.value}>
          {current?.label ?? '—'}
        </span>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} className={styles.icon} />
      </button>
      {open && (
        <div className={styles.popup}>
          <Menu
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            items={options}
            selected={value}
            onSelect={(v) => {
              onChange(v);
              close();
            }}
            onClose={close}
          />
        </div>
      )}
    </div>
  );
}
