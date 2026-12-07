import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isTauri } from './window';
import { loadScenario, type ScenarioName, type ScenarioState } from './sim/scenarios';
import type {
  Alert,
  CommandKind,
  CommandResult,
  DiveLog,
  Mission,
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
  listAlerts(): Promise<Alert[]>;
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
  listAlerts: () => invoke<Alert[]>('alerts_list'),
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

function scenarioBackend(): VehicleBackend {
  const q = new URLSearchParams(window.location.search);
  const scenario = loadScenario(
    (q.get('scenario') as ScenarioName | null) ?? 'rotorcraft',
    (q.get('state') as ScenarioState | null) ?? 'nominal',
  );
  const live = q.get('live') === '1';
  let alerts = scenario.alerts;
  const alertSubs = new Set<(a: Alert[]) => void>();
  return {
    listVehicles: () => Promise.resolve([scenario.vehicle]),
    getMission: () => Promise.resolve(scenario.mission ?? null),
    getDiveLog: () => Promise.resolve(scenario.diveLog ?? null),
    listAlerts: () => Promise.resolve(alerts),
    onTelemetry: (cb) => {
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
    command: (_vehicleId, command, arg) =>
      new Promise((resolve) =>
        window.setTimeout(() => {
          const text =
            command === 'set-mode' && arg
              ? `Mode ${arg.split(' · ')[1] ?? arg} accepted`
              : (LABELS[command] ?? 'Accepted');
          resolve({ command, state: 'accepted', text });
        }, 300),
      ),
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
