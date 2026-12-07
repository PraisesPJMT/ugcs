import { create } from 'zustand';

/** Vehicles domain store. Shape is filled in when the vehicles feature is built. */
export type VehiclesState = Record<string, never>;

export const useVehiclesStore = create<VehiclesState>()(() => ({}));
