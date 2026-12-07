import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { DiagnosticsSnapshot, LogEvent, Telemetry } from './types';
import { simulatedLog, simulatedSnapshot } from './sim/diagnostics';
import { type Unsubscribe } from './vehicles';
import { isTauri } from './window';

/** Diagnostics (DIA-01/06): health snapshot and the session event log. */
export interface DiagnosticsBackend {
  getSnapshot(vehicleId: string): Promise<DiagnosticsSnapshot>;
  /** Session events, newest first. */
  listLog(vehicleId: string): Promise<LogEvent[]>;
  /** New events as they happen (commands sent, acknowledgements…). */
  onLogEvent(cb: (e: LogEvent) => void): Promise<Unsubscribe>;
  /** Records a GCS-side event (e.g. a safety setting changed). */
  record(e: LogEvent): Promise<void>;
}

const tauriDiagnostics: DiagnosticsBackend = {
  getSnapshot: (vehicleId) => invoke<DiagnosticsSnapshot>('diagnostics_snapshot', { vehicleId }),
  listLog: (vehicleId) => invoke<LogEvent[]>('diagnostics_log', { vehicleId }),
  onLogEvent: (cb) => listen<LogEvent>('log-event', (e) => cb(e.payload)),
  record: (event) => invoke('diagnostics_record', { event }),
};

const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);
const subs = new Set<(e: LogEvent) => void>();
const recorded: LogEvent[] = [];
let telemetry: (id: string) => Telemetry | undefined = () => undefined;

/** Web stand-in. `?live=1` moves the series; otherwise they are fixed for screenshots. */
function webDiagnostics(): DiagnosticsBackend {
  const live = new URLSearchParams(window.location.search).get('live') === '1';
  const start = performance.now();
  return {
    getSnapshot: (vehicleId) =>
      Promise.resolve(
        simulatedSnapshot(
          vehicleId,
          NOW,
          telemetry(vehicleId),
          live ? Math.floor((performance.now() - start) / 5000) : 0,
        ),
      ),
    listLog: (vehicleId) =>
      Promise.resolve([
        ...recorded.filter((e) => e.vehicleId === vehicleId),
        ...(vehicleId === 'survey-01' ? simulatedLog(vehicleId, NOW) : []),
      ]),
    onLogEvent: (cb) => {
      subs.add(cb);
      return Promise.resolve(() => subs.delete(cb));
    },
    record: (e) => {
      recordLogEvents([e]);
      return Promise.resolve();
    },
  };
}

/** Web build: the simulated vehicle backend reports commands here. */
export function recordLogEvents(events: LogEvent[]) {
  for (const e of events) {
    recorded.unshift(e);
    subs.forEach((cb) => cb(e));
  }
}

/** Web build: snapshot values follow the simulated telemetry. */
export function setTelemetrySource(fn: (id: string) => Telemetry | undefined) {
  telemetry = fn;
}

let backend: DiagnosticsBackend | null = null;

export function diagnosticsBackend(): DiagnosticsBackend {
  backend ??= isTauri() ? tauriDiagnostics : webDiagnostics();
  return backend;
}
