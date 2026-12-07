import { create } from 'zustand';
import type {
  DeviceInfo,
  DiscoveredSystem,
  LinkInfo,
  VehicleInfo,
  VehicleRecord,
} from '@/services/types';

interface VehiclesState {
  vehicles: VehicleInfo[];
  selectedId: string | null;
  /** Registry (VEH-01/02/04/07): known vehicles, links, discovery, devices. */
  records: VehicleRecord[];
  links: LinkInfo[];
  discovery: DiscoveredSystem[];
  devices: DeviceInfo[];
  setVehicles: (v: VehicleInfo[]) => void;
  select: (id: string) => void;
  setRecords: (r: VehicleRecord[]) => void;
  setLinks: (l: LinkInfo[]) => void;
  setDiscovery: (d: DiscoveredSystem[]) => void;
  setDevices: (d: DeviceInfo[]) => void;
  /** Replaces one device (after a reconnect). */
  putDevice: (d: DeviceInfo) => void;
}

export const useVehiclesStore = create<VehiclesState>()((set, get) => ({
  vehicles: [],
  selectedId: null,
  records: [],
  links: [],
  discovery: [],
  devices: [],
  setVehicles: (vehicles) =>
    set({ vehicles, selectedId: get().selectedId ?? vehicles[0]?.id ?? null }),
  select: (selectedId) => set({ selectedId }),
  setRecords: (records) => set({ records }),
  setLinks: (links) => set({ links }),
  setDiscovery: (discovery) => set({ discovery }),
  setDevices: (devices) => set({ devices }),
  putDevice: (d) => set({ devices: get().devices.map((x) => (x.id === d.id ? d : x)) }),
}));

export const selectSelectedVehicle = (s: VehiclesState): VehicleInfo | null =>
  s.vehicles.find((v) => v.id === s.selectedId) ?? null;
