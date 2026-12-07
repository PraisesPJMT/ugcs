import { distanceM } from '@/ui/map';
import type { VitalsTileProps } from '@/ui/instruments';
import { clock, dist } from '@/features/operate/format';
import { estimateRoute, type RouteEstimate } from '@/services/estimate';
import { terrain } from '@/services/terrain';
import type { MissionDraft, MissionItem, MissionItemKind, Telemetry } from '@/services/types';

/** Terrain clearance below this is a warning on the item and the plan (MIS-10). */
export const MIN_CLEARANCE_M = 10;
/** Battery the plan must land with (battery failsafe reserve). */
export const RESERVE_PCT = 25;
/** Altitude limit of the planning tool, m relative to home. */
export const ALT_RANGE: [number, number] = [0, 120];

export const pad2 = (n: number) => String(n).padStart(2, '0');

const isPos = (i: MissionItem): i is MissionItem & { lat: number; lon: number } =>
  i.lat !== undefined && i.lon !== undefined;

/* ------------------------------------------------------------------ Edits */

/** Items renumbered 1…n after an insert or delete. */
export const renumber = (items: MissionItem[]) => items.map((i, k) => ({ ...i, seq: k + 1 }));

export function updateItem(items: MissionItem[], seq: number, patch: Partial<MissionItem>) {
  return items.map((i) => (i.seq === seq ? { ...i, ...patch, seq } : i));
}

/** Inserts after `seq` (0 = at the start); returns the items and the new item's seq. */
export function insertAfter(
  items: MissionItem[],
  seq: number,
  item: Omit<MissionItem, 'seq'> & { seq?: number },
): { items: MissionItem[]; seq: number } {
  const k = items.findIndex((i) => i.seq === seq) + 1;
  const next = [...items.slice(0, k), { ...item, seq: 0 }, ...items.slice(k)];
  return { items: renumber(next), seq: k + 1 };
}

export function removeItem(items: MissionItem[], seq: number) {
  return renumber(items.filter((i) => i.seq !== seq));
}

export function duplicateItem(items: MissionItem[], seq: number) {
  const src = items.find((i) => i.seq === seq);
  if (!src) return { items, seq };
  return insertAfter(items, seq, src);
}

/** Moves an item one place up (-1) or down (+1); returns the items and its new seq. */
export function moveItem(items: MissionItem[], seq: number, by: -1 | 1) {
  const k = items.findIndex((i) => i.seq === seq);
  const j = k + by;
  if (k < 0 || j < 0 || j >= items.length) return { items, seq };
  const next = [...items];
  [next[k], next[j]] = [next[j] as MissionItem, next[k] as MissionItem];
  return { items: renumber(next), seq: j + 1 };
}

/** A new waypoint at a map position, inheriting altitude and speed from the item before. */
export function newWaypoint(items: MissionItem[], after: number, lngLat: [number, number]) {
  const prev = [...items].reverse().find((i) => i.seq <= after && isPos(i));
  return insertAfter(items, after, {
    kind: 'waypoint',
    lon: lngLat[0],
    lat: lngLat[1],
    alt: prev?.alt ?? 60,
    holdS: 0,
  });
}

/* ------------------------------------------------------------ Differences */

const same = (a: MissionItem | undefined, b: MissionItem | undefined) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Sequence numbers whose item differs from the vehicle copy (added, edited or removed). */
export function changedSeqs(d: MissionDraft): number[] {
  const n = Math.max(d.items.length, d.uploaded.length);
  const out: number[] = [];
  for (let s = 1; s <= n; s++) {
    if (!same(d.items[s - 1], d.uploaded[s - 1])) out.push(s);
  }
  return out;
}

/* --------------------------------------------------------------- Estimates */

export interface Clearance {
  seq: number;
  /** m between the planned altitude and the terrain below. */
  clearanceM: number;
  terrainAmsl: number;
}

