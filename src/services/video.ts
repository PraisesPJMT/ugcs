import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { VideoFeed } from '@/state/payload';
import type { CameraCommand, CameraState } from './types';
import { loadScenario, type ScenarioName } from './sim/scenarios';
import { applyCameraCommand, simulatedCamera } from './sim/camera';
import { isTauri } from './window';
import type { Unsubscribe } from './vehicles';

/** Bounds of a video window in physical px. */
export interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `video-window-closed`: where the window was, for the layout store. */
export interface ClosedVideoWindow {
  feedId: string;
  display: string;
  bounds: WindowRect;
}

/**
 * Video feeds, dock-out and camera. The Rust VideoService owns every pipeline
 * and the camera state (windows only subscribe), so undocking never restarts a
 * stream. The web build keeps an in-page stand-in with the same rules.
 */
export interface VideoBackend {
  listFeeds(): Promise<VideoFeed[]>;
  onFeeds(cb: (feeds: VideoFeed[]) => void): Promise<Unsubscribe>;
  undock(feedId: string, opts: { bounds?: WindowRect; alwaysOnTop: boolean }): Promise<void>;
  dock(feedId: string): Promise<void>;
  focus(feedId: string): Promise<void>;
  onWindowClosed(cb: (w: ClosedVideoWindow) => void): Promise<Unsubscribe>;
  getCamera(vehicleId: string): Promise<CameraState | null>;
  cameraCommand(vehicleId: string, command: CameraCommand): Promise<CameraState>;
  onCamera(cb: (c: CameraState) => void): Promise<Unsubscribe>;
}

const tauriVideo: VideoBackend = {
  listFeeds: () => invoke<VideoFeed[]>('video_feeds'),
  onFeeds: (cb) => listen<VideoFeed[]>('video-feeds', (e) => cb(e.payload)),
  undock: (feedId, { bounds, alwaysOnTop }) =>
    invoke('video_undock', { feedId, bounds: bounds ?? null, alwaysOnTop }),
  dock: (feedId) => invoke('video_dock', { feedId }),
  focus: (feedId) => invoke('video_focus', { feedId }),
  onWindowClosed: (cb) => listen<ClosedVideoWindow>('video-window-closed', (e) => cb(e.payload)),
  getCamera: (vehicleId) => invoke<CameraState>('camera_get', { vehicleId }),
  cameraCommand: (vehicleId, command) =>
    invoke<CameraState>('camera_command', { vehicleId, command }),
  onCamera: (cb) => listen<CameraState>('camera', (e) => cb(e.payload)),
};

export function simulatedFeed(vehicleId: string): VideoFeed {
  return {
    id: 'eo-main',
    vehicleId,
    name: 'EO · Main',
    state: 'live',
    recordingS: 12 * 60 + 48,
    latencyMs: 84,
    codec: 'H.265 · RTSP',
    gimbal: { zoom: 4, tilt: -32, pan: 14, ev: 0 },
    undocked: false,
  };
}

/** In-page stand-in: no native windows, so undocking only flips the shared flag. */
function webVideo(): VideoBackend {
  const q = new URLSearchParams(window.location.search);
  const s = loadScenario((q.get('scenario') as ScenarioName | null) ?? 'rotorcraft', 'nominal');
  const now = s.telemetry.time;
  const hasCam = s.vehicle.capabilities.includes('camera');
  let feeds: VideoFeed[] = hasCam
    ? [{ ...simulatedFeed(s.vehicle.id), undocked: q.get('docked') === 'out' }]
    : [];
  let cam: CameraState | null = hasCam ? simulatedCamera(s.vehicle.id, now) : null;
  const feedSubs = new Set<(f: VideoFeed[]) => void>();
  const camSubs = new Set<(c: CameraState) => void>();
  const setUndocked = (id: string, undocked: boolean) => {
    feeds = feeds.map((f) => (f.id === id ? { ...f, undocked } : f));
    feedSubs.forEach((cb) => cb(feeds));
    return Promise.resolve();
  };
  return {
    listFeeds: () => Promise.resolve(feeds),
    onFeeds: (cb) => {
      feedSubs.add(cb);
      return Promise.resolve(() => feedSubs.delete(cb));
    },
    undock: (id) => setUndocked(id, true),
    dock: (id) => setUndocked(id, false),
    focus: () => Promise.resolve(),
    onWindowClosed: () => Promise.resolve(() => undefined),
    getCamera: (vehicleId) => Promise.resolve(cam?.vehicleId === vehicleId ? cam : null),
    cameraCommand: (vehicleId, command) => {
      if (!cam || cam.vehicleId !== vehicleId) return Promise.reject(new Error('no camera'));
      const next = applyCameraCommand(cam, command, now);
      cam = next;
      camSubs.forEach((cb) => cb(next));
      return Promise.resolve(next);
    },
    onCamera: (cb) => {
      camSubs.add(cb);
      return Promise.resolve(() => camSubs.delete(cb));
    },
  };
}

let backend: VideoBackend | null = null;
export function videoBackend(): VideoBackend {
  backend ??= isTauri() ? tauriVideo : webVideo();
  return backend;
}

export const listFeeds = () => videoBackend().listFeeds();
