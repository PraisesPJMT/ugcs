import { create } from 'zustand';
import type { CameraState } from '@/services/types';

/** One video feed as the payload/video windows see it (Rust VideoService owns the stream). */
export interface VideoFeed {
  id: string;
  vehicleId: string;
  name: string;
  state: 'live' | 'connecting' | 'no-signal' | 'error';
  /** Seconds recorded so far; null when not recording. */
  recordingS: number | null;
  latencyMs: number;
  codec: string;
  gimbal: { zoom: number; tilt: number; pan: number; ev: number };
  /** True while the feed is undocked into its own window (D-82). */
  undocked: boolean;
}

interface PayloadState {
  feeds: Record<string, VideoFeed>;
  /** Camera & gimbal per vehicle, as last broadcast by the VideoService. */
  cameras: Record<string, CameraState>;
  setFeeds: (f: VideoFeed[]) => void;
  setUndocked: (id: string, undocked: boolean) => void;
  setCamera: (c: CameraState) => void;
  /** The map is open in its own window (mini-map shows a placeholder). */
  mapWindowOpen: boolean;
  setMapWindowOpen: (open: boolean) => void;
}

export const usePayloadStore = create<PayloadState>()((set) => ({
  feeds: {},
  cameras: {},
  mapWindowOpen: false,
  setMapWindowOpen: (mapWindowOpen) => set({ mapWindowOpen }),
  setCamera: (c) => set((s) => ({ cameras: { ...s.cameras, [c.vehicleId]: c } })),
  setFeeds: (f) => set({ feeds: Object.fromEntries(f.map((x) => [x.id, x])) }),
  setUndocked: (id, undocked) =>
    set((s) => {
      const f = s.feeds[id];
      return f ? { feeds: { ...s.feeds, [id]: { ...f, undocked } } } : s;
    }),
}));

export const feedsFor = (feeds: Record<string, VideoFeed>, vehicleId: string): VideoFeed[] =>
  Object.values(feeds).filter((f) => f.vehicleId === vehicleId);

const pad = (n: number, w = 3) => String(Math.round(Math.abs(n))).padStart(w, '0');
const minus = (n: number) => (n < 0 ? '−' : '');

/** Gimbal HUD line of a tile: "Z 4.0× · TILT −32° · PAN 014° · EV 0.0". */
export function gimbalHud(f: VideoFeed): string[] {
  const g = f.gimbal;
  return [
    `Z ${g.zoom.toFixed(1)}×`,
    `TILT ${minus(g.tilt)}${Math.abs(Math.round(g.tilt))}°`,
    `PAN ${minus(g.pan)}${pad(g.pan)}°`,
    `EV ${minus(g.ev)}${Math.abs(g.ev).toFixed(1)}`,
  ];
}