/** Terrain clearance at each positional item in flight (take-off and landing excluded). */
export function clearances(d: MissionDraft): Clearance[] {
  return d.items
    .filter(isPos)
    .filter((i) => !['takeoff', 'land', 'vtol-takeoff', 'vtol-land'].includes(i.kind))
    .map((i) => {
      const t = terrain.at(i.lon, i.lat);
      return { seq: i.seq, terrainAmsl: t, clearanceM: d.homeAmsl + (i.alt ?? 0) - t };
    });
}

export function minClearance(d: MissionDraft): Clearance | null {
  return clearances(d).reduce<Clearance | null>(
    (m, c) => (!m || c.clearanceM < m.clearanceM ? c : m),
    null,
  );
}

export interface PlanSummary {
  est: RouteEstimate;
  items: number;
  /** Battery left at landing, %, when the vehicle reports its pack. */
  batteryAtLanding: number | null;
  clearance: Clearance | null;
}

/**
 * Battery at landing: the pack's reported endurance is consumed in proportion
 * to the flight still to fly (the rest of the mission when flying it).
 */
export function summarise(d: MissionDraft, t: Telemetry | undefined, currentSeq = 0): PlanSummary {
  const est = estimateRoute(d.items, d.home);
  let battery: number | null = null;
  const b = t?.battery;
  if (b && b.remainingS > 0) {
    const flying = !!t.armed && currentSeq > 1;
    const done = flying ? (est.at.get(currentSeq - 1)?.s ?? 0) : 0;
    const left = Math.max(0, est.durationS - done);
    battery = Math.max(0, b.pct * (1 - left / b.remainingS));
  }
  return { est, items: d.items.length, batteryAtLanding: battery, clearance: minClearance(d) };
}

export type Tile = VitalsTileProps & { id: string };

/** Plan vitals (MIS-06 v2 summary, Figma 78:4082). */
export function planVitals(s: PlanSummary): Tile[] {
  const tiles: Tile[] = [
    {
      id: 'mission',
      icon: 'route',
      label: 'Mission',
      meta: `${s.items} items`,
      value: (s.est.distM / 1000).toFixed(2),
      unit: 'km',
    },
    {
      id: 'duration',
      icon: 'clock',
      label: 'Est. duration',
      meta: `max ${Math.round(s.est.maxAlt)} m AGL`,
      value: clock(s.est.durationS),
    },
  ];
  if (s.batteryAtLanding !== null) {
    const pct = s.batteryAtLanding;
    tiles.push({
      id: 'battery',
      icon: 'battery',
      label: 'Battery at landing',
      meta: `reserve ${RESERVE_PCT}`,
      value: String(Math.round(pct)),
      unit: '%',
      bar: pct / 100,
      level: pct < RESERVE_PCT / 2 ? 'critical' : pct < RESERVE_PCT ? 'caution' : 'nominal',
    });
  }
  if (s.clearance) {
    const c = s.clearance;
    tiles.push({
      id: 'terrain',
      icon: 'triangle-alert',
      label: 'Terrain clearance',
      meta: `item ${c.seq} · min ${MIN_CLEARANCE_M} m`,
      value: String(Math.round(c.clearanceM)),
      unit: 'm',
      level: c.clearanceM < MIN_CLEARANCE_M ? 'warning' : 'nominal',
    });
  }
  return tiles;
}

/** "14 items · 2.41 km · est. 6 min 20 s · max 60 m AGL" */
export function headerSummary(s: PlanSummary): string {
  const sec = Math.round(s.est.durationS);
  return [
    `${s.items} items`,
    dist(s.est.distM),
    `est. ${Math.floor(sec / 60)} min ${sec % 60} s`,
    `max ${Math.round(s.est.maxAlt)} m AGL`,
  ].join(' · ');
}

/* ------------------------------------------------------- Elevation profile */

export interface ProfileSample {
  /** Distance along the route, m. */
  d: number;
  terrain: number;
  /** Planned altitude AMSL. */
  planned: number;
}

/**
 * Elevation profile (MIS-10): terrain sampled every `stepM` along the flown
 * route and the planned altitude (AMSL) between items.
 */
