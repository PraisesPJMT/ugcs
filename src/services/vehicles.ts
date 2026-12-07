import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isTauri } from './window';
import { recordLogEvents, setTelemetrySource } from './diagnostics';
import { setConfigTelemetry } from './config';
import { commandEvents } from './sim/diagnostics';
import {
  loadScenario,
  sessionEvents,
  type Scenario,
  type ScenarioName,
  type ScenarioState,
} from './sim/scenarios';
import type {
  Alert,
  Checklist,
  CommandKind,
  CommandResult,
  DiveLog,
  Mission,
  SessionEvent,
  Telemetry,
  VehicleInfo,
} from './types';

export type Unsubscribe = () => void;

/**
 * Vehicle backend. In the desktop app this is the Rust VehicleService
 * (SimulatedVehicle until protocol adapters land); in the plain web build a
 * deterministic scenario stands in (`?scenario=rotorcraft&state=link-lost&live=1`).
 */
export interface VehicleBackend {
  listVehicles(): Promise<VehicleInfo[]>;
  getMission(vehicleId: string): Promise<Mission | null>;
  getDiveLog(vehicleId: string): Promise<DiveLog | null>;
  /** Pre-operation checklist while disarmed on the ground (OPS-14). */
  getChecklist(vehicleId: string): Promise<Checklist | null>;
  listAlerts(): Promise<Alert[]>;
  /** Non-alert session log, all vehicles (alert centre, GLB-06). */
  listEvents(): Promise<SessionEvent[]>;
  onTelemetry(cb: (t: Telemetry) => void): Promise<Unsubscribe>;
  onAlerts(cb: (alerts: Alert[]) => void): Promise<Unsubscribe>;
  command(vehicleId: string, command: CommandKind, arg?: string): Promise<CommandResult>;
  acknowledgeAlert(alertId: string): Promise<void>;
  /** Re-opens the vehicle's link (link manager) after a loss. */
  reconnect(vehicleId: string): Promise<void>;
}

const tauriBackend: VehicleBackend = {
  listVehicles: () => invoke<VehicleInfo[]>('vehicles_list'),
  getMission: (vehicleId) => invoke<Mission | null>('mission_get', { vehicleId }),
  getDiveLog: (vehicleId) => invoke<DiveLog | null>('dive_log_get', { vehicleId }),
  getChecklist: (vehicleId) => invoke<Checklist | null>('checklist_get', { vehicleId }),
  listAlerts: () => invoke<Alert[]>('alerts_list'),
  listEvents: () => invoke<SessionEvent[]>('events_list'),
  onTelemetry: (cb) => listen<Telemetry>('telemetry', (e) => cb(e.payload)),
  onAlerts: (cb) => listen<Alert[]>('alerts', (e) => cb(e.payload)),
  command: (vehicleId, command, arg) =>
    invoke<CommandResult>('vehicle_command', { vehicleId, command, arg }),
  acknowledgeAlert: (alertId) => invoke('alert_acknowledge', { alertId }),
  reconnect: (vehicleId) => invoke('vehicle_reconnect', { vehicleId }),
};

const LABELS: Partial<Record<CommandKind, string>> = {
  arm: 'Armed',
  disarm: 'Disarmed',
  takeoff: 'Take off accepted',
  land: 'Land accepted',
  rtl: 'Return accepted',
  start: 'Start accepted',
  stop: 'Stop accepted',
  dive: 'Dive accepted',
  surface: 'Surface accepted',
  transition: 'Transition accepted',
  hold: 'Holding position',
  pause: 'Mission paused',
  resume: 'Mission resumed',
  'emergency-stop': 'Emergency stop sent',
};

/** Simulated fleet shown in the vehicle switcher (Figma 102:17230 order). */
const FLEET: ScenarioName[] = ['rotorcraft', 'ugv', 'rov', 'fixed-wing'];

