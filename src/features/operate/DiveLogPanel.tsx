import { Spine, SpineItem } from '@/ui/instruments';
import { Button, HoldButton, StatusBadge } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { DiveLog, Telemetry } from '@/services/types';
import { diveRows } from './model';
import styles from './Operate.module.css';

export interface DiveLogPanelProps {
  log: DiveLog;
  telemetry: Telemetry;
  onMarkEvent: () => void;
  onSurface: () => void;
}

/**
 * Dive log spine (ROV, Figma 77:14184): the same OPS-10 v2 spine, fed by dive
 * events instead of mission items — ROVs have no global mission.
 */
export function DiveLogPanel({ log, telemetry: t, onMarkEvent, onSurface }: DiveLogPanelProps) {
  const rows = diveRows(log, t);
  const lost = t.link.state === 'lost';
  return (
    <aside className={styles.spinePanel} aria-label="Dive log">
      <header className={styles.spineHeader}>
        <div className={styles.spineTitle}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Dive log</span>
          <StatusBadge level={lost ? 'critical' : 'nominal'}>
            {lost ? 'No link' : log.current.title}
          </StatusBadge>
        </div>
        <span className="ugcs-type-title-section">{log.name}</span>
        <div className={styles.spineProgress}>
          <span className="ugcs-type-display-m">{(t.depth ?? 0).toFixed(1)}</span>
          <span className={cx(styles.muted, 'ugcs-type-readout-s')}>m depth</span>
          <span className={styles.grow} />
          <span className={cx(styles.muted, 'ugcs-type-readout-s')}>
            max {log.maxDepthM.toFixed(1)} m
          </span>
        </div>
      </header>
      <div className={styles.spineList}>
        <Spine label="Dive events">
          {rows.map((r, i) => (
            <SpineItem
              key={r.key}
              state={r.state}
              number={r.number}
              title={r.title}
              detail={r.detail}
              facts={r.facts}
              first={i === 0}
              last={i === rows.length - 1}
            />
          ))}
        </Spine>
      </div>
      <footer className={styles.spineActions}>
        <Button variant="secondary" icon="flag" onClick={onMarkEvent} disabled={lost}>
          Mark event
        </Button>
        <HoldButton onConfirm={onSurface} disabled={lost}>
          Hold to surface
        </HoldButton>
      </footer>
    </aside>
  );
}
