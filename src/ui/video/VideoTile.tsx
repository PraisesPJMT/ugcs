import type { ReactNode } from 'react';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import styles from './Video.module.css';

export type VideoState = 'live' | 'connecting' | 'no-signal' | 'error';

export interface VideoTileProps {
  feedName: string;
  state?: VideoState | undefined;
  /** Seconds recorded; omitted when not recording (red dot = recording only). */
  recordingS?: number | undefined;
  latencyMs?: number | undefined;
  /** "H.265 · RTSP" */
  codec?: string | undefined;
  /** Gimbal/zoom HUD, e.g. ["Z 4.0×", "TILT −32°", "PAN 014°", "EV 0.0"]. */
  hud?: readonly string[] | undefined;
  /** UTC timestamp text, e.g. "08:41:06Z". */
  timestamp?: string | undefined;
  /** Live frame (a <video>/<canvas>); the stage stays black without one (D-68). */
  children?: ReactNode;
  className?: string | undefined;
}

const hms = (s: number) =>
  [Math.floor(s / 3600), Math.floor((s % 3600) / 60), Math.floor(s % 60)]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');

const STATE_TEXT: Record<Exclude<VideoState, 'live'>, string> = {
  connecting: 'Connecting…',
  'no-signal': 'No signal',
  error: 'Stream error',
};

/** Latency thresholds (D-54): ≤150 ms nominal, ≤300 ms caution, above warning. */
function latencyLevel(ms: number): 'nominal' | 'caution' | 'warning' {
  return ms <= 150 ? 'nominal' : ms <= 300 ? 'caution' : 'warning';
}

/**
 * Video/Tile (Figma 18:698). The stage is black in both themes (D-68): the tile
 * pins the dark token set so its overlays read the same everywhere.
 */
export function VideoTile({
  feedName,
  state = 'live',
  recordingS,
  latencyMs,
  codec,
  hud,
  timestamp,
  children,
  className,
}: VideoTileProps) {
  return (
    <div
      className={cx(styles.tile, className)}
      data-theme="dark"
      role="group"
      aria-label={`Video ${feedName}${state !== 'live' ? `, ${STATE_TEXT[state]}` : ''}`}
    >
      {children}
      {state === 'live' ? (
        <svg className={styles.reticle} width={48} height={48} viewBox="0 0 48 48" aria-hidden>
          <path d="M0 23.25h16v1.5H0zM32 23.25h16v1.5H32zM23.25 0h1.5v16h-1.5zM23.25 32h1.5v16h-1.5z" />
          <circle cx={24} cy={24} r={1.5} />
        </svg>
      ) : (
        <span className={cx(styles.stateText, 'ugcs-type-label-default')}>{STATE_TEXT[state]}</span>
      )}
      <div className={styles.hudTop}>
        <span className={styles.plate}>
          <Icon name="video" style={{ width: 12, height: 12 }} />
          <span className="ugcs-type-label-default">{feedName}</span>
        </span>
        <span className={styles.spacer} />
        {recordingS !== undefined && (
          <span className={styles.plate} aria-label={`Recording ${hms(recordingS)}`}>
            <span className={styles.recDot} />
            <span className="ugcs-type-readout-xs">REC {hms(recordingS)}</span>
          </span>
        )}
        {latencyMs !== undefined && (
          <span className={cx(styles.plate, styles[latencyLevel(latencyMs)])}>
            <span className={styles.bars} aria-hidden>
              <span />
              <span />
              <span />
            </span>
            <span className="ugcs-type-readout-xs">{latencyMs} ms</span>
            {codec && <span className="ugcs-type-label-micro">{codec}</span>}
          </span>
        )}
      </div>
      {hud && hud.length > 0 && (
        <div className={cx(styles.plate, styles.hudBottom, 'ugcs-type-readout-xs')}>
          {hud.map((h) => (
            <span key={h}>{h}</span>
          ))}
        </div>
      )}
      {timestamp && (
        <div className={cx(styles.plate, styles.timestamp, 'ugcs-type-readout-xs')}>
          {timestamp}
        </div>
      )}
    </div>
  );
}
