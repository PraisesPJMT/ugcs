import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertBar, ConnectionIndicator, Tabs } from '@/ui/primitives';
import {
  ContextStrip,
  EmergencyControl,
  NavigationRail,
  StatusBar,
  TitleBar,
  type RailItem,
  VehicleSelector,
} from '@/ui/shell';
import { OperateWorkspace } from '@/features/operate/OperateWorkspace';
import { PlanWorkspace } from '@/features/plan/PlanWorkspace';
import { MissionLibrary } from '@/features/plan/MissionLibrary';
import { VehicleSwitcher, VehiclesWorkspace } from '@/features/vehicles';
import { ConfigureWorkspace } from '@/features/configure/ConfigureWorkspace';
import { DiagnosticsWorkspace } from '@/features/diagnostics/DiagnosticsWorkspace';
import { PluginsWorkspace } from '@/features/plugins/PluginsWorkspace';
import { SettingsWorkspace } from '@/features/settings/SettingsWorkspace';
import { SECTION_TITLE, configSection } from '@/features/configure/model';
import { ShortcutReference } from '@/features/shortcuts';
import { ctrlShift, isTyping } from './hotkeys';
import { utc } from '@/features/operate/format';
import { vehicleBackend } from '@/services/vehicles';
import type { Alert, Telemetry } from '@/services/types';
import { activeAlerts, useAlertsStore } from '@/state/alerts';
import { useMissionStore } from '@/state/mission';
import { useLayoutStore } from '@/state/layout';
import { ArmedStatus, LinkStatus, ModeStatus, VehicleChip } from './shell';
import { noVehicleSegments, statusSegments } from './segments';
import { Welcome } from '@/features/welcome/Welcome';
import { startSimulatorLink } from '@/services/vehicles';
import { useLogo } from '@/services/logo';
import { useSettingsStore } from '@/state/settings';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { navigate as go } from './router';
import { focusWindow, mapWindow, onCloseRequested } from '@/services/window';
import { startDataFlow } from './dataFlow';
import { GlobalDialogs } from '@/features/dialogs/GlobalDialogs';
import { requestQuit, requestSelect } from '@/features/dialogs/actions';
import { hasUnsavedPlan } from '@/state/mission';
import { useInteractionStore } from '@/state/interaction';
import { setNavigationGuard } from './router';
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

const planTab = (sub: string | undefined) =>
  sub === 'library' ? 'library' : sub === 'fence' ? 'fence' : 'mission';