function scenarioBackend(): VehicleBackend {
  const q = new URLSearchParams(window.location.search);
  // `?state=novehicle`: links listening, nothing heard yet (GLB-02 Welcome).
  const none = q.get('state') === 'novehicle';
  const scenario = loadScenario(
    (q.get('scenario') as ScenarioName | null) ?? 'rotorcraft',
    none ? 'nominal' : ((q.get('state') as ScenarioState | null) ?? 'nominal'),
  );
  const live = q.get('live') === '1';
  // The rest of the fleet (vehicle switcher, GLB-08) sits nominal and static.
  const primary = (q.get('scenario') as ScenarioName | null) ?? 'rotorcraft';
  const fleet: Scenario[] = none
    ? []
    : [
        scenario,
        ...FLEET.filter((n) => n !== primary).map((n) => loadScenario(n, 'nominal')),
      ].slice(0, FLEET.length);
  const byId = (id: string) => fleet.find((f) => f.vehicle.id === id);
  setTelemetrySource((id) => byId(id)?.telemetry);
  setConfigTelemetry((id) => byId(id)?.telemetry);
  let alerts = none ? [] : scenario.alerts;
  const alertSubs = new Set<(a: Alert[]) => void>();
  return {
    listVehicles: () => Promise.resolve(fleet.map((f) => f.vehicle)),
    getMission: (id) => Promise.resolve(byId(id)?.mission ?? null),
    getDiveLog: (id) => Promise.resolve(byId(id)?.diveLog ?? null),
    getChecklist: (id) => Promise.resolve(byId(id)?.checklist ?? null),
    listAlerts: () => Promise.resolve(alerts),
    listEvents: () => Promise.resolve(fleet.flatMap(sessionEvents)),
    onTelemetry: (cb) => {
      if (none) return Promise.resolve(() => undefined);
      for (const f of fleet.slice(1)) cb(f.telemetry);
      cb(scenario.telemetry);
      if (!live) return Promise.resolve(() => undefined);
      const start = performance.now();
      const id = window.setInterval(() => {
        const s = (performance.now() - start) / 1000;
        const t = scenario.telemetry;
        cb({
          ...t,
          time: t.time + s * 1000,
          roll: (t.roll ?? 0) + Math.sin(s * 0.7) * 2,
          pitch: (t.pitch ?? 0) + Math.sin(s * 0.5) * 1,
          heading: (t.heading + Math.sin(s * 0.2) * 3 + 360) % 360,
          altRel: (t.altRel ?? 0) + Math.sin(s * 0.3) * 0.4,
          groundSpeed: t.groundSpeed + Math.sin(s * 0.9) * 0.3,
          flightTimeS: t.flightTimeS + s,
        });
      }, 100);
      return Promise.resolve(() => window.clearInterval(id));
    },
    onAlerts: (cb) => {
      alertSubs.add(cb);
      return Promise.resolve(() => alertSubs.delete(cb));
    },
    command: (vehicleId, command, arg) =>
      new Promise((resolve) => {
        const sentAt = byId(vehicleId)?.telemetry.time ?? Date.now();
        window.setTimeout(() => {
          const text =
            command === 'set-mode' && arg
              ? `Mode ${arg.split(' · ')[1] ?? arg} accepted`
              : (LABELS[command] ?? 'Accepted');
          const result: CommandResult = { command, state: 'accepted', text };
          // Diagnostics event log (DIA-06): the command and its acknowledgement.
          recordLogEvents(
            commandEvents(
              vehicleId,
              byId(vehicleId)?.vehicle.name ?? vehicleId,
              command,
              result,
              sentAt,
              300,
            ),
          );
          resolve(result);
        }, 300);
      }),
    reconnect: () => Promise.resolve(),
    acknowledgeAlert: (alertId) => {
      alerts = alerts.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a));
      alertSubs.forEach((cb) => cb(alerts));
      return Promise.resolve();
    },
  };
}

let backend: VehicleBackend | null = null;
export function vehicleBackend(): VehicleBackend {
  backend ??= isTauri() ? tauriBackend : scenarioBackend();
  return backend;
}

/**
 * "Start simulator link" (GLB-02). The desktop simulator is always connected;
 * the web build drops `?state=novehicle` so the simulated fleet appears.
 */
export function startSimulatorLink(): Promise<void> {
  if (isTauri()) return Promise.resolve();
  const url = new URL(window.location.href);
  url.searchParams.delete('state');
  window.location.replace(url.toString());
  return Promise.resolve();
}
