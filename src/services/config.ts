import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  CalibrationProgress,
  Param,
  ParamWriteResult,
  Telemetry,
  VehicleSetup,
} from './types';
import { calibratedSetup, simulatedDraft, simulatedParams, simulatedSetup } from './sim/config';
import { type Unsubscribe } from './vehicles';
import { isTauri } from './window';

/**
 * Vehicle configuration (CFG-01/02/05/07): parameters, the GCS draft of
 * pending edits, hardware setup facts and compass calibration.
 */
export interface ConfigBackend {
  /** Parameters as stored on the vehicle; null when the vehicle has none to edit. */
  getParams(vehicleId: string): Promise<Param[] | null>;
  /** Pending edits saved in the GCS (name → value). */
  getDraft(vehicleId: string): Promise<Record<string, number>>;
  saveDraft(vehicleId: string, draft: Record<string, number>): Promise<void>;
  /** Writes values to the vehicle; returns the parameters read back and each result. */
  writeParams(
    vehicleId: string,
    values: Record<string, number>,
  ): Promise<{ params: Param[]; results: ParamWriteResult[] }>;
  getSetup(vehicleId: string): Promise<VehicleSetup | null>;
  /** Starts compass sampling; progress arrives on `onCalibration`. */
  startCalibration(vehicleId: string): Promise<void>;
  cancelCalibration(vehicleId: string): Promise<void>;
  /** Writes the new offsets; returns the updated setup. */
  acceptCalibration(vehicleId: string): Promise<VehicleSetup>;
  reboot(vehicleId: string): Promise<void>;
  onCalibration(cb: (p: CalibrationProgress) => void): Promise<Unsubscribe>;
}

const tauriConfig: ConfigBackend = {
  getParams: (vehicleId) => invoke<Param[] | null>('config_params', { vehicleId }),
  getDraft: (vehicleId) => invoke<Record<string, number>>('config_draft_get', { vehicleId }),
  saveDraft: (vehicleId, draft) => invoke('config_draft_save', { vehicleId, draft }),
  writeParams: (vehicleId, values) =>
    invoke<{ params: Param[]; results: ParamWriteResult[] }>('config_params_write', {
      vehicleId,
      values,
    }),
  getSetup: (vehicleId) => invoke<VehicleSetup | null>('config_setup', { vehicleId }),
  startCalibration: (vehicleId) => invoke('config_calibration_start', { vehicleId }),
  cancelCalibration: (vehicleId) => invoke('config_calibration_cancel', { vehicleId }),
  acceptCalibration: (vehicleId) =>
    invoke<VehicleSetup>('config_calibration_accept', { vehicleId }),
  reboot: (vehicleId) => invoke('config_reboot', { vehicleId }),
  onCalibration: (cb) => listen<CalibrationProgress>('calibration', (e) => cb(e.payload)),
};

const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);

/**
 * ArduPilot refuses some parameters while armed in this simulator: failsafe
 * actions and the frame. Mirrored in `src-tauri/src/config/`.
 */
export const lockedWhileArmed = (name: string) =>
  /_ACT$|^FS_\w+_ENABLE$|^FENCE_ACTION$|^FRAME_/.test(name);

let telemetry: (id: string) => Telemetry | undefined = () => undefined;
/** Web build: the simulated vehicle backend reports armed state here. */
export function setConfigTelemetry(fn: (id: string) => Telemetry | undefined) {
  telemetry = fn;
}
/** The simulator configures the reference rotorcraft only. */
const CONFIGURABLE = 'survey-01';
/** Sampling pace per compass, fraction per 100 ms tick. */
const RATES = [0.04, 0.035];

/**
 * Web stand-in. `?calibration=hold` holds sampling at 64 % / 58 % (CFG-05
 * screenshots).
 */
function webConfig(): ConfigBackend {
  const hold = new URLSearchParams(window.location.search).get('calibration') === 'hold';
  let params = simulatedParams();
  let draft = simulatedDraft();
  let setup = simulatedSetup(CONFIGURABLE, NOW);
  const subs = new Set<(p: CalibrationProgress) => void>();
  let timer: number | undefined;
  const emit = (p: CalibrationProgress) => subs.forEach((cb) => cb(p));
  const later = <T>(v: T, ms = 300) => new Promise<T>((r) => window.setTimeout(() => r(v), ms));

  return {
    getParams: (id) => Promise.resolve(id === CONFIGURABLE ? params : null),
    getDraft: (id) => Promise.resolve(id === CONFIGURABLE ? draft : {}),
    saveDraft: (_id, d) => {
      draft = d;
      return Promise.resolve();
    },
    writeParams: (id, values) => {
      const armed = telemetry(id)?.armed ?? false;
      const results: ParamWriteResult[] = Object.entries(values).map(([name, value]) =>
        armed && lockedWhileArmed(name)
          ? {
              name,
              value,
              ok: false,
              reason: 'value locked while armed',
              code: 'MAV_PARAM_ERROR_READ_ONLY (3)',
            }
          : { name, value, ok: true },
      );
      const ok = new Map(results.filter((r) => r.ok).map((r) => [r.name, r.value]));
      params = params.map((p) => (ok.has(p.name) ? { ...p, value: ok.get(p.name) ?? p.value } : p));
      return later({ params, results });
    },
    getSetup: (id) => Promise.resolve(id === CONFIGURABLE ? setup : null),
    startCalibration: (vehicleId) => {
      window.clearInterval(timer);
      if (hold) {
        emit({ vehicleId, progress: [0.64, 0.58], fit: null, state: 'sampling' });
        return Promise.resolve();
      }
      const progress = [0, 0];
      timer = window.setInterval(() => {
        RATES.forEach((r, k) => (progress[k] = Math.min(1, (progress[k] ?? 0) + r)));
        const complete = progress.every((x) => x >= 1);
        emit({
          vehicleId,
          progress: [...progress],
          fit: complete ? 'good' : null,
          state: complete ? 'complete' : 'sampling',
        });
        if (complete) window.clearInterval(timer);
      }, 100);
      return Promise.resolve();
    },
    cancelCalibration: (vehicleId) => {
      window.clearInterval(timer);
      emit({ vehicleId, progress: [0, 0], fit: null, state: 'cancelled' });
      return Promise.resolve();
    },
    acceptCalibration: () => {
      setup = calibratedSetup(setup);
      return later(setup);
    },
    reboot: () => later(undefined, 600),
    onCalibration: (cb) => {
      subs.add(cb);
      // A held run is already sampling when the GCS connects (CFG-05 screenshots).
      if (hold)
        cb({ vehicleId: CONFIGURABLE, progress: [0.64, 0.58], fit: null, state: 'sampling' });
      return Promise.resolve(() => subs.delete(cb));
    },
  };
}

let backend: ConfigBackend | null = null;

export function configBackend(): ConfigBackend {
  backend ??= isTauri() ? tauriConfig : webConfig();
  return backend;
}
