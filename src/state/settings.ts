import { create } from 'zustand';

/** Settings domain store. Shape is filled in when the settings feature is built. */
export type SettingsState = Record<string, never>;

export const useSettingsStore = create<SettingsState>()(() => ({}));
