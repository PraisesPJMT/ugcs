import { create } from 'zustand';
import type { Checklist, DiveLog, Mission } from '@/services/types';

/**
 * Sequences per vehicle: the mission, or for ROVs the dive log (same spine),
 * and the pre-operation checklist shown before arming.
 */
interface MissionState {
  byVehicle: Record<string, Mission>;
  diveLogs: Record<string, DiveLog>;
  checklists: Record<string, Checklist>;
  setMission: (vehicleId: string, m: Mission) => void;
  setDiveLog: (vehicleId: string, d: DiveLog) => void;
  setChecklist: (vehicleId: string, c: Checklist) => void;
}

export const useMissionStore = create<MissionState>()((set) => ({
  byVehicle: {},
  diveLogs: {},
  checklists: {},
  setMission: (vehicleId, m) => set((s) => ({ byVehicle: { ...s.byVehicle, [vehicleId]: m } })),
  setDiveLog: (vehicleId, d) => set((s) => ({ diveLogs: { ...s.diveLogs, [vehicleId]: d } })),
  setChecklist: (vehicleId, c) => set((s) => ({ checklists: { ...s.checklists, [vehicleId]: c } })),
}));
