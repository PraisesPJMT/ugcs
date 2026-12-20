import { cx } from '../cx';
import { Icon } from '../icons';
import { StatusGlyph, type StatusLevel } from './StatusGlyph';
import styles from './Status.module.css';

export interface StatusBadgeProps {
  level: Exclude<StatusLevel, 'stale'>;
  /** Text must say what the state is. */
  children: string;
  /** Filled only for Caution and above, or for emphasis in lists. */
  filled?: boolean;
}

/** Figma: Status badge 7:222. */
export function StatusBadge({ level, children, filled }: StatusBadgeProps) {
  const canFill = !!filled && ['nominal', 'caution', 'warning', 'critical'].includes(level);
  return (
    <span className={cx(styles.chip, styles[level], canFill && styles.filled)}>
      <StatusGlyph level={level} size={12} silhouette={canFill} />
      <span className={styles.badgeText}>{children}</span>
    </span>
  );
}

export type ModeState = 'engaged' | 'commanded' | 'pending' | 'unknown';

/**
 * Figma: Mode badge 7:235. Engaged = confirmed by vehicle; Commanded = requested,
 * awaiting confirmation (magenta); Pending = dashed while the command runs.
 */
export function ModeBadge({ mode, state }: { mode?: string; state: ModeState }) {
  const cls = state === 'unknown' ? styles.modeUnknown : styles[state];
  return (
    <span
      className={cx(styles.chip, styles.mode, cls)}
      aria-label={`Mode ${mode ?? 'unknown'}, ${state}`}
    >
      <span className={styles.dot} />
      <span className={styles.badgeText}>{state === 'unknown' ? 'MODE —' : mode}</span>
    </span>
  );
}

export type ArmedState = 'disarmed' | 'arming' | 'armed' | 'unknown';
const ARMED = {
  disarmed: { cls: styles.disarmed, icon: 'lock', text: 'DISARMED' },
  arming: { cls: styles.arming, icon: 'power', text: 'ARMING' },
  armed: { cls: styles.armedOn, icon: 'power', text: 'ARMED' },
  unknown: { cls: styles.armedUnknown, icon: 'lock', text: 'UNKNOWN' },
} as const;

/** Figma: Armed indicator 7:256. Always visible in title bar and status bar. */
export function ArmedIndicator({ state }: { state: ArmedState }) {
  const a = ARMED[state];
  return (
    <span className={cx(styles.chip, styles.armed, a.cls)} role="status">
      <Icon name={a.icon} size="sm" />
      <span className={styles.badgeText}>{a.text}</span>
    </span>
  );
}

export type LinkState = 'connected' | 'degraded' | 'lost' | 'disconnected';

export interface ConnectionIndicatorProps {
  state: LinkState;
  /** Transport, e.g. "UDP 14550". */
  link: string;
  /** Latency in ms (connected/degraded) or seconds since last data (lost). */
  latencyMs?: number;
  lostForS?: number;
}

/** Figma: Connection indicator 7:289. Lost = no heartbeat > 3 s (D-54). */
export function ConnectionIndicator({
  state,
  link,
  latencyMs,
  lostForS,
}: ConnectionIndicatorProps) {
  const lit = state === 'connected' ? 4 : state === 'degraded' ? 2 : 0;
  const latency =
    state === 'lost'
      ? `Lost ${lostForS ?? 0} s`
      : state === 'disconnected' || latencyMs === undefined
        ? '—'
        : `${Math.round(latencyMs)} ms`;
  return (
    <span
      className={cx(styles.chip, styles.connection, styles[state])}
      role="status"
      aria-label={`Link ${state}, ${link}, ${latency}`}
    >
      <span className={styles.bars} aria-hidden>
        {[4, 7, 10, 13].map((h, i) => (
          <span key={h} className={cx(styles.bar, i < lit && styles.barOn)} style={{ height: h }} />
        ))}
      </span>
      <span className={cx(styles.link, 'ugcs-type-label-micro')}>{link}</span>
      <span className={cx(styles.latency, 'ugcs-type-readout-xs')}>{latency}</span>
    </span>
  );
}

export type CapabilityStateKind =
  'detecting' | 'available' | 'degraded' | 'stale' | 'lost' | 'missing' | 'unsupported';

const CAP: Record<
  CapabilityStateKind,
  { level: StatusLevel; cls: string | undefined; text: string }
> = {
  detecting: { level: 'unknown', cls: styles.capDetecting, text: 'Detecting' },
  available: { level: 'nominal', cls: styles.capAvailable, text: 'Available' },
  degraded: { level: 'caution', cls: styles.capDegraded, text: 'Degraded' },
  stale: { level: 'stale', cls: styles.capStale, text: 'Stale' },
  lost: { level: 'warning', cls: styles.capLost, text: 'Lost' },
  missing: { level: 'caution', cls: styles.capMissing, text: 'Missing' },
  unsupported: { level: 'info', cls: styles.capUnsupported, text: 'Unsupported' },
};

/** Figma: Capability state 7:328 (D-43). Absent capabilities are not rendered at all. */
export function CapabilityState({ state }: { state: CapabilityStateKind }) {
  const c = CAP[state];
  return (
    <span className={cx(styles.chip, c.cls)}>
      <StatusGlyph level={c.level} size={12} />
      <span className="ugcs-type-label-micro">{c.text}</span>
    </span>
  );
}
