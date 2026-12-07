import { create } from 'zustand';
import type { Mission } from '@/services/types';

interface MissionState {
  byVehicle: Record<string, Mission>;
  setMission: (vehicleId: string, m: Mission) => void;
}

export const useMissionStore = create<MissionState>()((set) => ({
  byVehicle: {},
  setMission: (vehicleId, m) => set((s) => ({ byVehicle: { ...s.byVehicle, [vehicleId]: m } })),
}));
