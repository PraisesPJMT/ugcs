import { create } from 'zustand';
import type { CalibrationProgress, Param, VehicleSetup } from '@/services/types';

type ByVehicle<T> = Record<string, T>;

interface ConfigState {
  /** Parameters read from the vehicle; null = vehicle has nothing to configure. */
  params: ByVehicle<Param[] | null>;
  /** GCS draft: pending edits not yet written (name → value). */
  draft: ByVehicle<Record<string, number>>;
  setup: ByVehicle<VehicleSetup | null>;
  /** Epoch ms (performance clock) of the last read from the vehicle. */
  refreshedAt: ByVehicle<number>;
  calibration: ByVehicle<CalibrationProgress | undefined>;
  /** Write the pending draft as soon as the vehicle disarms (DLG-06). */
  retryOnDisarm: ByVehicle<boolean>;
  setRetryOnDisarm: (vehicleId: string, on: boolean) => void;
  setLoaded: (
    vehicleId: string,
    params: Param[] | null,
    draft: Record<string, number>,
    setup: VehicleSetup | null,
    at: number,
  ) => void;
  setParams: (vehicleId: string, params: Param[], at: number) => void;
  /** Sets a draft value; equal to the vehicle value removes the pending edit. */
  setValue: (vehicleId: string, name: string, value: number) => void;
  revert: (vehicleId: string, name: string) => void;
  discard: (vehicleId: string) => void;
  setSetup: (vehicleId: string, setup: VehicleSetup) => void;
  setCalibration: (p: CalibrationProgress) => void;
  clearCalibration: (vehicleId: string) => void;
}

const without = (d: Record<string, number>, name: string) =>
  Object.fromEntries(Object.entries(d).filter(([k]) => k !== name));

export const useConfigStore = create<ConfigState>()((set, get) => ({
  params: {},
  draft: {},
  setup: {},
  refreshedAt: {},
  calibration: {},
  retryOnDisarm: {},
  setRetryOnDisarm: (vehicleId, on) =>
    set((s) => ({ retryOnDisarm: { ...s.retryOnDisarm, [vehicleId]: on } })),
  setLoaded: (vehicleId, params, draft, setup, at) =>
    set((s) => ({
      params: { ...s.params, [vehicleId]: params },
      draft: { ...s.draft, [vehicleId]: draft },
      setup: { ...s.setup, [vehicleId]: setup },
      refreshedAt: { ...s.refreshedAt, [vehicleId]: at },
    })),
  setParams: (vehicleId, params, at) => {
    // Written values leave the draft once the vehicle reports them.
    const draft = get().draft[vehicleId] ?? {};
    const still = Object.fromEntries(
      Object.entries(draft).filter(([k, v]) => params.find((p) => p.name === k)?.value !== v),
    );
    set((s) => ({
      params: { ...s.params, [vehicleId]: params },
      draft: { ...s.draft, [vehicleId]: still },
      refreshedAt: { ...s.refreshedAt, [vehicleId]: at },
    }));
  },
  setValue: (vehicleId, name, value) => {
    const p = get().params[vehicleId]?.find((x) => x.name === name);
    const d = get().draft[vehicleId] ?? {};
    const next = p && p.value === value ? without(d, name) : { ...d, [name]: value };
    set((s) => ({ draft: { ...s.draft, [vehicleId]: next } }));
  },
  revert: (vehicleId, name) =>
    set((s) => ({ draft: { ...s.draft, [vehicleId]: without(s.draft[vehicleId] ?? {}, name) } })),
  discard: (vehicleId) => set((s) => ({ draft: { ...s.draft, [vehicleId]: {} } })),
  setSetup: (vehicleId, setup) => set((s) => ({ setup: { ...s.setup, [vehicleId]: setup } })),
  setCalibration: (p) => set((s) => ({ calibration: { ...s.calibration, [p.vehicleId]: p } })),
  clearCalibration: (vehicleId) =>
    set((s) => ({ calibration: { ...s.calibration, [vehicleId]: undefined } })),
}));
