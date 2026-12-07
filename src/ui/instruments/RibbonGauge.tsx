import { cx } from '@/ui/cx';
import styles from './Instruments.module.css';

export interface RibbonGaugeProps {
  /** Uppercase instrument label, e.g. "ALT · AGL". */
  label: string;
  /** Live value; null when unavailable (shown as an em dash). */
  value: number | null;
  /** Decimals shown in the readout. */
  decimals?: number | undefined;
  unit: string;
  /** Scale range mapped onto the 200 px track. */
  min: number;
  max: number;
  /** Commanded/target value (magenta marker + line). */
  target?: number | null | undefined;
  /** Text after the target, e.g. "target" or "cmd". */
  targetLabel?: string | undefined;
  /** Secondary readout, e.g. "VS +0.4 m/s ↑". */
  secondary?: string | undefined;
  stale?: boolean | undefined;
  className?: string | undefined;
}

const TRACK_TOP = 24;
const TRACK_H = 200;
const SCALE =
  'M8 24H18M8 44H13M8 64H13M8 84H13M8 104H13M8 124H18M8 144H13M8 164H13M8 184H13M8 204H13M8 224H18';

/**
 * Instrument/Ribbon gauge (Figma 62:484): live level on a vertical track,
 * magenta commanded target, large tabular readout. Speed left, altitude/depth right.
 */
export function RibbonGauge({
  label,
  value,
  decimals = 1,
  unit,
  min,
  max,
  target,
  targetLabel = 'target',
  secondary,
  stale,
  className,
}: RibbonGaugeProps) {
  const yOf = (v: number) => {
    const t = Math.max(0, Math.min(1, (v - min) / (max - min)));
    return TRACK_TOP + TRACK_H * (1 - t);
  };
  const y = value === null ? null : yOf(value);
  const ty = target === undefined || target === null ? null : yOf(target);
  const text = value === null ? '—' : value.toFixed(decimals);
  return (
    <div
      className={cx(styles.ribbon, stale && styles.stale, className)}
      role="group"
      aria-label={`${label} ${text} ${unit}${target !== undefined && target !== null ? `, ${targetLabel} ${target.toFixed(decimals)}` : ''}${stale ? ', stale' : ''}`}
    >
      <svg width={20} height={232} viewBox="0 0 20 232" aria-hidden>
        <rect className={styles.track} x={0} y={TRACK_TOP} width={4} height={TRACK_H} />
        {y !== null && (
          <rect className={styles.level} x={0} y={y} width={4} height={TRACK_TOP + TRACK_H - y} />
        )}
        <path className={styles.scale} d={SCALE} />
        {ty !== null && <rect className={styles.target} x={0} y={ty - 1.5} width={16} height={3} />}
        {y !== null && (
          <path className={styles.ribbonPointer} d={`M8 ${y}L16 ${y - 6}V${y + 6}Z`} />
        )}
      </svg>
      <span className={cx(styles.ribbonLabel, 'ugcs-type-label-instrument')}>{label}</span>
      <span className={cx(styles.ribbonValue, 'ugcs-type-display-l')}>{text}</span>
      <span className={cx(styles.ribbonUnit, 'ugcs-type-label-default')}>{unit}</span>
      {target !== undefined && (
        <span className={cx(styles.ribbonTarget, 'ugcs-type-readout-s')}>
          {/* null: the slot stays, nothing is commanded (on the ground). */}
          {target === null ? '▸ —' : `▸ ${target.toFixed(decimals)} ${targetLabel}`}
        </span>
      )}
      {secondary && (
        <span className={cx(styles.ribbonSecondary, 'ugcs-type-readout-s')}>{secondary}</span>
      )}
    </div>
  );
}
