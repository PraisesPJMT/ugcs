import { useEffect, useRef } from 'react';
import { Button, IconButton, Keys } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { VehicleInfo } from '@/services/types';
import { shortcutGroups } from './shortcuts';
import styles from './ShortcutReference.module.css';

export interface ShortcutReferenceProps {
  /** "Operate" */
  workspace: string;
  vehicle: VehicleInfo | null;
  onOpenSettings: () => void;
  onClose: () => void;
}

/** Keyboard shortcut reference (GLB-14 v2, Figma 102:17849), opened with "?". */
export function ShortcutReference({
  workspace,
  vehicle,
  onOpenSettings,
  onClose,
}: ShortcutReferenceProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onDoc = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [onClose]);

  return (
    <div
      ref={ref}
      className={styles.sheet}
      role="dialog"
      aria-label="Keyboard shortcuts"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>
            Keyboard shortcuts
          </span>
          <IconButton icon="x" label="Close shortcuts" size="sm" onClick={onClose} />
        </div>
        <h2 className={cx(styles.title, 'ugcs-type-title-section')}>
          {workspace}
          {vehicle ? ` · ${vehicle.name}` : ''}
        </h2>
      </header>
      <div className={styles.columns}>
        {shortcutGroups(vehicle).map((g) => (
          <section key={g.title} className={styles.group} aria-label={g.title}>
            <h3 className={cx(styles.groupTitle, 'ugcs-type-label-micro')}>
              {g.title.toUpperCase()}
            </h3>
            <ul className={styles.rows}>
              {g.rows.map((r) => (
                <li key={r.label} className={styles.row}>
                  <span className="ugcs-type-body-default">{r.label}</span>
                  <Keys keys={r.keys} label={r.keys.join(' + ')} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <footer className={styles.footer}>
        <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
          Safety commands always need a hold, even from the keyboard. Remap in Settings → Input
          &amp; shortcuts.
        </span>
        <Button variant="ghost" size="sm" icon="settings" onClick={onOpenSettings}>
          Open settings
        </Button>
      </footer>
    </div>
  );
}
