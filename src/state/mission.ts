import { create } from 'zustand';
import type {
  Checklist,
  DiveLog,
  Mission,
  MissionDraft,
  MissionItem,
  MissionTransfer,
} from '@/services/types';

/**
 * Sequences per vehicle: the mission, or for ROVs the dive log (same spine),
 * the pre-operation checklist shown before arming, and the Plan workspace's
 * GCS-side draft with any transfer in progress.
 */
interface MissionState {
  byVehicle: Record<string, Mission>;
  diveLogs: Record<string, DiveLog>;
  checklists: Record<string, Checklist>;
  drafts: Record<string, MissionDraft>;
  /** Last saved copy of each draft; a draft that differs has unsaved edits (DLG-05). */
  saved: Record<string, MissionDraft>;
  transfers: Record<string, MissionTransfer>;
  setMission: (vehicleId: string, m: Mission) => void;
  setDiveLog: (vehicleId: string, d: DiveLog) => void;
  setChecklist: (vehicleId: string, c: Checklist) => void;
  setDraft: (d: MissionDraft) => void;
  /** Replaces the draft's items (an edit in Plan); saving is separate. */
  editDraft: (vehicleId: string, items: MissionItem[]) => void;
  setTransfer: (t: MissionTransfer) => void;
  clearTransfer: (vehicleId: string) => void;
}

export const useMissionStore = create<MissionState>()((set) => ({
  byVehicle: {},
  diveLogs: {},
  checklists: {},
  drafts: {},
  saved: {},
  transfers: {},
  setMission: (vehicleId, m) => set((s) => ({ byVehicle: { ...s.byVehicle, [vehicleId]: m } })),
  setDiveLog: (vehicleId, d) => set((s) => ({ diveLogs: { ...s.diveLogs, [vehicleId]: d } })),
  setChecklist: (vehicleId, c) => set((s) => ({ checklists: { ...s.checklists, [vehicleId]: c } })),
  setDraft: (d) =>
    set((s) => ({
      drafts: { ...s.drafts, [d.vehicleId]: d },
      saved: { ...s.saved, [d.vehicleId]: d },
    })),
  editDraft: (vehicleId, items) =>
    set((s) => {
      const d = s.drafts[vehicleId];
      return d ? { drafts: { ...s.drafts, [vehicleId]: { ...d, items } } } : {};
    }),
  setTransfer: (t) => set((s) => ({ transfers: { ...s.transfers, [t.vehicleId]: t } })),
  clearTransfer: (vehicleId) =>
    set((s) => {
      const transfers = Object.fromEntries(
        Object.entries(s.transfers).filter(([k]) => k !== vehicleId),
      );
      return { transfers };
    }),
}));

/** Plan edits not yet saved for a vehicle (edited since the last Save or load). */
export const hasUnsavedPlan = (
  s: { drafts: Record<string, MissionDraft>; saved: Record<string, MissionDraft> },
  id: string,
) => !!s.drafts[id] && s.drafts[id] !== s.saved[id];
