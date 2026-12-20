import { useState } from 'react';
import { VitalsTile } from '@/ui/instruments';
import { MapMarker, MapView, VehicleMarker, lngLatToPx, pxToLngLat } from '@/ui/map';
import {
  Button,
  SegmentedControl,
  StatusBadge,
  Table,
  Tooltip,
  type Column,
} from '@/ui/primitives';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { useAlertsStore } from '@/state/alerts';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { useVehiclesStore } from '@/state/vehicles';
import { fleetStats, isLocalOnly, rosterRows, type RosterRow } from './model';
import styles from './Vehicles.module.css';
import { clockNow } from '@/services/clock';

const DEFAULT_CENTRE: [number, number] = [776, 464];

/**
 * Fleet roster (VEH-01, Figma 104:2726): every vehicle UGCS knows about, live
 * rows from telemetry and offline vehicles kept by their profile, with a fleet
 * map strip above the table.
 */
export function FleetRoster({
  onOpen,
  onConnect,
  onAddVehicle,
}: {
  onOpen: (vehicleId: string) => void;
  onConnect: () => void;
  /** Opens the identify wizard; absent when Discovery has no unidentified system. */
  onAddVehicle: (() => void) | undefined;
}) {
  const records = useVehiclesStore((s) => s.records);
  const vehicles = useVehiclesStore((s) => s.vehicles);
  const links = useVehiclesStore((s) => s.links);
  const selectedId = useVehiclesStore((s) => s.selectedId);
  const telemetry = useTelemetryStore((s) => s.byVehicle);
  const missions = useMissionStore((s) => s.byVehicle);
  const alerts = useAlertsStore((s) => s.alerts);
  const [view, setView] = useState<'map' | 'list'>('map');
  const [picked, setPicked] = useState<string | undefined>();
  const selected = picked ?? selectedId ?? undefined;

  const inputs = { records, vehicles, telemetry, missions, alerts, links, now: clockNow() };
  const rows = rosterRows(inputs);
  const stats = fleetStats(rows, inputs);
  const lowest = stats.lowest;

  const columns: Column<RosterRow>[] = [
    {
      key: 'vehicle',
      header: 'VEHICLE',
      render: (r) => (
        <span className={styles.nameCell}>
          <Icon name={`vehicle/${r.category}`} size="md" />
          <span className={styles.nameText}>
            <span className="ugcs-type-body-emphasis">{r.name}</span>
            <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{r.sub}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'state',
      header: 'MODE · STATE',
      width: 182,
      render: (r) => <StatusBadge level={r.state.level}>{r.state.text}</StatusBadge>,
    },
    {
      key: 'power',
      header: 'POWER',
      width: 132,
      render: (r) =>
        r.power ? (
          <span className={styles.power}>
            <span className="ugcs-type-readout-s">{r.power.pct} %</span>
            <span className={styles.powerTrack} aria-hidden>
              <span
                className={cx(styles.powerFill, r.power.caution && styles.powerCaution)}
                style={{ width: `${r.power.pct}%` }}
              />
            </span>
          </span>
        ) : (
          <span className={styles.subtle}>—</span>
        ),
    },
    { key: 'link', header: 'LINK', width: 162, type: 'ugcs-type-readout-s', render: (r) => r.link },
    {
      key: 'mission',
      header: 'MISSION',
      width: 182,
      type: 'ugcs-type-readout-s',
      render: (r) => <span className={styles.ellipsis}>{r.mission}</span>,
    },
    {
      key: 'alerts',
      header: 'ALERTS',
      width: 122,
      render: (r) =>
        r.alerts ? (
          <StatusBadge level={r.alerts.level}>{r.alerts.text}</StatusBadge>
        ) : (
          <span className={styles.subtle}>—</span>
        ),
    },
    {
      key: 'action',
      header: '',
      width: 84,
      render: (r) =>
        r.connected ? (
          <Button
            size="sm"
            variant="ghost"
            className={styles.accentGhost}
            onClick={() => onOpen(r.id)}
          >
            Open
          </Button>
        ) : (
          <Button size="sm" variant="ghost" className={styles.accentGhost} onClick={onConnect}>
            Connect
          </Button>
        ),
    },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={styles.pageText}>
          <h2 className={cx(styles.h2, 'ugcs-type-title-panel')}>Fleet roster</h2>
          <p className={cx(styles.muted, 'ugcs-type-body-dense')}>
            Every vehicle UGCS knows about. Live rows update at 2 Hz; profiles keep offline vehicles
            listed.
          </p>
        </div>
        {onAddVehicle ? (
          <Button size="sm" icon="plus" onClick={onAddVehicle}>
            Add vehicle
          </Button>
        ) : (
          <Tooltip label="Vehicles are added from Discovery once a link hears them">
            <Button size="sm" icon="plus" disabled>
              Add vehicle
            </Button>
          </Tooltip>
        )}
      </header>

      <div className={styles.stats}>
        <VitalsTile
          icon="vehicle/generic"
          label="Vehicles"
          meta={`${stats.live} live · ${stats.offline} offline`}
          value={String(stats.vehicles)}
        />
        <VitalsTile
          icon="power"
          label="Armed"
          meta={`of ${stats.live} connected`}
          value={String(stats.armed)}
        />
        {lowest?.power && (
          <VitalsTile
            icon="battery"
            label="Lowest power"
            meta={lowest.name}
            value={String(lowest.power.pct)}
            unit="%"
            bar={lowest.power.pct / 100}
            level={lowest.power.caution ? 'caution' : 'nominal'}
          />
        )}
        <VitalsTile
          icon="triangle-alert"
          label="Active alerts"
          meta={`${stats.unacked} unacked`}
          value={String(stats.alerts)}
        />
      </div>

      {view === 'map' ? (
        <FleetMap
          rows={rows}
          selected={selected}
          onSelect={setPicked}
          view={view}
          onView={setView}
        />
      ) : (
        <div className={styles.viewSwitchRow}>
          <ViewSwitch view={view} onView={setView} />
        </div>
      )}

      <div className={styles.table}>
        <Table
          aria-label="Fleet roster"
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          selected={selected}
          onSelect={setPicked}
        />
      </div>
    </div>
  );
}

function ViewSwitch({
  view,
  onView,
}: {
  view: 'map' | 'list';
  onView: (v: 'map' | 'list') => void;
}) {
  return (
    <SegmentedControl
      aria-label="Fleet view"
      value={view}
      onChange={onView}
      options={[
        { value: 'map', label: 'Map' },
        { value: 'list', label: 'List' },
      ]}
    />
  );
}

/** Fleet map strip: vehicles with a global position; local-frame vehicles in a chip. */
function FleetMap({
  rows,
  selected,
  onSelect,
  view,
  onView,
}: {
  rows: RosterRow[];
  selected: string | undefined;
  onSelect: (id: string) => void;
  view: 'map' | 'list';
  onView: (v: 'map' | 'list') => void;
}) {
  const vehicles = useVehiclesStore((s) => s.vehicles);
  const telemetry = useTelemetryStore((s) => s.byVehicle);
  const live = rows.filter((r) => r.connected);
  const placed = live.flatMap((r) => {
    const v = vehicles.find((x) => x.id === r.id);
    const t = telemetry[r.id];
    return v && t && !isLocalOnly(v) ? [{ r, t }] : [];
  });
  const offMap = live.filter((r) => {
    const v = vehicles.find((x) => x.id === r.id);
    return v && isLocalOnly(v);
  });
  // Centre on the placed vehicles (design px of the operating area); recentre
  // only when the set of vehicles changes, not as they move.
  const ids = placed.map((p) => p.r.id).join();
  const [framed, setFramed] = useState<{ ids: string; centre: [number, number] } | null>(null);
  if (placed.length > 0 && framed?.ids !== ids) {
    const px = placed.map(({ t }) => lngLatToPx(t.lon, t.lat));
    const xs = px.map((p) => p[0]);
    const ys = px.map((p) => p[1]);
    setFramed({
      ids,
      centre: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2],
    });
  }
  const centre = framed?.centre ?? DEFAULT_CENTRE;

  return (
    <div className={styles.fleetMap}>
      <MapView
        key={centre.join()}
        label="Fleet map"
        centerPx={centre}
        center={framed ? pxToLngLat(...framed.centre) : undefined}
        className={styles.fleetMapView}
      >
        {placed.map(({ r, t }) => (
          <MapMarker key={r.id} lngLat={[t.lon, t.lat]}>
            <button
              type="button"
              className={styles.markerButton}
              aria-label={`Select ${r.name}`}
              aria-pressed={selected === r.id}
              onClick={() => onSelect(r.id)}
            >
              <VehicleMarker
                heading={t.heading}
                label={r.name}
                state={t.link.state === 'lost' ? 'lost' : selected === r.id ? 'selected' : 'active'}
              />
            </button>
          </MapMarker>
        ))}
      </MapView>
      {offMap.length > 0 && (
        <div className={styles.offMapStack}>
          {offMap.map((r) => (
            <Tooltip key={r.id} label="No global position: the vehicle reports a local frame only">
              <span className={cx(styles.offMap, 'ugcs-type-readout-xs')}>
                <Icon name={`vehicle/${r.category}`} />
                {r.name} · local frame only
              </span>
            </Tooltip>
          ))}
        </div>
      )}
      <div className={styles.mapSwitch}>
        <ViewSwitch view={view} onView={onView} />
      </div>
    </div>
  );
}