/** "Alt 58.2 m · GS 12.4 m/s · Batt 72% · Link 42 ms" */
function contextSummary(t: Telemetry): string {
  return [
    t.altRel !== null ? `Alt ${t.altRel.toFixed(1)} m` : null,
    `GS ${t.groundSpeed.toFixed(1)} m/s`,
    t.battery ? `Batt ${Math.round(t.battery.pct)}%` : null,
    t.link.state === 'lost' ? 'Link lost' : `Link ${t.link.latencyMs} ms`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Payload is its own native window (WIN-01): in the desktop app the rail
 * focuses it; the web build (no second window) routes to it in place.
 */
function navigate(path: string) {
  if (path === '/payload') {
    void focusWindow('payload').then((ok) => {
      if (!ok) go(path);
    });
  } else go(path);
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

function Workspace({
  ws,
  sub,
  detail,
  welcome,
}: {
  ws: Workspace;
  sub: string | undefined;
  detail: string | undefined;
  welcome: boolean;
}): ReactNode {
  if (ws === 'operate') {
    return welcome ? (
      <Welcome onStartSimulator={() => void startSimulatorLink()} />
    ) : (
      <OperateWorkspace />
    );
  }
  if (ws === 'plan') {
    if (sub === 'library') return <MissionLibrary onOpenInPlan={() => navigate('/plan')} />;
    return (
      <PlanWorkspace
        view={sub === 'fence' ? 'fence' : 'mission'}
        onOpenLibrary={() => navigate('/plan/library')}
      />
    );
  }
  if (ws === 'vehicles') return <VehiclesWorkspace sub={sub} />;
  if (ws === 'diagnostics') return <DiagnosticsWorkspace sub={sub} />;
  if (ws === 'plugins') return <PluginsWorkspace />;
  if (ws === 'settings') return <SettingsWorkspace sub={sub} />;
  if (ws === 'configure')
    return <ConfigureWorkspace sub={sub} {...(detail ? { group: detail } : {})} />;
  return <div className={styles.placeholder}>{TITLES[ws]} — arrives with Stage 7</div>;
}

/** Primary window (OPS-01 frame shell). */
export function MainWindow({
  section,
  sub,
  detail,
}: {
  section: string;
  sub?: string | undefined;
  detail?: string | undefined;
}) {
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
  // No vehicle heard on any link (fleet loaded and empty): Welcome (GLB-02).
  const loaded = useVehiclesStore((s) => s.loaded);
  const listeningLinks = useVehiclesStore((s) => s.links.filter((l) => l.autoConnect).length);
  const noVehicle = loaded && vehicles.length === 0;
  const showWelcome = useSettingsStore((s) => s.settings.general.showWelcome);
  const logo = useLogo();
  const welcome = noVehicle && showWelcome && ws === 'operate';

  // Alt+F4 / taskbar close: quit, or DLG-08 first while vehicles are armed.
  useEffect(() => {
    let off: (() => void) | undefined;
    let live = true;
    void onCloseRequested(requestQuit).then((u) => (live ? (off = u) : u()));
    return () => {
      live = false;
      off?.();
    };
  }, []);

  // Leaving Plan with unsaved edits asks first (DLG-05).
  const unsaved = useMissionStore((s) => (vehicle ? hasUnsavedPlan(s, vehicle.id) : false));
  useEffect(() => {
    if (ws !== 'plan' || !unsaved) return undefined;
    setNavigationGuard((path) => {
      if (path.startsWith('/plan')) return true;
      useInteractionStore.getState().set({ leavingTo: path });
      return false;
    });
    return () => setNavigationGuard(null);
  }, [ws, unsaved]);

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
      if (ctrlShift(e, 'KeyM')) {
        e.preventDefault();
        void mapWindow.open();
        return;
      }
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
          else if (next) requestSelect(next.id);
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
  const segs = noVehicle ? noVehicleSegments() : statusSegments(t, alerts, wp);

  return (
    <div className={styles.window}>
      <TitleBar
        logoSrc={logo ?? undefined}
        vehicle={
          noVehicle ? (
            <VehicleSelector
              name="No vehicle"
              meta={`Listening on ${listeningLinks} links`}
              category="generic"
              status="unknown"
              connected={false}
              onToggle={() => navigate('/vehicles')}
            />
          ) : vehicle ? (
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
            value={ws === 'plan' ? planTab(sub) : ws === 'configure' ? configSection(sub) : ws}
            onChange={(v) =>
              navigate(
                ws === 'configure'
                  ? v === 'overview'
                    ? '/configure'
                    : `/configure/${v}`
                  : v === 'mission'
                    ? '/plan'
                    : ws === 'plan'
                      ? `/plan/${v}`
                      : `/${v}`,
              )
            }
            tabs={
              welcome
                ? [{ value: ws, label: 'Welcome', icon: 'map', closable: false }]
                : ws === 'plan'
                  ? sub === 'library'
                    ? [{ value: 'library', label: 'Missions', icon: 'map', closable: true }]
                    : [
                        { value: 'mission', label: 'Mission', icon: 'map', closable: true },
                        { value: 'fence', label: 'Geofence & rally', icon: 'map' },
                      ]
                  : ws === 'configure'
                    ? [
                        {
                          value: configSection(sub),
                          label: SECTION_TITLE[configSection(sub)],
                          icon: TAB_ICON[ws],
                          closable: true,
                        },
                        configSection(sub) === 'parameters'
                          ? { value: 'overview', label: 'Overview', icon: TAB_ICON[ws] }
                          : { value: 'parameters', label: 'Parameters', icon: TAB_ICON[ws] },
                      ]
                    : ws === 'diagnostics' && sub === 'events'
                      ? [{ value: ws, label: 'Event log', icon: TAB_ICON[ws], closable: true }]
                      : ws === 'vehicles' && sub === 'links'
                        ? [{ value: ws, label: 'Links', icon: TAB_ICON[ws], closable: true }]
                        : [{ value: ws, label: TITLES[ws], icon: TAB_ICON[ws], closable: true }]
            }
            onClose={() => navigate('/operate')}
          />
        }
        link={
          t ? (
            <LinkStatus t={t} />
          ) : noVehicle ? (
            <ConnectionIndicator
              state="disconnected"
              link={`${listeningLinks} links · no heartbeat`}
            />
          ) : undefined
        }
        mode={t ? <ModeStatus t={t} /> : undefined}
        armed={t ? <ArmedStatus t={t} /> : undefined}
        alertCount={active.length}
        onAlertCentre={toggleCentre}
        onClose={requestQuit}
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
        <Workspace ws={ws} sub={sub} detail={detail} welcome={welcome} />
      </div>
      {/* D-59: operational context in every non-Operate workspace; not collapsible while armed. */}
      {ws !== 'operate' && vehicle && t?.armed && (
        <ContextStrip
          category={vehicle.category}
          vehicle={vehicle.name}
          mode={t.mode}
          modeState="engaged"
          armed="armed"
          summary={contextSummary(t)}
          onBackToOperate={() => navigate('/operate')}
        />
      )}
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
          // The switcher confirms switching away from an armed vehicle itself (GLB-08).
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
      <GlobalDialogs />
    </div>
  );
}
