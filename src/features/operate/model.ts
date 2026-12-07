import type { Feature, FeatureCollection } from 'geojson';
import { distanceM } from '@/ui/map';
import type {
  Alert,
  Capability,
  Mission,
  MissionItem,
  Telemetry,
  VehicleInfo,
} from '@/services/types';
import type { FlightDataField, RibbonSpec, VitalsTileProps } from '@/ui/instruments';
import type { WaypointType } from '@/ui/map';
import { clock, dist, signed } from './format';

/**
 * Capability-driven view model for Operate (D-80/81): every section is derived
 * from what the vehicle reports. Missing capability → section not rendered.
 */
export const has = (v: VehicleInfo, c: Capability) => v.capabilities.includes(c);

export const isPositional = (i: MissionItem): i is MissionItem & { lat: number; lon: number } =>
  i.lat !== undefined && i.lon !== undefined;

export interface VitalSpec extends VitalsTileProps {
  id: string;
}

export function vitals(v: VehicleInfo, t: Telemetry, alerts: Alert[]): VitalSpec[] {
  const lost = t.link.state === 'lost';
  const age = `${Math.round(t.link.lostForS)} s old`;
  const level = (source: string): VitalSpec['level'] => {
    const a = alerts.find((x) => x.source === source && !x.acknowledged);
    return a && a.level !== 'advisory' ? a.level : 'nominal';
  };
  const out: VitalSpec[] = [];
  if (has(v, 'battery') && t.battery) {
    const b = t.battery;
    out.push({
      id: 'battery',
      icon: 'battery',
      label: lost ? `Battery · ${age}` : 'Battery',
      meta: lost ? 'frozen' : `${clock(b.remainingS)} left`,
      value: String(Math.round(b.pct)),
      unit: '%',
      bar: b.pct / 100,
      level: lost ? 'nominal' : level('Battery'),
      stale: lost,
    });
  }
  if (has(v, 'link')) {
    out.push(
      lost
        ? {
            id: 'link',
            icon: 'wifi',
            label: 'Link · telemetry radio',
            meta: `lost ${Math.round(t.link.lostForS)} s`,
            value: null,
            level: 'critical',
          }
        : {
            id: 'link',
            icon: 'wifi',
            label: 'Telemetry link',
            meta: `${t.link.lossPct.toFixed(1)} % loss`,
            value: signed(t.link.rssiDbm),
            unit: 'dBm',
            level: level('Link'),
          },
    );
  }
  if (has(v, 'gnss') && t.gnss) {
    out.push({
      id: 'gnss',
      icon: 'satellite',
      label: lost ? `GNSS · ${age}` : `GNSS · ${t.gnss.fix}`,
      meta: lost ? 'frozen' : `HDOP ${t.gnss.hdop.toFixed(1)}`,
      value: String(t.gnss.sats),
      unit: 'sats',
      level: lost ? 'nominal' : level('GNSS'),
      stale: lost,
    });
  }
  if (has(v, 'wind') && t.wind) {
    out.push({
      id: 'wind',
      icon: 'navigation',
      label: lost ? `Wind · ${age}` : 'Wind · estimated',
      meta: lost ? 'frozen' : `gust ${t.wind.gust.toFixed(1)}`,
      value: t.wind.speed.toFixed(1),
      unit: 'm/s',
      level: lost ? 'nominal' : level('Weather'),
      stale: lost,
    });
  }
  if (has(v, 'current')) {
    // Surface/ROV water current tile arrives with those profiles (Stage 5).
  }
  return out;
}

export function speedRibbon(v: VehicleInfo, t: Telemetry): RibbonSpec | undefined {
  if (!has(v, 'groundspeed')) return undefined;
  return {
    label: 'GND SPEED',
    value: t.groundSpeed,
    unit: 'm/s',
    min: 0,
    max: 25,
    target: t.target.speed ?? undefined,
    targetLabel: 'cmd',
    secondary:
      has(v, 'airspeed') && t.airSpeed !== null ? `AS ${t.airSpeed.toFixed(1)} m/s` : undefined,
  };
}

