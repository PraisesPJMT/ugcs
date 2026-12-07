import { cx } from '@/ui/cx';
import styles from './Instruments.module.css';
import { C, HEADING_LABELS, RING, fmtHeading, headingBug, headingTicks, polar } from './geometry';

export interface HeadingRingProps {
  /** Degrees true. */
  heading: number;
  /** Course over ground (cyan line); omitted when unknown. */
  courseOverGround?: number | undefined;
  /** Commanded heading (magenta bug). */
  commandedHeading?: number | undefined;
  stale?: boolean | undefined;
  className?: string | undefined;
}

/**
 * Instrument/Heading ring (Figma 71:441): heading-up compass for vehicles
 * without attitude (UGV, surface). Swaps in for AttitudeRing.
 */
export function HeadingRing({
  heading,
  courseOverGround,
  commandedHeading,
  stale,
  className,
}: HeadingRingProps) {
  const rot = -heading;
  let cog: string | null = null;
  if (courseOverGround !== undefined) {
    const [x1, y1] = polar(courseOverGround + rot, 34);
    const [x2, y2] = polar(courseOverGround + rot, 80);
    cog = `M${x1} ${y1}L${x2} ${y2}`;
  }
  return (
    <div
      className={cx(styles.ring, stale && styles.stale, className)}
      role="img"
      aria-label={`Heading ${fmtHeading(heading)}${stale ? ', stale' : ''}`}
    >
      <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} aria-hidden>
        <circle className={styles.bezel} cx={C} cy={C} r={115.5} />
        <path className={styles.ticks} d={headingTicks(rot)} />
        {HEADING_LABELS.map(({ a, text, cardinal }) => {
          const [x, y] = polar(a + rot, 95);
          return (
            <text
              key={a}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              className={cx(
                cardinal ? styles.cardinal : styles.number,
                cardinal ? 'ugcs-type-label-instrument' : 'ugcs-type-readout-xs',
              )}
            >
              {text}
            </text>
          );
        })}
        <circle className={styles.card} cx={C} cy={C} r={80} />
        <path className={styles.cardAxes} d="M116 44V188M44 116H188" />
        {commandedHeading !== undefined && (
          <path className={styles.bug} d={headingBug(commandedHeading + rot)} />
        )}
        {cog && <path className={styles.cog} d={cog} />}
        <path className={styles.glyph} d="M116 86L132 138L116 128L100 138Z" />
        <path className={styles.lubber} d="M116 0V14" />
      </svg>
      <div className={cx(styles.headingReadout, 'ugcs-type-readout-m')}>{fmtHeading(heading)}</div>
    </div>
  );
}
