import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  LibraryEntry,
  Mission,
  MissionDraft,
  MissionItem,
  MissionTransfer,
  VehicleCategory,
} from './types';
import { estimateRoute } from './estimate';
import { simulatedDraft, simulatedLibrary, type FleetMission } from './sim/plan';
import { vehicleBackend, type Unsubscribe } from './vehicles';
import { isTauri } from './window';

/**
 * Planning backend (MIS-01…08): the GCS-side drafts kept in the local
 * database, item-by-item transfer to the vehicle and the mission library.
 */
export interface MissionBackend {
  getDraft(vehicleId: string): Promise<MissionDraft | null>;
  /** Saves locally (never touches the vehicle); returns the stored copy. */
  saveDraft(draft: MissionDraft): Promise<MissionDraft>;
  /** Starts an upload; progress arrives on `onTransfer`, the result on `onMission`. */
  upload(vehicleId: string, items: MissionItem[]): Promise<void>;
  cancelTransfer(vehicleId: string): Promise<void>;
  onTransfer(cb: (t: MissionTransfer) => void): Promise<Unsubscribe>;
  onMission(cb: (vehicleId: string, m: Mission) => void): Promise<Unsubscribe>;
  listLibrary(): Promise<LibraryEntry[]>;
}

const tauriMissions: MissionBackend = {
  getDraft: (vehicleId) => invoke<MissionDraft | null>('mission_draft_get', { vehicleId }),
  saveDraft: (draft) => invoke<MissionDraft>('mission_draft_save', { draft }),
  upload: (vehicleId, items) => invoke('mission_upload', { vehicleId, items }),
  cancelTransfer: (vehicleId) => invoke('mission_transfer_cancel', { vehicleId }),
  onTransfer: (cb) => listen<MissionTransfer>('mission-transfer', (e) => cb(e.payload)),
  onMission: (cb) =>
    listen<{ vehicleId: string; mission: Mission }>('mission', (e) =>
      cb(e.payload.vehicleId, e.payload.mission),
    ),
  listLibrary: () => invoke<LibraryEntry[]>('mission_library'),
};

/** Upload pace of the simulated link: one item acknowledged per step. */
const ITEM_MS = 180;

/**
 * Web stand-in. `?transfer=N` shows an upload held at item N (screenshots of
 * MIS-04); otherwise uploads run to completion.
 */
function webMissions(): MissionBackend {
  const q = new URLSearchParams(window.location.search);
  const held = q.get('transfer') ? Number(q.get('transfer')) : null;
  const drafts = new Map<string, MissionDraft>();
  const transferSubs = new Set<(t: MissionTransfer) => void>();
  const missionSubs = new Set<(id: string, m: Mission) => void>();
  const timers = new Map<string, number>();
  const now = () => Date.UTC(2026, 11, 7, 8, 41, 6);
  const emit = (t: MissionTransfer) => transferSubs.forEach((cb) => cb(t));

  const draftFor = async (vehicleId: string) => {
    const hit = drafts.get(vehicleId);
    if (hit) return hit;
    const m = await vehicleBackend().getMission(vehicleId);
    if (!m) return null;
    const d = simulatedDraft(vehicleId, m, now() - 4 * 60_000);
    drafts.set(vehicleId, d);
    return d;
  };

  const api: MissionBackend = {
    getDraft: draftFor,
    saveDraft: (draft) => {
      const saved = { ...draft, savedAt: now() };
      drafts.set(draft.vehicleId, saved);
      return Promise.resolve(saved);
    },
    upload: async (vehicleId, items) => {
      const m = await vehicleBackend().getMission(vehicleId);
      if (!m) throw new Error('No mission on this vehicle');
      const total = items.length;
      let done = held ?? 0;
      emit({ vehicleId, direction: 'upload', state: 'running', done, total });
      if (held !== null) return;
      const id = window.setInterval(() => {
        done += 1;
        if (done < total) {
          emit({ vehicleId, direction: 'upload', state: 'running', done, total });
          return;
        }
        window.clearInterval(id);
        timers.delete(vehicleId);
        const next: Mission = { ...m, items, sync: 'in-sync' };
        const d = drafts.get(vehicleId);
        if (d) drafts.set(vehicleId, { ...d, items, uploaded: items });
        missionSubs.forEach((cb) => cb(vehicleId, next));
        emit({ vehicleId, direction: 'upload', state: 'done', done: total, total });
      }, ITEM_MS);
      timers.set(vehicleId, id);
    },
    cancelTransfer: (vehicleId) => {
      const id = timers.get(vehicleId);
      if (id !== undefined) window.clearInterval(id);
      timers.delete(vehicleId);
      emit({
        vehicleId,
        direction: 'upload',
        state: 'cancelled',
        done: 0,
        total: 0,
        message: 'Upload cancelled. The vehicle keeps its previous mission.',
      });
      return Promise.resolve();
    },
    onTransfer: (cb) => {
      transferSubs.add(cb);
      return Promise.resolve(() => transferSubs.delete(cb));
    },
    onMission: (cb) => {
      missionSubs.add(cb);
      return Promise.resolve(() => missionSubs.delete(cb));
    },
    listLibrary: async () => {
      const vb = vehicleBackend();
      const fleet: FleetMission[] = [];
      for (const v of await vb.listVehicles()) {
        const m = await vb.getMission(v.id);
        if (!m) continue;
        const d = await draftFor(v.id);
        fleet.push({
          vehicle: v.name,
          category: v.category satisfies VehicleCategory,
          mission: m,
          modified: !!d && JSON.stringify(d.items) !== JSON.stringify(d.uploaded),
          durationS: estimateRoute(m.items, m.home).durationS,
        });
      }
      return simulatedLibrary(fleet, now());
    },
  };
  return api;
}

let backend: MissionBackend | null = null;

export function missionBackend(): MissionBackend {
  backend ??= isTauri() ? tauriMissions : webMissions();
  return backend;
}
