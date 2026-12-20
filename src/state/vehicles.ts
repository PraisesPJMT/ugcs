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
  /** The first vehicle list has arrived (so "no vehicle" really means none). */
  loaded: boolean;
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
  loaded: false,
  selectedId: null,
  records: [],
  links: [],
  discovery: [],
  devices: [],
  // Keeps the selection while that vehicle is still there; otherwise the first one.
  setVehicles: (vehicles) => {
    const cur = get().selectedId;
    const keep = cur !== null && vehicles.some((v) => v.id === cur);
    set({ vehicles, loaded: true, selectedId: keep ? cur : (vehicles[0]?.id ?? null) });
  },
  select: (selectedId) => set({ selectedId }),
  setRecords: (records) => set({ records }),
  setLinks: (links) => set({ links }),
  setDiscovery: (discovery) => set({ discovery }),
  setDevices: (devices) => set({ devices }),
  putDevice: (d) => set({ devices: get().devices.map((x) => (x.id === d.id ? d : x)) }),
}));

export const selectSelectedVehicle = (s: VehiclesState): VehicleInfo | null =>
  s.vehicles.find((v) => v.id === s.selectedId) ?? null;
