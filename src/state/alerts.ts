import { create } from 'zustand';

/** Alerts domain store. Shape is filled in when the alerts feature is built. */
export type AlertsState = Record<string, never>;

export const useAlertsStore = create<AlertsState>()(() => ({}));
