import { useSyncExternalStore } from 'react';
import { isTauri } from './window';

/** [lon, lat] of this computer, from the OS location service. */
export type LngLat = [number, number];

let fix: LngLat | null = null;
let started = false;
const listeners = new Set<() => void>();

function start() {
  // The web build is the deterministic screenshot target: no location prompt.
  if (started || !isTauri() || !('geolocation' in navigator)) return;
  started = true;
  navigator.geolocation.watchPosition(
    (p) => {
      fix = [p.coords.longitude, p.coords.latitude];
      listeners.forEach((l) => l());
    },
    // Denied or unavailable: maps fall back to the vehicle or a world view.
    () => undefined,
    { enableHighAccuracy: false, maximumAge: 60_000, timeout: 20_000 },
  );
}

function subscribe(l: () => void) {
  start();
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The operator's position (null until the first fix, or when unavailable). */
export const useOperatorLocation = (): LngLat | null => useSyncExternalStore(subscribe, () => fix);

/** Starts locating at launch so the first map already has a fix. */
export const startOperatorLocation = start;
