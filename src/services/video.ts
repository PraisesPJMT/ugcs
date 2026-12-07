import { invoke } from '@tauri-apps/api/core';
import type { VideoFeed } from '@/state/payload';
import { loadScenario, type ScenarioName } from './sim/scenarios';
import { isTauri } from './window';

/**
 * Video feeds. The Rust VideoService owns every pipeline (windows only
 * subscribe); in the web build one simulated feed stands in per camera vehicle.
 */
export async function listFeeds(): Promise<VideoFeed[]> {
  if (isTauri()) return invoke<VideoFeed[]>('video_feeds');
  const q = new URLSearchParams(window.location.search);
  const s = loadScenario((q.get('scenario') as ScenarioName | null) ?? 'rotorcraft', 'nominal');
  if (!s.vehicle.capabilities.includes('camera')) return [];
  return [simulatedFeed(s.vehicle.id)];
}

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
