import { create } from 'zustand';

/** Mission domain store. Shape is filled in when the mission feature is built. */
export type MissionState = Record<string, never>;

export const useMissionStore = create<MissionState>()(() => ({}));
