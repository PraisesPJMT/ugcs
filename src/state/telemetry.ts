import { create } from 'zustand';
import type { Telemetry } from '@/services/types';

/** Latest sample per vehicle (10–50 Hz). Link-lost freezes values as Stale. */
interface TelemetryState {
  byVehicle: Record<string, Telemetry>;
  push: (t: Telemetry) => void;
}

export const useTelemetryStore = create<TelemetryState>()((set) => ({
  byVehicle: {},
  push: (t) => set((s) => ({ byVehicle: { ...s.byVehicle, [t.vehicleId]: t } })),
}));
