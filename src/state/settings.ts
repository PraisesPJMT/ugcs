import { create } from 'zustand';
import { DEFAULT_SETTINGS, type AppSettings } from '@/services/settings';

interface SettingsState {
  settings: AppSettings;
  loaded: boolean;
  replace: (s: AppSettings) => void;
  /** Shallow-merges into one section. */
  update: <K extends keyof AppSettings>(section: K, patch: Partial<AppSettings[K]>) => void;
}

export const useSettingsStore = create<SettingsState>()((set) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  replace: (settings) => set({ settings, loaded: true }),
  update: (section, patch) =>
    set((s) => ({
      settings: { ...s.settings, [section]: { ...s.settings[section], ...patch } },
    })),
}));
