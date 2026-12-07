import { create } from 'zustand';
import type { VehicleInfo } from '@/services/types';

interface VehiclesState {
  vehicles: VehicleInfo[];
  selectedId: string | null;
  setVehicles: (v: VehicleInfo[]) => void;
  select: (id: string) => void;
}

export const useVehiclesStore = create<VehiclesState>()((set, get) => ({
  vehicles: [],
  selectedId: null,
  setVehicles: (vehicles) =>
    set({ vehicles, selectedId: get().selectedId ?? vehicles[0]?.id ?? null }),
  select: (selectedId) => set({ selectedId }),
}));

export const selectSelectedVehicle = (s: VehiclesState): VehicleInfo | null =>
  s.vehicles.find((v) => v.id === s.selectedId) ?? null;
