import { useId } from 'react';
import { cx } from '@/ui/cx';
import styles from './Instruments.module.css';
import {
  C,
  HEADING_LABELS,
  PITCH_PX,
  RING,
  fmtHeading,
  headingBug,
  headingTicks,
  polar,
  rollScale,
} from './geometry';

export interface AttitudeRingProps {
  /** Degrees, positive = right wing down. */
  roll: number;
  /** Degrees, positive = nose up. */
  pitch: number;
  /** Degrees true, 0–360. */
  heading: number;
  /** Commanded heading (magenta bug); omitted when no heading is commanded. */
  commandedHeading?: number | undefined;
  /** Link lost / stale: values frozen and drawn in text/subtle. */
  stale?: boolean | undefined;
  className?: string | undefined;
}

const ROLL_SCALE = rollScale();
const PITCH_LADDER = [-20, -10, -5, 5, 10, 20];

/**
 * Instrument/Attitude ring (Figma 62:438): attitude ball inside a heading-up
 * compass bezel. Vehicles without attitude use HeadingRing instead.
 */
export function AttitudeRing({
  roll,
  pitch,
  heading,
  commandedHeading,
  stale,
  className,
}: AttitudeRingProps) {
  const clip = `ugcs-att-${useId().replace(/:/g, '')}`;
  const rot = -heading;
  const p = Math.max(-90, Math.min(90, pitch));
  return (
    <div
      className={cx(styles.ring, stale && styles.stale, className)}
      role="img"
      aria-label={`Attitude: roll ${Math.round(roll)}°, pitch ${Math.round(pitch)}°, heading ${fmtHeading(heading)}${stale ? ', stale' : ''}`}
    >
      <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} aria-hidden>
        <defs>
          <clipPath id={clip}>
            <circle cx={C} cy={C} r={84} />
          </clipPath>
        </defs>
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
        {commandedHeading !== undefined && (
          <path className={styles.bug} d={headingBug(commandedHeading + rot)} />
        )}
        <g clipPath={`url(#${clip})`}>
          <circle className={styles.ground} cx={C} cy={C} r={84} />
          <g transform={`rotate(${-roll} ${C} ${C}) translate(0 ${p * PITCH_PX})`}>
            <rect className={styles.sky} x={C - 300} y={C - 600} width={600} height={600} />
            <rect className={styles.ground} x={C - 300} y={C} width={600} height={600} />
            <rect className={styles.horizonFill} x={C - 300} y={C - 1} width={600} height={2} />
            {PITCH_LADDER.map((deg) => {
              const y = C - deg * PITCH_PX;
              const long = deg % 10 === 0;
              const w = long ? 44 : 22;
              return (
                <g key={deg}>
                  <rect
                    className={styles.horizonFill}
                    x={C - w / 2}
                    y={y - 0.75}
                    width={w}
                    height={1.5}
                  />
                  {long && (
                    <text
                      x={C + 32}
                      y={y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className={cx(styles.pitchLabel, 'ugcs-type-readout-xs')}
                    >
                      {Math.abs(deg)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
          <g transform="translate(32 32)">
            <path className={styles.horizonStroke} d={ROLL_SCALE} />
            <path className={styles.horizonStroke} d="M78 1L84 9L90 1H78Z" />
            <path
              className={styles.pointerStroke}
              transform={`rotate(${-roll} 84 84)`}
              d="M84 6L79.1 14.2H88.9Z"
            />
          </g>
        </g>
        <path className={styles.aircraftHalo} d="M70 116H100L108 124M162 116H132L124 124" />
        <path className={styles.aircraft} d="M70 116H100L108 124M162 116H132L124 124" />
        <circle className={styles.boresight} cx={C} cy={C} r={3} />
      </svg>
      <div className={cx(styles.headingReadout, 'ugcs-type-readout-m')}>{fmtHeading(heading)}</div>
    </div>
  );
}
