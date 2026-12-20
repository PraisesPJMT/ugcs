import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { IconButton } from './IconButton';
import { Menu, type MenuItemDef } from './Menu';
import styles from './MoreMenu.module.css';

/** Space between the button and its menu (spacing scale). */
const GAP = 4;

export interface MoreMenuProps<V extends string> {
  /** Names the thing the menu acts on: "UDP 14550 options". */
  label: string;
  items: MenuItemDef<V>[];
  onSelect: (value: V) => void;
  /** Force the direction; by default the menu opens upwards in the bottom 40 % of the window. */
  up?: boolean;
}

/**
 * "…" button with an action menu (Figma Icon button + Menu 4:220). Closes on
 * selection, outside click, Esc, scroll or resize; focus returns to the button.
 * The menu is fixed-positioned against the button so clipping containers
 * (table cells, scroll panes) never cut it off, while staying in the tree so a
 * locally scoped theme still applies.
 */
export function MoreMenu<V extends string>({ label, items, onSelect, up }: MoreMenuProps<V>) {
  const [at, setAt] = useState<CSSProperties | null>(null);
  const open = at !== null;
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setAt(null);
    };
    const dismiss = () => setAt(null);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [open]);
  const toggle = () => {
    const r = root.current?.getBoundingClientRect();
    if (open || !r) return setAt(null);
    const right = window.innerWidth - r.right;
    // Opens downwards unless asked otherwise or there is no room below.
    const upwards = up ?? r.bottom > window.innerHeight * 0.6;
    setAt(
      upwards
        ? { right, bottom: window.innerHeight - r.top + GAP }
        : { right, top: r.bottom + GAP },
    );
  };
  const close = () => {
    setAt(null);
    root.current?.querySelector('button')?.focus();
  };
  return (
    <span
      ref={root}
      className={styles.root}
      onClick={(e) => e.stopPropagation()}
      role="presentation"
    >
      <IconButton
        icon="more"
        size="sm"
        label={label}
        selected={open}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      />
      {open && (
        <span className={styles.pop} style={at}>
          <Menu
            aria-label={label}
            items={items}
            onSelect={(v) => {
              close();
              onSelect(v);
            }}
            onClose={close}
          />
        </span>
      )}
    </span>
  );
}
