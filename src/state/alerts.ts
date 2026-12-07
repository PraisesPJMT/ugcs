import { create } from 'zustand';
import type { Alert, AlertLevel } from '@/services/types';

interface AlertsState {
  alerts: Alert[];
  setAlerts: (a: Alert[]) => void;
}

export const useAlertsStore = create<AlertsState>()((set) => ({
  alerts: [],
  setAlerts: (alerts) => set({ alerts }),
}));

const RANK: Record<AlertLevel, number> = { advisory: 0, caution: 1, warning: 2, critical: 3 };

/** Unacknowledged alerts, most severe first, newest first within a level. */
export function activeAlerts(alerts: Alert[]): Alert[] {
  return alerts
    .filter((a) => !a.acknowledged)
    .sort((a, b) => RANK[b.level] - RANK[a.level] || b.time - a.time);
}
