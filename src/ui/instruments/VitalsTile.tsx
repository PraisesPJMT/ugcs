import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/ui/icons';
import { cx } from '@/ui/cx';
import styles from './Vitals.module.css';

export type VitalLevel = 'nominal' | 'caution' | 'warning' | 'critical';

export interface VitalsTileProps {
  icon: IconName;
  label: string;
  /** Right-aligned secondary readout ("11:40 left", "HDOP 0.7"). */
  meta?: string | undefined;
  /** Formatted value; null renders an em dash. */
  value: string | null;
  unit?: string | undefined;
  /** Optional level bar, 0–1. */
  bar?: number | undefined;
  level?: VitalLevel | undefined;
  /** Colours only the value (recording time is red without an alarm border). */
  valueTone?: 'critical' | undefined;
  /** Commanded/pending emphasis (magenta border and value), e.g. "Modified" in the library. */
  target?: boolean | undefined;
  /** Frozen after link loss: all text text/subtle, bar border/strong. */
  stale?: boolean | undefined;
  /** Opens the tile's detail popover (GLB-15); the tile becomes a button. */
  onOpen?: (() => void) | undefined;
  /** True while its detail popover is open. */
  open?: boolean | undefined;
}

/**
 * Vitals/Tile (Figma 62:497). Capability-driven: callers render a tile only
 * when the vehicle has that capability — never an empty slot.
 */
export function VitalsTile({
  icon,
  label,
  meta,
  value,
  unit,
  bar,
  level = 'nominal',
  stale,
  valueTone,
  target,
  onOpen,
  open,
}: VitalsTileProps) {
  const Root = onOpen ? 'button' : 'div';
  return (
    <Root
      {...(onOpen
        ? {
            type: 'button' as const,
            onClick: onOpen,
            'aria-expanded': !!open,
            'aria-haspopup': 'dialog' as const,
          }
        : { role: 'group' })}
      className={cx(
        styles.tile,
        onOpen && styles.interactive,
        open && styles.open,
        level !== 'nominal' && styles[level],
        stale && styles.stale,
        target && styles.target,
      )}
      aria-label={`${label}: ${value ?? 'no data'}${unit ? ` ${unit}` : ''}${meta ? `, ${meta}` : ''}${level !== 'nominal' ? `, ${level}` : ''}`}
    >
      <div className={styles.header}>
        <Icon name={icon} size="md" />
        <span className={cx(styles.label, 'ugcs-type-label-default')}>{label}</span>
        {meta && <span className={cx(styles.meta, 'ugcs-type-readout-xs')}>{meta}</span>}
      </div>
      <div className={styles.valueRow}>
        <span
          className={cx(
            styles.value,
            valueTone === 'critical' && styles.valueCritical,
            'ugcs-type-display-m',
          )}
        >
          {value ?? '—'}
        </span>
        {unit && value !== null && (
          <span className={cx(styles.unit, 'ugcs-type-label-default')}>{unit}</span>
        )}
      </div>
      {bar !== undefined && (
        <div className={styles.bar} aria-hidden>
          <div
            className={styles.barFill}
            style={{ width: `${Math.max(0, Math.min(1, bar)) * 100}%` }}
          />
        </div>
      )}
    </Root>
  );
}

/** Vitals stack (top-left of the Operate stage). */
export function VitalsStack({ children }: { children: ReactNode }) {
  return <div className={styles.stack}>{children}</div>;
}
