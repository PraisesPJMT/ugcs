import type { ReactNode } from 'react';
import { cx } from '@/ui/cx';
import styles from './Spine.module.css';

export type SpineState = 'done' | 'active' | 'next';

export interface SpineItemProps {
  state: SpineState;
  /** Sequence label, e.g. "07" or "RTL". */
  number: string;
  title: string;
  detail?: string | undefined;
  /** Active item only: ALT/SPD/HOLD facts. */
  facts?: readonly { label: string; value: string }[] | undefined;
  /** Alert severity (alert centre, GLB-06): tints the node and detail. */
  tone?: 'advisory' | 'caution' | 'warning' | 'critical' | 'record' | undefined;
  /** Colours the detail line only (Plan: terrain warning on an item). */
  detailTone?: 'caution' | 'warning' | undefined;
  /** Edited and not yet uploaded: the number turns magenta (commanded). */
  changed?: boolean | undefined;
  /** The item open in an editor (Plan): accent-subtle row, filled accent node. */
  selected?: boolean | undefined;
  first?: boolean | undefined;
  last?: boolean | undefined;
  onSelect?: (() => void) | undefined;
}

/**
 * Mission/Spine item (Figma 62:552): Done = grey, Active = magenta node + detail,
 * Next = hollow node.
 */
export function SpineItem({
  state,
  number,
  title,
  detail,
  facts,
  tone,
  detailTone,
  changed,
  selected,
  first,
  last,
  onSelect,
}: SpineItemProps) {
  return (
    <li>
      <button
        type="button"
        className={cx(
          styles.item,
          styles[state],
          state === 'active' && facts && facts.length > 0 && styles.withFacts,
          tone && styles[tone],
          changed && styles.changed,
          selected && styles.selected,
          first && styles.first,
          last && styles.last,
        )}
        aria-current={state === 'active' ? 'step' : selected ? 'true' : undefined}
        onClick={onSelect}
      >
        <span className={styles.rail} aria-hidden>
          <span className={styles.lineIn} />
          <span className={styles.node} />
          <span className={styles.lineOut} />
        </span>
        <span className={styles.content}>
          <span className={styles.titleRow}>
            <span className={cx(styles.number, 'ugcs-type-readout-s')}>{number}</span>
            <span className={cx(styles.title, 'ugcs-type-body-emphasis')}>{title}</span>
          </span>
          {detail && (
            <span
              className={cx(
                styles.detail,
                detailTone &&
                  (detailTone === 'warning' ? styles.detailWarning : styles.detailCaution),
                'ugcs-type-readout-xs',
              )}
            >
              {detail}
            </span>
          )}
          {state === 'active' && facts && facts.length > 0 && (
            <span className={styles.facts}>
              {facts.map((f) => (
                <span key={f.label} className={styles.fact}>
                  <span className={cx(styles.factLabel, 'ugcs-type-label-micro')}>{f.label}</span>
                  <span className={cx(styles.factValue, 'ugcs-type-readout-s')}>{f.value}</span>
                </span>
              ))}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** Vertical mission spine list. */
export function Spine({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ol className={styles.spine} aria-label={label}>
      {children}
    </ol>
  );
}
