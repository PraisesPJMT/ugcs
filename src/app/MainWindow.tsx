import { useEffect, type ReactNode } from 'react';
import { ArmedIndicator, AlertBar, ConnectionIndicator, ModeBadge, Tabs } from '@/ui/primitives';
import {
  EmergencyControl,
  NavigationRail,
  StatusBar,
  TitleBar,
  VehicleSelector,
  type RailItem,
  type StatusSegment,
} from '@/ui/shell';
import type { VehicleIconName } from '@/ui/icons';
import { OperateWorkspace } from '@/features/operate/OperateWorkspace';
import { dist, utc } from '@/features/operate/format';
import { vehicleBackend } from '@/services/vehicles';
import type { Alert, Telemetry, VehicleInfo } from '@/services/types';
import { activeAlerts, useAlertsStore } from '@/state/alerts';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { navigate } from './router';
import { startDataFlow } from './dataFlow';
import styles from './MainWindow.module.css';

export type Workspace =
  | 'operate'
  | 'plan'
  | 'vehicles'
  | 'configure'
  | 'payload'
  | 'diagnostics'
  | 'plugins'
  | 'settings';

const RAIL: RailItem<Workspace>[] = [
  { value: 'operate', label: 'Operate', icon: 'gauge', shortcut: 'Ctrl 1' },
  { value: 'plan', label: 'Plan', icon: 'route', shortcut: 'Ctrl 2' },
  { value: 'vehicles', label: 'Vehicles', icon: 'vehicle/generic', shortcut: 'Ctrl 3' },
  { value: 'configure', label: 'Configure', icon: 'sliders', shortcut: 'Ctrl 4' },
  { value: 'payload', label: 'Payload', icon: 'camera', shortcut: 'Ctrl 5' },
  { value: 'diagnostics', label: 'Diagnostics', icon: 'stethoscope', shortcut: 'Ctrl 6' },
  { value: 'plugins', label: 'Plugins', icon: 'puzzle', shortcut: 'Ctrl 7' },
];
const FOOTER: RailItem<Workspace>[] = [
  { value: 'settings', label: 'Settings', icon: 'settings', shortcut: 'Ctrl ,' },
];
const TITLES: Record<Workspace, string> = {
  operate: 'Operate',
  plan: 'Plan',
  vehicles: 'Vehicles',
  configure: 'Configure',
  payload: 'Payload',
  diagnostics: 'Diagnostics',
  plugins: 'Plugins',
  settings: 'Settings',
};
const TAB_ICON: Record<Workspace, RailItem<Workspace>['icon']> = {
  operate: 'map',
  plan: 'route',
  vehicles: 'vehicle/generic',
  configure: 'sliders',
  payload: 'camera',
  diagnostics: 'stethoscope',
  plugins: 'puzzle',
  settings: 'settings',
};

const isWorkspace = (s: string): s is Workspace => s in TITLES;

const RANK = { advisory: 0, caution: 1, warning: 2, critical: 3 } as const;

function statusSegments(
  t: Telemetry | undefined,
  alerts: Alert[],
  wp: string | null,
): { left: StatusSegment[]; right: StatusSegment[] } {
  if (!t) return { left: [], right: [] };
  const lost = t.link.state === 'lost';
  const active = activeAlerts(alerts);
  const battery = active
    .filter((a) => a.source === 'Battery')
    .sort((a, b) => RANK[b.level] - RANK[a.level])[0];
  const left: StatusSegment[] = [
    lost
      ? {
          key: 'link',
          label: 'Link',
          value: `LOST ${Math.round(t.link.lostForS)} s`,
          state: 'critical',
        }
      : { key: 'link', label: 'Link', value: `${t.link.qualityPct}% · ${t.link.latencyMs} ms` },
    { key: 'mode', label: 'Mode', value: t.modeShort },
    { key: 'armed', label: 'Armed', value: t.armed ? 'Yes' : 'No' },
  ];
  const x = t.extra ?? {};
  if (t.battery) {
    const second = x.fuel ? `fuel ${Math.round(x.fuel.pct)}%` : `${t.battery.voltage.toFixed(1)} V`;
    left.push({
      key: 'power',
      label: 'Power',
      value: `${Math.round(t.battery.pct)}% · ${second}`,
      ...(battery
        ? {
            state:
              battery.level === 'caution' || battery.level === 'advisory' ? 'caution' : 'critical',
          }
        : {}),
    });
  }
  if (t.gnss) {
    left.push({
      key: 'gnss',
      label: 'GNSS',
      value: `${t.gnss.fix.startsWith('RTK') ? 'RTK' : t.gnss.fix} · ${t.gnss.sats}`,
    });
    left.push({ key: 'home', label: 'Home', value: dist(t.home.distM) });
  } else if (x.local) {
    left.push({ key: 'position', label: 'Position', value: 'DVL · local' });
  }
  if (x.tether)
    left.push({ key: 'tether', label: 'Tether', value: `${Math.round(x.tether.paidOutM)} m` });
  if (t.depth !== null)
    left.push({ key: 'depth', label: 'Depth', value: `${t.depth.toFixed(1)} m` });
  if (wp) left.push({ key: 'wp', label: 'WP', value: wp });
  // Acknowledged alerts stay counted until their condition clears.
  const counted = [...alerts]
    .filter((a) => a.level !== 'advisory' && a.vehicleId === t.vehicleId)
    .sort((a, b) => RANK[b.level] - RANK[a.level]);
  const right: StatusSegment[] = [];
  if (counted.length) {
    const lvl = counted[0]?.level ?? 'caution';
    const n = counted.filter((a) => a.level === lvl).length;
    right.push({
      key: 'alerts',
      label: 'Alerts',
      value: `${n} ${lvl}`,
      state: lvl === 'advisory' ? 'normal' : lvl,
    });
  }
  right.push({ key: 'utc', label: 'UTC', value: utc(t.time) });
  return { left, right };
}

