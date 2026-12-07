import { Spine, SpineItem } from '@/ui/instruments';
import { Button, ProgressBar, StatusBadge } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { Mission, Telemetry, VehicleInfo } from '@/services/types';
import { clock, dist } from './format';
import { routeDistances, spineRows } from './model';
import styles from './Operate.module.css';

const SYNC: Record<
  Mission['sync'],
  { level: 'nominal' | 'caution' | 'info' | 'critical'; text: string }
> = {
  'in-sync': { level: 'nominal', text: 'In sync' },
  modified: { level: 'caution', text: 'Modified' },
  uploading: { level: 'info', text: 'Uploading' },
  'no-link': { level: 'critical', text: 'No link' },
};

export interface MissionSpinePanelProps {
  vehicle: VehicleInfo;
  mission: Mission;
  telemetry: Telemetry;
  onPause: () => void;
  onOpenInPlan: () => void;
  paused?: boolean;
}

/** Mission spine (OPS-10 v2): progress header, vertical sequence, actions. */
export function MissionSpinePanel({
  vehicle,
  mission,
  telemetry,
  onPause,
  onOpenInPlan,
  paused,
}: MissionSpinePanelProps) {
  const { rows, more } = spineRows(vehicle, mission, telemetry);
  const remaining = [...routeDistances(mission, telemetry).values()].pop() ?? 0;
  const flown =
    mission.totalDistM > 0
      ? Math.min(1, telemetry.distFlownM / (telemetry.distFlownM + remaining))
      : 0;
  const sync = telemetry.link.state === 'lost' ? SYNC['no-link'] : SYNC[mission.sync];
  const lost = telemetry.link.state === 'lost';
  return (
    <aside className={styles.spinePanel} aria-label="Mission">
      <header className={styles.spineHeader}>
        <div className={styles.spineTitle}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Mission</span>
          <StatusBadge level={sync.level}>{sync.text}</StatusBadge>
        </div>
        <span className="ugcs-type-title-section">{mission.name}</span>
        <div className={styles.spineProgress}>
          <span className="ugcs-type-display-m">{mission.currentSeq}</span>
          <span className={cx(styles.muted, 'ugcs-type-readout-s')}>
            / {mission.items.length} {lost ? '· last known' : 'items'}
          </span>
          <span className={styles.grow} />
          <span className={cx(styles.muted, 'ugcs-type-readout-s')}>
            {dist(remaining)} · {clock(remaining / Math.max(telemetry.groundSpeed, 0.1))}
          </span>
        </div>
        <ProgressBar label="Distance flown" value={flown} />
      </header>
      <div className={styles.spineList}>
        <Spine label="Mission sequence">
          {rows.map((r, i) => (
            <SpineItem
              key={r.key}
              state={r.state}
              number={r.number}
              title={r.title}
              detail={r.detail}
              facts={r.facts}
              first={i === 0 && r.key === '1'}
              last={i === rows.length - 1 && !more}
            />
          ))}
        </Spine>
        {more && <div className={cx(styles.more, 'ugcs-type-body-dense')}>{more}</div>}
      </div>
      <footer className={styles.spineActions}>
        <Button
          variant="secondary"
          icon={paused ? 'play' : 'pause'}
          onClick={onPause}
          disabled={lost}
        >
          {paused ? 'Resume' : 'Pause'}
        </Button>
        <Button variant="ghost" onClick={onOpenInPlan}>
          Open in Plan
        </Button>
      </footer>
    </aside>
  );
}
