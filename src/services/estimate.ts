import { distanceM } from '@/ui/map/projection';
import type { MissionItem } from './types';

/**
 * Route estimate shared by Plan (MIS-06), the mission library and the
 * simulator: distance, duration and per-item arrival along the route.
 * Rules: take-off climbs at 2.5 m/s, landing descends at 1 m/s; a leg flies
 * at the item's speed or the last commanded speed; holds and loiters add
 * their time; Return to launch flies back to home and lands (items after it
 * are never flown).
 */
export interface RouteEstimate {
  distM: number;
  durationS: number;
  /** Highest altitude, m relative to home. */
  maxAlt: number;
  /** Arrival at each item along the route (non-positional items inherit). */
  at: Map<number, { distM: number; s: number; pos: [number, number] }>;
}

export const CLIMB_MS = 2.5;
export const DESCENT_MS = 1;

const has = (i: MissionItem): i is MissionItem & { lat: number; lon: number } =>
  i.lat !== undefined && i.lon !== undefined;

export function estimateRoute(
  items: MissionItem[],
  home: [number, number],
  cruise = 12,
): RouteEstimate {
  let pos = home;
  let alt = 0;
  let speed = cruise;
  let d = 0;
  let s = 0;
  let maxAlt = 0;
  const at = new Map<number, { distM: number; s: number; pos: [number, number] }>();
  let ended = false;
  for (const i of items) {
    // Return to launch lands at home: later items are never flown.
    if (ended) {
      at.set(i.seq, { distM: d, s, pos });
      continue;
    }
    if (i.kind === 'change-speed' && i.speed) speed = i.speed;
    if (i.kind === 'takeoff' || i.kind === 'vtol-takeoff') {
      if (has(i)) pos = [i.lon, i.lat];
      s += (i.alt ?? 0) / CLIMB_MS;
      alt = i.alt ?? alt;
    } else if (i.kind === 'rtl') {
      const leg = distanceM(pos, home);
      d += leg;
      s += leg / speed + alt / DESCENT_MS;
      pos = home;
      alt = 0;
      ended = true;
    } else if (has(i)) {
      const next: [number, number] = [i.lon, i.lat];
      const leg = distanceM(pos, next);
      const v = i.speed ?? speed;
      d += leg;
      s += leg / v;
      if (i.kind === 'land' || i.kind === 'vtol-land') {
        s += alt / DESCENT_MS;
        alt = 0;
      } else alt = i.alt ?? alt;
      pos = next;
    }
    if (i.kind === 'loiter' || i.kind === 'waypoint') s += i.holdS ?? 0;
    maxAlt = Math.max(maxAlt, alt);
    at.set(i.seq, { distM: d, s, pos });
  }
  return { distM: d, durationS: s, maxAlt, at };
}