/**
 * Alert-bar context: link loss offers recovery instead of acknowledge (DLG-03);
 * a failsafe names the action the vehicle took (DLG-04).
 */
function alertContext(
  a: Alert,
  t: Telemetry | undefined,
): { meta?: string; actions?: { label: string; onClick: () => void }[] } {
  if (a.source === 'Link' && t?.link.state === 'lost') {
    return {
      meta: `Since ${utc(a.time)}`,
      actions: [
        { label: 'Reconnect', onClick: () => void vehicleBackend().reconnect(a.vehicleId) },
        { label: 'Link settings', onClick: () => navigate('/settings') },
      ],
    };
  }
  const fs = t?.extra?.failsafe;
  if (fs && a.source === fs.source && a.level === 'critical')
    return { meta: `Action: ${fs.short}` };
  return {};
}

function Workspace({ ws }: { ws: Workspace }): ReactNode {
  if (ws === 'operate') return <OperateWorkspace />;
  return <div className={styles.placeholder}>{TITLES[ws]} — arrives with Stage 7</div>;
}

/** Primary window (OPS-01 frame shell). */
export function MainWindow({ section }: { section: string }) {
  const ws: Workspace = isWorkspace(section) ? section : 'operate';
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const t = useTelemetryStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const mission = useMissionStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const alerts = useAlertsStore((s) => s.alerts);

  useEffect(() => {
    void startDataFlow();
  }, []);

  // Ctrl+1…7 switch workspaces, Ctrl+, opens Settings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const idx = Number(e.key) - 1;
      const target = e.key === ',' ? 'settings' : RAIL[idx]?.value;
      if (target) {
        e.preventDefault();
        navigate(`/${target}`);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const lost = t?.link.state === 'lost';
  const active = activeAlerts(alerts);
  const top = active.find((a) => a.level !== 'advisory');
  const wp = mission ? `${mission.currentSeq} / ${mission.items.length}` : null;
  const segs = statusSegments(t, alerts, wp);

  return (
    <div className={styles.window}>
      <TitleBar
        vehicle={vehicle ? <VehicleChip v={vehicle} t={t} /> : undefined}
        tabs={
          <Tabs
            aria-label="Workspaces"
            variant="workspace"
            value={ws}
            onChange={(v) => navigate(`/${v}`)}
            tabs={[{ value: ws, label: TITLES[ws], icon: TAB_ICON[ws], closable: true }]}
            onClose={() => navigate('/operate')}
          />
        }
        link={
          t ? (
            <ConnectionIndicator
              state={lost ? 'lost' : t.link.state}
              link={
                lost
                  ? `${t.link.transport} · lost ${Math.round(t.link.lostForS)} s`
                  : t.link.transport
              }
              latencyMs={t.link.latencyMs}
              {...(lost ? { lostForS: t.link.lostForS } : {})}
            />
          ) : undefined
        }
        mode={
          t ? (
            <ModeBadge mode={lost ? 'MODE —' : t.mode} state={lost ? 'unknown' : 'engaged'} />
          ) : undefined
        }
        armed={
          t ? (
            <ArmedIndicator state={lost ? 'unknown' : t.armed ? 'armed' : 'disarmed'} />
          ) : undefined
        }
        alertCount={active.length}
      />
      {top && (
        <AlertBar
          level={top.level === 'advisory' ? 'caution' : top.level}
          message={top.message}
          moreCount={active.length - 1}
          onAcknowledge={() => void vehicleBackend().acknowledgeAlert(top.id)}
          {...(ws !== 'operate'
            ? { onGoToOperate: () => navigate('/operate') }
            : { onGoToOperate: () => undefined })}
          flash={top.level === 'critical'}
          {...alertContext(top, t)}
        />
      )}
      <div className={styles.main}>
        <NavigationRail
          items={RAIL}
          footer={FOOTER}
          value={ws}
          onChange={(v) => navigate(`/${v}`)}
        />
        <Workspace ws={ws} />
      </div>
      <div className={styles.statusRow}>
        <StatusBar left={segs.left} right={segs.right} />
        <EmergencyControl
          vehicle={vehicle?.name ?? 'vehicle'}
          linked={!!t && !lost}
          onEmergencyStop={() =>
            vehicle && void vehicleBackend().command(vehicle.id, 'emergency-stop')
          }
        />
      </div>
    </div>
  );
}

function VehicleChip({ v, t }: { v: VehicleInfo; t: Telemetry | undefined }) {
  const lost = t?.link.state === 'lost';
  return (
    <VehicleSelector
      name={v.name}
      meta={v.description}
      category={v.category as VehicleIconName}
      status={!t ? 'unknown' : lost ? 'critical' : 'nominal'}
      connected={!!t && !lost}
    />
  );
}
