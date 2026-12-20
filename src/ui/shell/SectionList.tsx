import type { ReactNode } from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import { Tooltip } from '../primitives';
import styles from './SectionList.module.css';

export interface SectionDef<V extends string> {
  value: V;
  label: string;
  /** Shown but not selectable; `reason` explains why in a tooltip. */
  disabled?: boolean;
  reason?: string;
  /** Right-aligned mono count (parameter groups: "42"). */
  meta?: string;
}

export interface SectionListProps<V extends string> {
  title: string;
  /** Width in px (default 240; the parameter group list is 260). */
  width?: number;
  /** Rendered under the title (Settings search field). */
  header?: ReactNode;
  sections: SectionDef<V>[];
  value: V;
  onChange: (v: V) => void;
}

/**
 * Workspace section list (Figma "Section list", Menu/Item rows): the
 * left-hand navigation of Vehicles, Config, Settings and Diagnostics.
 */
export function SectionList<V extends string>({
  title,
  width,
  header,
  sections,
  value,
  onChange,
}: SectionListProps<V>) {
  return (
    <nav className={styles.list} aria-label={title} style={width ? { width } : undefined}>
      <h1 className={cx(styles.title, 'ugcs-type-title-section')}>{title}</h1>
      {header && <div className={styles.header}>{header}</div>}
      <ul className={styles.items}>
        {sections.map((s) => {
          const selected = s.value === value;
          const item = (
            <button
              type="button"
              className={cx(styles.item, selected && styles.selected, 'ugcs-type-body-default')}
              aria-current={selected ? 'page' : undefined}
              disabled={s.disabled}
              onClick={() => onChange(s.value)}
            >
              {selected && <Icon name="check" />}
              <span className={styles.label}>{s.label}</span>
              {s.meta && <span className={cx(styles.meta, 'ugcs-type-readout-xs')}>{s.meta}</span>}
            </button>
          );
          return (
            <li key={s.value}>
              {s.disabled && s.reason ? <Tooltip label={s.reason}>{item}</Tooltip> : item}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
