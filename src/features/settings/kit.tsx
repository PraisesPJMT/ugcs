import type { ReactNode } from 'react';
import { Radio, Toggle } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import styles from './Settings.module.css';

/** Settings page: title and hairline-separated rows (SET-01…10). */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.page}>
      <div className={styles.column}>
        <h2 className={cx(styles.pageTitle, 'ugcs-type-title-panel')}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** One setting: what it is on the left, its controls on the right. */
export function Row({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.row} aria-label={title}>
      <div className={styles.rowText}>
        <h3 className={cx(styles.flush, 'ugcs-type-body-emphasis')}>{title}</h3>
        {description && (
          <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>{description}</p>
        )}
      </div>
      <div className={styles.rowControls}>{children}</div>
    </section>
  );
}

/** Vertical radio group. */
export function Choice<V extends string>({
  name,
  value,
  onChange,
  options,
  disabled,
}: {
  name: string;
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: ReactNode }[];
  disabled?: boolean;
}) {
  return (
    <div className={styles.stack} role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <Radio
          key={o.value}
          name={name}
          value={o.value}
          label={o.label}
          checked={value === o.value}
          disabled={disabled}
          onChange={() => onChange(o.value)}
        />
      ))}
    </div>
  );
}

/** Stacked toggles. */
export function Switches({
  items,
}: {
  items: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }[];
}) {
  return (
    <div className={styles.stack}>
      {items.map((t) => (
        <Toggle
          key={t.label}
          label={t.label}
          on={t.on}
          onChange={t.onChange}
          disabled={t.disabled}
        />
      ))}
    </div>
  );
}

/** Bordered list of records with actions on the right (sources, packages, layouts). */
export function List({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ul className={styles.list} aria-label={label}>
      {children}
    </ul>
  );
}

export function Item({
  icon,
  title,
  detail,
  children,
}: {
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className={styles.item}>
      {icon}
      <span className={styles.itemText}>
        <span className="ugcs-type-body-default">{title}</span>
        {detail && <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{detail}</span>}
      </span>
      <span className={styles.itemActions}>{children}</span>
    </li>
  );
}

/** Text-only action (accent), as in Figma's "Edit" / "Rename" links. */
export function LinkButton({
  children,
  onClick,
  disabled,
  tone = 'accent',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'accent' | 'critical';
}) {
  return (
    <button
      type="button"
      className={cx(styles.link, styles[tone], 'ugcs-type-label-default')}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
