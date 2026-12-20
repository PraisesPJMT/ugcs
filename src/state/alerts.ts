import { create } from 'zustand';
import type { Alert, AlertLevel, SessionEvent } from '@/services/types';

/** L1–L2 notices and command confirmations (GLB-11), newest first, max 3 shown. */
export interface ToastItem {
  id: number;
  /** L1–L2 only; L3+ belong in the alert bar. */
  level: 'nominal' | 'info' | 'advisory';
  title: string;
  body?: string | undefined;
}

interface AlertsState {
  alerts: Alert[];
  toasts: ToastItem[];
  events: SessionEvent[];
  centreOpen: boolean;
  setAlerts: (a: Alert[]) => void;
  pushToast: (t: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: number) => void;
  setEvents: (e: SessionEvent[]) => void;
  /** Operator actions logged during the session (skipped checks, …). */
  addEvent: (e: SessionEvent) => void;
  setCentreOpen: (open: boolean) => void;
}

let toastId = 0;

export const useAlertsStore = create<AlertsState>()((set) => ({
  alerts: [],
  toasts: [],
  events: [],
  centreOpen: false,
  setAlerts: (alerts) => set({ alerts }),
  pushToast: (t) => set((s) => ({ toasts: [{ ...t, id: ++toastId }, ...s.toasts].slice(0, 3) })),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setEvents: (events) => set({ events }),
  addEvent: (e) => set((s) => ({ events: [e, ...s.events] })),
  setCentreOpen: (centreOpen) => set({ centreOpen }),
}));

const RANK: Record<AlertLevel, number> = { advisory: 0, caution: 1, warning: 2, critical: 3 };

/** Unacknowledged alerts, most severe first, newest first within a level. */
export function activeAlerts(alerts: Alert[]): Alert[] {
  return alerts
    .filter((a) => !a.acknowledged)
    .sort((a, b) => RANK[b.level] - RANK[a.level] || b.time - a.time);
}