export function verticalRibbon(v: VehicleInfo, t: Telemetry): RibbonSpec | undefined {
  if (has(v, 'altitude') && t.altRel !== null) {
    const vs = t.climbRate ?? 0;
    return {
      label: 'ALT · AGL',
      value: t.altRel,
      unit: 'm',
      min: 0,
      max: 120,
      target: t.target.alt ?? undefined,
      targetLabel: 'target',
      secondary:
        t.climbRate === null ? undefined : `VS ${signed(vs, 1, true)} m/s ${vs >= 0 ? '↑' : '↓'}`,
    };
  }
  if (has(v, 'depth') && t.depth !== null) {
    return {
      label: 'DEPTH',
      value: t.depth,
      unit: 'm',
      min: 0,
      max: 100,
      target: t.target.alt ?? undefined,
      targetLabel: 'target',
    };
  }
  return undefined;
}

/** Distance from the vehicle along the route to each remaining positional item. */
export function routeDistances(m: Mission, t: Telemetry): Map<number, number> {
  const out = new Map<number, number>();
  let acc = 0;
  let prev: [number, number] = [t.lon, t.lat];
  for (const i of m.items) {
    if (i.seq < m.currentSeq) continue;
    if (isPositional(i)) {
      acc += distanceM(prev, [i.lon, i.lat]);
      prev = [i.lon, i.lat];
    }
    out.set(i.seq, acc);
  }
  return out;
}

export function flightData(
  v: VehicleInfo,
  t: Telemetry,
  m: Mission | undefined,
): FlightDataField[] {
  const f: FlightDataField[] = [{ id: 'time', label: 'FLIGHT TIME', value: clock(t.flightTimeS) }];
  f.push({
    id: 'home',
    label: 'HOME',
    value: `${dist(t.home.distM)} · ${Math.round(t.home.bearing)}°`,
  });
  f.push({ id: 'throttle', label: 'THROTTLE', value: `${Math.round(t.throttlePct)} %` });
  if (m && has(v, 'mission')) {
    const d = routeDistances(m, t).get(m.currentSeq);
    if (d !== undefined) f.push({ id: 'nextwp', label: 'NEXT WP', value: dist(d) });
  }
  if (t.climbRate !== null)
    f.push({ id: 'climb', label: 'CLIMB RATE', value: `${signed(t.climbRate, 1, true)} m/s` });
  f.push({ id: 'dist', label: 'DIST FLOWN', value: dist(t.distFlownM) });
  if (t.battery)
    f.push({ id: 'battime', label: 'BATTERY TIME', value: clock(t.battery.remainingS) });
  return f;
}

/* ---------- Mission geometry for the map ---------- */

export interface WaypointMarker {
  seq: number;
  lngLat: [number, number];
  type: WaypointType;
  label: string;
}

export function waypointMarkers(m: Mission): WaypointMarker[] {
  const pos = m.items.filter(isPositional);
  // Items sharing a position (e.g. last waypoint + Land) show the later one.
  const byKey = new Map<string, WaypointMarker>();
  for (const i of pos) {
    const type: WaypointType =
      i.kind === 'takeoff'
        ? 'takeoff'
        : i.kind === 'land'
          ? 'land'
          : i.kind === 'loiter'
            ? 'loiter'
            : i.kind === 'roi'
              ? 'roi'
              : i.seq < m.currentSeq
                ? 'completed'
                : i.seq === m.currentSeq
                  ? 'target'
                  : 'planned';
    const label =
      i.kind === 'takeoff' ? 'T' : i.kind === 'land' ? 'L' : i.kind === 'roi' ? 'R' : String(i.seq);
    byKey.set(`${i.lon.toFixed(7)},${i.lat.toFixed(7)}`, {
      seq: i.seq,
      lngLat: [i.lon, i.lat],
      type,
      label,
    });
  }
  return [...byKey.values()];
}