export function elevationProfile(d: MissionDraft, stepM = 20): ProfileSample[] {
  const route: { pos: [number, number]; alt: number }[] = [{ pos: d.home, alt: 0 }];
  for (const i of d.items) {
    if (i.kind === 'rtl') {
      const last = route[route.length - 1];
      if (last) route.push({ pos: d.home, alt: last.alt });
      route.push({ pos: d.home, alt: 0 });
      break;
    }
    if (!isPos(i)) continue;
    const alt = i.kind === 'land' || i.kind === 'vtol-land' ? 0 : (i.alt ?? 0);
    route.push({ pos: [i.lon, i.lat], alt });
  }
  const out: ProfileSample[] = [];
  let acc = 0;
  for (let k = 1; k < route.length; k++) {
    const a = route[k - 1];
    const b = route[k];
    if (!a || !b) continue;
    const len = distanceM(a.pos, b.pos);
    const n = Math.max(1, Math.ceil(len / stepM));
    for (let j = 0; j <= n; j++) {
      if (j === 0 && k > 1) continue;
      const f = j / n;
      const lon = a.pos[0] + (b.pos[0] - a.pos[0]) * f;
      const lat = a.pos[1] + (b.pos[1] - a.pos[1]) * f;
      out.push({
        d: acc + len * f,
        terrain: terrain.at(lon, lat),
        planned: d.homeAmsl + a.alt + (b.alt - a.alt) * f,
      });
    }
    acc += len;
  }
  return out;
}

/* ---------------------------------------------------------------- Spine */

const TITLE: Partial<Record<MissionItemKind, string>> = {
  takeoff: 'Takeoff',
  waypoint: 'Waypoint',
  land: 'Land',
  rtl: 'Return to launch',
  loiter: 'Loiter (time)',
  roi: 'Region of interest',
  'change-speed': 'Change speed',
  'camera-trigger': 'Camera trigger',
};

export const itemTitle = (k: MissionItemKind) =>
  TITLE[k] ?? k.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

export interface PlanRow {
  seq: number;
  number: string;
  title: string;
  detail: string;
  warn: boolean;
  changed: boolean;
}

/** Spine rows: home (0H) then every item, with the leg length or item parameters. */
export function planRows(d: MissionDraft): PlanRow[] {
  const changed = new Set(changedSeqs(d));
  const clear = new Map(clearances(d).map((c) => [c.seq, c]));
  let prev = d.home;
  let alt = 0;
  let returned = false;
  const rows: PlanRow[] = [
    {
      seq: 0,
      number: '0H',
      title: 'Home',
      detail: `Launch point · ${Math.round(d.homeAmsl)} m AMSL`,
      warn: false,
      changed: false,
    },
  ];
  for (const i of d.items) {
    let detail = '—';
    let warn = false;
    if (isPos(i)) {
      const here: [number, number] = [i.lon, i.lat];
      const leg = Math.round(distanceM(prev, here));
      prev = here;
      if (i.kind === 'takeoff' || i.kind === 'vtol-takeoff') detail = `to ${i.alt ?? 0} m rel`;
      else if (i.kind === 'land' || i.kind === 'vtol-land')
        detail = returned || distanceM(here, d.home) < 5 ? 'at home' : `${leg} m from previous`;
      else {
        const c = clear.get(i.seq);
        warn = !!c && c.clearanceM < MIN_CLEARANCE_M;
        detail =
          warn && c
            ? `${i.alt ?? 0} m · terrain ${Math.round(c.clearanceM)} m below`
            : `${i.alt ?? 0} m · ${leg} m`;
      }
      alt = i.alt ?? alt;
    } else if (i.kind === 'camera-trigger') {
      detail = i.param ? `every ${i.param.replace(/^Distance /, '')}` : '—';
    } else if (i.kind === 'change-speed') {
      detail = `${i.speed ?? 0} m/s`;
    } else if (i.kind === 'loiter') {
      detail = `${i.holdS ?? 0} s · r ${i.radiusM ?? 0} m`;
    } else if (i.kind === 'rtl') {
      detail = `at ${alt} m`;
      returned = true;
    }
    rows.push({
      seq: i.seq,
      number: pad2(i.seq),
      title: itemTitle(i.kind),
      detail,
      warn,
      changed: changed.has(i.seq),
    });
  }
  return rows;
}
