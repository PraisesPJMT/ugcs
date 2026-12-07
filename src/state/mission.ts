import { create } from 'zustand';
import type { DiveLog, Mission } from '@/services/types';

/** Sequences per vehicle: the mission, or for ROVs the dive log (same spine). */
interface MissionState {
  byVehicle: Record<string, Mission>;
  diveLogs: Record<string, DiveLog>;
  setMission: (vehicleId: string, m: Mission) => void;
  setDiveLog: (vehicleId: string, d: DiveLog) => void;
}

export const useMissionStore = create<MissionState>()((set) => ({
  byVehicle: {},
  diveLogs: {},
  setMission: (vehicleId, m) => set((s) => ({ byVehicle: { ...s.byVehicle, [vehicleId]: m } })),
  setDiveLog: (vehicleId, d) => set((s) => ({ diveLogs: { ...s.diveLogs, [vehicleId]: d } })),
}));
