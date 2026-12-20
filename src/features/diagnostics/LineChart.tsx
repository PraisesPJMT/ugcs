import { cx } from '@/ui/cx';
import styles from './Diagnostics.module.css';

export type SeriesTone = 'accent' | 'primary' | 'caution';

export interface ChartSeries {
  id: string;
  values: number[];
  /** Value range mapped to the plot height. */
  range: [number, number];
  tone: SeriesTone;
}

const W = 560;
const H = 160;
const PAD = 8;

const y = (v: number, [lo, hi]: [number, number]) =>
  PAD + (1 - (v - lo) / (hi - lo || 1)) * (H - 2 * PAD);

/**
 * Fixed-size line chart (Figma 107:3327: 560 × 160, gridlines at 40 and 120).
 * Each series keeps its own range; an optional dashed limit uses `limitRange`.
 */
export function LineChart({
  label,
  series,
  limit,
}: {
  label: string;
  series: ChartSeries[];
  limit?: { value: number; range: [number, number] } | undefined;
}) {
  return (
    <svg
      className={styles.chart}
      viewBox={`0 0 ${W} ${H}`}
      width={W}
      height={H}
      role="img"
      aria-label={label}
    >
      <line className={styles.grid} x1={0} x2={W} y1={40} y2={40} />
      <line className={styles.grid} x1={0} x2={W} y1={120} y2={120} />
      {limit && (
        <line
          className={styles.limit}
          x1={0}
          x2={W}
          y1={y(limit.value, limit.range)}
          y2={y(limit.value, limit.range)}
        />
      )}
      {series.map((s) => (
        <polyline
          key={s.id}
          className={cx(styles.series, styles[s.tone])}
          points={s.values
            .map(
              (v, k) =>
                `${((k / Math.max(1, s.values.length - 1)) * W).toFixed(1)},${y(v, s.range).toFixed(1)}`,
            )
            .join(' ')}
        />
      ))}
    </svg>
  );
}
