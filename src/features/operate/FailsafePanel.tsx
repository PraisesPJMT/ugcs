import { Icon } from '@/ui/icons';
import { Button, HoldButton, KeyValueList } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { Failsafe, Telemetry } from '@/services/types';
import { dist, utc } from './format';
import styles from './Operate.module.css';

export interface FailsafePanelProps {
  failsafe: Failsafe;
  telemetry: Telemetry;
  /** Overriding a failsafe is a critical (hold) command. */
  onLandHere: () => void;
  onAcknowledge: () => void;
}

const ACTION_TEXT: Record<string, string> = {
  RTL: 'Return to launch',
  LAND: 'Land',
  HOLD: 'Hold',
};

function duration(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? `${m} min ${r} s` : `${r} s`;
}

/**
 * Failsafe panel (DLG-04, Figma 76:13878): non-modal, anchored over the map
 * near the top; stays until acknowledged. No scrim (D-72).
 */
export function FailsafePanel({
  failsafe: fs,
  telemetry: t,
  onLandHere,
  onAcknowledge,
}: FailsafePanelProps) {
  const ago = Math.max(0, Math.round((t.time - fs.startedAt) / 1000));
  const eta = t.home.distM / Math.max(t.groundSpeed, 0.1);
  return (
    <section
      className={styles.failsafe}
      role="alertdialog"
      aria-labelledby="failsafe-title"
      aria-describedby="failsafe-body"
    >
      <div className={styles.failsafeTitle}>
        <Icon name="octagon-alert" size="lg" className={styles.failsafeIcon} />
        <span id="failsafe-title" className="ugcs-type-title-section">
          Failsafe active · {fs.reason}
        </span>
      </div>
      <p
        id="failsafe-body"
        className={cx(styles.muted, styles.failsafeBody, 'ugcs-type-body-default')}
      >
        The autopilot switched to {ACTION_TEXT[fs.short] ?? fs.short}. Home is {dist(t.home.distM)}{' '}
        away, about {duration(eta)} at current speed.
      </p>
      <div className={styles.failsafeRows}>
        <KeyValueList
          rows={[
            ['Trigger', fs.trigger],
            ['Action', fs.action],
            ['Started', `${utc(fs.startedAt)} · ${ago} s ago`],
          ]}
        />
      </div>
      <div className={styles.failsafeActions}>
        <HoldButton onConfirm={onLandHere}>Hold to land here</HoldButton>
        <Button variant="secondary" onClick={onAcknowledge}>
          Acknowledge
        </Button>
      </div>
      <span className={cx(styles.subtle, 'ugcs-type-body-dense')}>
        Overriding a failsafe needs a critical confirmation.
      </span>
    </section>
  );
}