const line = (kind: string, coords: [number, number][]): Feature => ({
  type: 'Feature',
  properties: { kind },
  geometry: { type: 'LineString', coordinates: coords },
});

/** Completed (dotted), active leg (magenta) and planned (solid) paths. */
export function missionPaths(m: Mission): FeatureCollection {
  const pos = m.items.filter(isPositional);
  const done = pos.filter((i) => i.seq < m.currentSeq).map((i): [number, number] => [i.lon, i.lat]);
  const next = pos
    .filter((i) => i.seq >= m.currentSeq)
    .map((i): [number, number] => [i.lon, i.lat]);
  const features: Feature[] = [];
  if (done.length > 1) features.push(line('completed', done));
  const last = done[done.length - 1];
  const first = next[0];
  if (last && first) features.push(line('active', [last, first]));
  if (next.length > 1) features.push(line('planned', next));
  return { type: 'FeatureCollection', features };
}

export function geofence(m: Mission): FeatureCollection {
  const g = m.geofence;
  if (!g || g.length < 3) return { type: 'FeatureCollection', features: [] };
  const first = g[0];
  return {
    type: 'FeatureCollection',
    features: [line('geofence', first ? [...g, first] : g)],
  };
}

/* ---------- Mission spine ---------- */

const KIND_LABEL: Record<MissionItem['kind'], string> = {
  takeoff: 'Take off',
  waypoint: 'Waypoint',
  land: 'Land',
  rtl: 'Return to launch',
  loiter: 'Loiter',
  roi: 'Region of interest',
  'change-speed': 'Change speed',
  'camera-trigger': 'Camera trigger',
  surface: 'Surface',
  dive: 'Dive',
};
const SHORT: Partial<Record<MissionItem['kind'], string>> = {
  rtl: 'RTL',
  land: 'Land',
  takeoff: 'Take off',
};

export interface SpineRow {
  seq: number;
  state: 'done' | 'active' | 'next';
  number: string;
  title: string;
  detail: string;
  facts?: { label: string; value: string }[];
}

/** Window of the spine: 3 done, the active item, 5 next; the rest summarised. */
export function spineRows(
  m: Mission,
  t: Telemetry,
  before = 3,
  after = 5,
): { rows: SpineRow[]; more: string | null } {
  const d = routeDistances(m, t);
  const speed = Math.max(t.groundSpeed, 0.1);
  const idx = m.items.findIndex((i) => i.seq === m.currentSeq);
  const start = Math.max(0, idx - before);
  const end = Math.min(m.items.length, idx + 1 + after);
  const rows = m.items.slice(start, end).map((i): SpineRow => {
    const state = i.seq < m.currentSeq ? 'done' : i.seq === m.currentSeq ? 'active' : 'next';
    let detail = '';
    if (state === 'done')
      detail = i.passedS !== undefined ? `Passed ${clock(i.passedS).padStart(5, '0')}` : 'Passed';
    else if (i.kind === 'change-speed') detail = `${i.speed ?? 0} m/s`;
    else if (i.kind === 'camera-trigger') detail = i.param ?? '';
    else if (isPositional(i)) {
      const dm = d.get(i.seq) ?? 0;
      detail = `${dist(dm)} · ETA ${clock(dm / speed)}`;
    }
    const row: SpineRow = {
      seq: i.seq,
      state,
      number: String(i.seq).padStart(2, '0'),
      title: KIND_LABEL[i.kind],
      detail,
    };
    if (state === 'active') {
      row.facts = [
        { label: 'ALT', value: `${i.alt ?? 0} m` },
        { label: 'SPD', value: `${i.speed ?? 0} m/s` },
        { label: 'HOLD', value: `${i.holdS ?? 0} s` },
      ];
    }
    return row;
  });
  const rest = m.items.slice(end);
  const more = rest.length
    ? `+${rest.length} more · ${
        rest
          .map((i) => SHORT[i.kind])
          .filter(Boolean)
          .join(' · ') || 'items'
      }`
    : null;
  return { rows, more };
}
