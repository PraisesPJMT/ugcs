import { useEffect, useRef, useState, type ReactNode } from 'react';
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
import { VehicleSwitcher } from '@/features/vehicles';
import { ShortcutReference } from '@/features/shortcuts';
import { isTyping } from './hotkeys';
import { dist, utc } from '@/features/operate/format';
import { vehicleBackend } from '@/services/vehicles';
import type { Alert, Telemetry, VehicleInfo } from '@/services/types';
import { activeAlerts, useAlertsStore } from '@/state/alerts';
import { useMissionStore } from '@/state/mission';
import { useLayoutStore } from '@/state/layout';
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
  const vehicles = useVehiclesStore((s) => s.vehicles);
  const select = useVehiclesStore((s) => s.select);
  const fleetT = useTelemetryStore((s) => s.byVehicle);
  const centreOpen = useAlertsStore((s) => s.centreOpen);
  const setCentreOpen = useAlertsStore((s) => s.setCentreOpen);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const profile = vehicle?.profile;

  // Each vehicle profile keeps its own panel layout (D-82).
  useEffect(() => {
    if (profile) void useLayoutStore.getState().load('operate', profile);
  }, [profile]);

  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const toggleCentre = () => {
    if (ws !== 'operate') {
      navigate('/operate');
      setCentreOpen(true);
    } else setCentreOpen(!centreOpen);
  };

  const lost = t?.link.state === 'lost';
  const active = activeAlerts(alerts);
  const top = active.find((a) => a.level !== 'advisory');

  // Global shortcuts (GLB-14). The handler reads the latest render through a ref.
  const keys = useRef({ toggleCentre, top, vehicle, vehicles, t });
  useEffect(() => {
    keys.current = { toggleCentre, top, vehicle, vehicles, t };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !e.shiftKey && !e.altKey) {
        const n = Number(e.key);
        const target =
          e.key === ',' || n === 8 ? 'settings' : n >= 1 ? RAIL[n - 1]?.value : undefined;
        if (target) {
          e.preventDefault();
          navigate(`/${target}`);
        } else if (e.key === '.') {
          e.preventDefault();
          k.toggleCentre();
        } else if (e.key === 'Tab') {
          e.preventDefault();
          // Leaving an armed vehicle goes through the switcher's confirm (D-62).
          const i = k.vehicles.findIndex((v) => v.id === k.vehicle?.id);
          const next = k.vehicles[(i + 1) % k.vehicles.length];
          if (k.t?.armed && k.t.link.state !== 'lost') setSwitcherOpen(true);
          else if (next) select(next.id);
        }
        return;
      }
      if (isTyping(e) || ctrl || e.altKey) return;
      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
      } else if (e.code === 'Space' && !e.repeat && k.top) {
        const el = e.target as HTMLElement;
        if (el.closest('button, [role="option"], [role="slider"], a')) return;
        e.preventDefault();
        void vehicleBackend().acknowledgeAlert(k.top.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [select]);

  useEffect(() => {
    void startDataFlow();
  }, []);

  const wp = mission ? `${mission.currentSeq} / ${mission.items.length}` : null;
  const segs = statusSegments(t, alerts, wp);

  return (
    <div className={styles.window}>
      <TitleBar
        vehicle={
          vehicle ? (
            <VehicleChip
              v={vehicle}
              t={t}
              open={switcherOpen}
              onToggle={() => setSwitcherOpen((o) => !o)}
            />
          ) : undefined
        }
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
        onAlertCentre={toggleCentre}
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
      {shortcutsOpen && (
        <ShortcutReference
          workspace={TITLES[ws]}
          vehicle={vehicle}
          onOpenSettings={() => {
            setShortcutsOpen(false);
            navigate('/settings');
          }}
          onClose={() => setShortcutsOpen(false)}
        />
      )}
      {switcherOpen && (
        <VehicleSwitcher
          vehicles={vehicles}
          telemetry={fleetT}
          selectedId={vehicle?.id ?? null}
          onSelect={select}
          onOpenRoster={() => {
            setSwitcherOpen(false);
            navigate('/vehicles');
          }}
          onClose={() => setSwitcherOpen(false)}
        />
      )}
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

function VehicleChip({
  v,
  t,
  open,
  onToggle,
}: {
  v: VehicleInfo;
  t: Telemetry | undefined;
  open: boolean;
  onToggle: () => void;
}) {
  const lost = t?.link.state === 'lost';
  return (
    <VehicleSelector
      name={v.name}
      meta={v.description}
      category={v.category as VehicleIconName}
      status={!t ? 'unknown' : lost ? 'critical' : 'nominal'}
      connected={!!t && !lost}
      open={open}
      onToggle={onToggle}
    />
  );
}
