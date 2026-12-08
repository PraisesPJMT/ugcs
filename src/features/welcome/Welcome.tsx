import { Button, Spinner } from '@/ui/primitives';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { navigate } from '@/app/router';
import type { LinkInfo, VehicleRecord } from '@/services/types';
import { useVehiclesStore } from '@/state/vehicles';
import { useSettingsStore } from '@/state/settings';
import styles from './Welcome.module.css';
import { clockNow } from '@/services/clock';

const CATEGORY: Record<string, string> = {
  multirotor: 'Multirotor',
  helicopter: 'Helicopter',
  'fixed-wing': 'Fixed-wing',
  vtol: 'VTOL',
  'ugv-wheeled': 'Wheeled UGV',
  'ugv-tracked': 'Tracked UGV',
  'surface-vessel': 'Surface vessel',
  rov: 'ROV',
  submarine: 'Submarine',
};

/** Figma shows UDP links by port and TCP links by address. */
const linkLabel = (l: LinkInfo) =>
  l.kind === 'tcp' ? l.address.replace(/^tcp:\/\//, 'TCP ') : l.short;
const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function seen(t: number | null): string {
  if (t === null) return 'never';
  const d = new Date(t);
  const today = new Date(clockNow());
  if (d.toDateString() === today.toDateString()) return `Today ${d.toISOString().slice(11, 16)}`;
  if (clockNow() - t < 2 * DAY) return 'Yesterday';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "UDP 14550 and TCP 5760" */
const listening = (links: LinkInfo[]) => {
  const names = links.map((l) => l.short);
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : (names[0] ?? 'no links');
};

/**
 * Welcome / no vehicle (GLB-02, Figma 56:5297): what UGCS is listening on,
 * how to get a vehicle connected, and the vehicles it has seen before.
 */
export function Welcome({ onStartSimulator }: { onStartSimulator: () => void }) {
  const links = useVehiclesStore((s) => s.links).filter((l) => l.autoConnect);
  const records = useVehiclesStore((s) => s.records);
  const logo = useSettingsStore((s) => s.settings.general.logo);
  const recent = [...records].sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0)).slice(0, 4);
  const linkOf = (r: VehicleRecord) =>
    useVehiclesStore.getState().links.find((l) => l.id === r.linkId);

  return (
    <div className={styles.welcome}>
      <div className={styles.column}>
        <header className={styles.head}>
          {logo ? (
            <img className={styles.logoImage} src={logo} alt="" />
          ) : (
            <span className={cx(styles.logo, 'ugcs-type-title-panel')} aria-hidden>
              UG
            </span>
          )}
          <div className={styles.headText}>
            <h1 className={cx(styles.flush, 'ugcs-type-display-m')}>No vehicle connected</h1>
            <p className={cx(styles.flush, styles.muted, 'ugcs-type-body-default')}>
              UGCS is listening on {listening(links)}. Power on a vehicle or add a link.
            </p>
          </div>
        </header>

        <div className={styles.actions}>
          <Button
            variant="primary"
            size="lg"
            icon="plug"
            onClick={() => navigate('/vehicles/links')}
          >
            Connect a vehicle
          </Button>
          <Button size="lg" icon="route" onClick={() => navigate('/plan/library')}>
            Plan a mission offline
          </Button>
          <Button
            size="lg"
            variant="ghost"
            icon="play"
            className={styles.accent}
            onClick={onStartSimulator}
          >
            Start simulator link
          </Button>
        </div>

        <div className={styles.lists}>
          <section className={styles.recent} aria-label="Recent vehicles">
            <h2
              className={cx(
                styles.flush,
                styles.muted,
                styles.listTitle,
                'ugcs-type-title-pane-header',
              )}
            >
              Recent vehicles
            </h2>
            <ul className={styles.list}>
              {recent.map((r) => (
                <li key={r.vehicleId} className={styles.row}>
                  <Icon name={`vehicle/${r.category}`} size="md" />
                  <span className={styles.rowText}>
                    <span className="ugcs-type-body-emphasis">{r.name}</span>
                    <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
                      {CATEGORY[r.category] ?? r.category} · {r.firmware}
                    </span>
                  </span>
                  <span className={cx(styles.subtle, 'ugcs-type-readout-xs')}>
                    {seen(r.lastSeen)}
                    {linkOf(r) ? ` · ${linkOf(r)?.short}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className={styles.listening} aria-label="Listening">
            <h2
              className={cx(
                styles.flush,
                styles.muted,
                styles.listTitle,
                'ugcs-type-title-pane-header',
              )}
            >
              Listening
            </h2>
            <ul className={styles.list}>
              {links.map((l) => (
                <li key={l.id} className={styles.row}>
                  <Spinner label={`Waiting for heartbeat on ${l.short}`} />
                  <span className={styles.rowText}>
                    <span className="ugcs-type-readout-s">{linkLabel(l)}</span>
                    <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
                      Waiting for heartbeat
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <Button
              size="sm"
              variant="ghost"
              className={styles.accent}
              onClick={() => navigate('/vehicles/links')}
            >
              Manage links
            </Button>
          </section>
        </div>

        <p className={cx(styles.flush, styles.subtle, 'ugcs-type-body-dense')}>
          Tip · ? shows keyboard shortcuts · Ctrl+1 always returns here
        </p>
      </div>
    </div>
  );
}
