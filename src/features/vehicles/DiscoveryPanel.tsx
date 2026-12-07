import { Pane } from '@/ui/shell';
import { Button, StatusBadge } from '@/ui/primitives';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { registryBackend } from '@/services/registry';
import { requestSelect } from '@/features/dialogs/actions';
import type { DiscoveredSystem } from '@/services/types';
import { useTelemetryStore } from '@/state/telemetry';
import { useVehiclesStore } from '@/state/vehicles';
import styles from './Vehicles.module.css';

function SystemStatus({ s, active }: { s: DiscoveredSystem; active: boolean }) {
  if (active) return <StatusBadge level="nominal">Active</StatusBadge>;
  if (s.status === 'new') return <StatusBadge level="unknown">New</StatusBadge>;
  return <StatusBadge level="info">Known</StatusBadge>;
}

/**
 * Discovery (VEH-04, Figma 104:2819): every MAVLink system heard on any link
 * with its components. Known systems can be made the active vehicle; new ones
 * are identified into a profile or ignored.
 */
export function DiscoveryPanel({
  focused,
  onIdentify,
}: {
  focused?: boolean;
  onIdentify: (s: DiscoveredSystem) => void;
}) {
  const systems = useVehiclesStore((s) => s.discovery);
  const links = useVehiclesStore((s) => s.links);
  const selectedId = useVehiclesStore((s) => s.selectedId);
  const components = systems.reduce((n, s) => n + s.components.length, 0);
  const listening = links.filter((l) => l.status !== 'standby').length;
  // Freshest heartbeat across the fleet: seconds since the last message.
  const fleet = useTelemetryStore((s) => s.byVehicle);
  const ages = Object.values(fleet).map((t) => t?.link.lostForS ?? Infinity);
  const freshest = ages.length ? Math.min(...ages) : Infinity;
  const heartbeat = !Number.isFinite(freshest)
    ? 'no heartbeat yet'
    : `last heartbeat ${freshest < 1 ? '< 1 s' : `${Math.round(freshest)} s`} ago`;

  return (
    <Pane
      title="Discovery"
      meta={`${systems.length} systems · ${components} components`}
      focused={focused}
      className={styles.discovery}
    >
      <div className={styles.discoveryBody}>
        {systems.map((s) => {
          const active = s.vehicleId !== null && s.vehicleId === selectedId;
          return (
            <section key={s.id} className={styles.system} aria-label={s.name}>
              <div className={styles.systemHead}>
                <Icon name={`vehicle/${s.category}`} size="md" />
                <div className={styles.systemText}>
                  <span className="ugcs-type-body-emphasis">{s.name}</span>
                  <span className={cx(styles.muted, 'ugcs-type-body-dense')}>{s.description}</span>
                  <span className={cx(styles.subtle, 'ugcs-type-readout-xs')}>
                    SYS {s.sysId} · {s.link}
                  </span>
                </div>
                <SystemStatus s={s} active={active} />
              </div>
              {s.components.map((c) => (
                <div key={c.compId} className={styles.component}>
                  <span className={cx(styles.muted, styles.grow, 'ugcs-type-body-dense')}>
                    {c.name}
                  </span>
                  <span className={cx(styles.subtle, 'ugcs-type-readout-xs')}>COMP {c.compId}</span>
                </div>
              ))}
              {s.status === 'known' && !active && s.vehicleId && (
                <div className={styles.systemActions}>
                  <Button size="sm" onClick={() => s.vehicleId && requestSelect(s.vehicleId)}>
                    Make active
                  </Button>
                </div>
              )}
              {s.status === 'new' && (
                <div className={styles.systemActions}>
                  <Button size="sm" variant="primary" onClick={() => onIdentify(s)}>
                    Identify vehicle…
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void registryBackend()
                        .ignoreSystem(s.id)
                        .then((d) => useVehiclesStore.getState().setDiscovery(d))
                    }
                  >
                    Ignore
                  </Button>
                </div>
              )}
            </section>
          );
        })}
        <p
          className={cx(styles.subtle, styles.listening, 'ugcs-type-readout-xs')}
          aria-live="polite"
        >
          Listening on {listening} links · {heartbeat}
        </p>
      </div>
    </Pane>
  );
}
