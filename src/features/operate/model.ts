import type { Feature, FeatureCollection } from 'geojson';
import { distanceM, lngLatToPx, pxToLngLat } from '@/ui/map';
import type {
  Alert,
  Capability,
  DiveLog,
  Mission,
  MissionItem,
  Telemetry,
  VehicleInfo,
} from '@/services/types';
import type { FlightDataField, RibbonSpec, VitalsTileProps } from '@/ui/instruments';
import type { WaypointType } from '@/ui/map';
import { clock, dist, signed } from './format';
import { PROFILES } from './profiles';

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

const RANK = { advisory: 0, caution: 1, warning: 2, critical: 3 } as const;

/**
 * Tile level from any uncleared alert for its source: acknowledging silences
 * the alert bar but the condition (and the tile colour) remains.
 */
function levelFor(alerts: Alert[], vehicleId: string, source: string): VitalSpec['level'] {
  let best: VitalSpec['level'] = 'nominal';
  for (const a of alerts) {
    if (a.vehicleId !== vehicleId || a.source !== source || a.level === 'advisory') continue;
    if (best === 'nominal' || RANK[a.level] > RANK[best]) best = a.level;
  }
  return best;
}

export function vitals(v: VehicleInfo, t: Telemetry, alerts: Alert[]): VitalSpec[] {
  const p = PROFILES[v.profile];
  const x = t.extra ?? {};
  const lost = t.link.state === 'lost';
  const age = `${Math.round(t.link.lostForS)} s old`;
  const level = (source: string) => (lost ? 'nominal' : levelFor(alerts, v.id, source));
  /** Frozen variant of a tile after link loss (label gains its age). */
  const frozen = (tile: VitalSpec, short: string): VitalSpec =>
    lost
      ? { ...tile, label: `${short} · ${age}`, meta: 'frozen', level: 'nominal', stale: true }
      : tile;
  const out: VitalSpec[] = [];
  for (const id of p.vitals) {
    switch (id) {
      case 'vtol-phase':
        if (has(v, 'vtol-transition') && t.vtolRegime) {
          const phase = { hover: 'MC', transition: 'TRANS', forward: 'FW' }[t.vtolRegime];
          out.push(
            frozen(
              {
                id,
                icon: 'vehicle/vtol',
                label: 'Flight phase',
                meta:
                  x.transitionS !== undefined
                    ? `transition ${clock(x.transitionS).padStart(5, '0')}`
                    : undefined,
                value: phase,
              },
              'Flight phase',
            ),
          );
        }
        break;
      case 'battery':
        if (has(v, 'battery') && t.battery) {
          const b = t.battery;
          const packs = x.batteryPacks;
          const label =
            packs && packs > 1
              ? `Batteries · ${packs} packs`
              : has(v, 'lift-battery')
                ? 'Cruise battery'
                : 'Battery';
          const meta =
            x.cellDeltaV !== undefined
              ? `${signed(-x.cellDeltaV, 2)} V Δ`
              : b.remainingS >= 1800
                ? `${Math.round(b.remainingS / 60)} min left`
                : `${clock(b.remainingS)} left`;
          const fs = x.failsafe;
          if (fs && fs.source === 'Battery' && !lost) {
            // Battery failsafe: the voltage that tripped it leads (Figma 76:13147).
            out.push({
              id,
              icon: 'battery',
              label: 'Battery · critical',
              meta: `${Math.round(b.pct)} % · ${fs.short}`,
              value: b.voltage.toFixed(1),
              unit: 'V',
              bar: b.pct / 100,
              level: 'critical',
            });
            break;
          }
          out.push(
            frozen(
              {
                id,
                icon: 'battery',
                label,
                meta,
                value: String(Math.round(b.pct)),
                unit: '%',
                bar: b.pct / 100,
                level: level('Battery'),
              },
              label,
            ),
          );
        }
        break;
      case 'lift-battery':
        if (has(v, 'lift-battery') && x.liftBattery) {
          const lb = x.liftBattery;
          out.push(
            frozen(
              {
                id,
                icon: 'battery',
                label: 'Lift battery (quad)',
                meta: `${lb.landings} landing${lb.landings === 1 ? '' : 's'}`,
                value: String(Math.round(lb.pct)),
                unit: '%',
                bar: lb.pct / 100,
                level: level('Lift battery'),
              },
              'Lift battery',
            ),
          );
        }
        break;
      case 'fuel':
        if (has(v, 'fuel') && x.fuel) {
          const f = x.fuel;
          const h = Math.floor(f.remainingS / 3600);
          const m = Math.floor((f.remainingS % 3600) / 60);
          out.push(
            frozen(
              {
                id,
                icon: 'fuel',
                label: `Fuel · ${f.source}`,
                meta: `${h}:${String(m).padStart(2, '0')} h left`,
                value: String(Math.round(f.pct)),
                unit: '%',
                bar: f.pct / 100,
                level: level('Fuel'),
              },
              'Fuel',
            ),
          );
        }
        break;
      case 'airspeed-sensor':
        if (has(v, 'airspeed-sensor') && x.airspeedSensor) {
          const a = x.airspeedSensor;
          out.push(
            frozen(
              {
                id,
                icon: 'gauge',
                label: 'Airspeed sensor',
                meta: `${a.source} · ${a.deltaMs.toFixed(1)}`,
                value: a.ok ? 'OK' : 'FAIL',
                level: a.ok ? level('Airspeed sensor') : 'warning',
              },
              'Airspeed sensor',
            ),
          );
        }
        break;
      case 'tether':
        if (has(v, 'tether') && x.tether) {
          const te = x.tether;
          out.push(
            frozen(
              {
                id,
                icon: 'plug',
                label: 'Tether · paid out',
                meta: `of ${te.lengthM} m`,
                value: String(Math.round(te.paidOutM)),
                unit: 'm',
                bar: te.paidOutM / te.lengthM,
                level: level('Tether'),
              },
              'Tether',
            ),
          );
        }
        break;
      case 'leak':
        if (has(v, 'leak') && x.leak) {
          const l = x.leak;
          out.push(
            frozen(
              {
                id,
                icon: l.wet ? 'triangle-alert' : 'circle-check',
                label: 'Leak sensors',
                meta: `${l.sensors - l.wet} of ${l.sensors}`,
                value: l.wet ? 'LEAK' : 'Dry',
                level: l.wet ? 'critical' : level('Leak'),
              },
              'Leak sensors',
            ),
          );
        }
        break;
      case 'lights':
        if (has(v, 'lights') && x.lights) {
          out.push(
            frozen(
              {
                id,
                icon: 'sun',
                label: 'Lights',
                meta: `${x.lights.lamps} lamps`,
                value: String(Math.round(x.lights.pct)),
                unit: '%',
                bar: x.lights.pct / 100,
              },
              'Lights',
            ),
          );
        }
        break;
      case 'dvl':
        if (has(v, 'dvl') && x.dvl) {
          out.push(
            frozen(
              {
                id,
                icon: 'scan',
                label: x.dvl.lock ? 'DVL · bottom lock' : 'DVL · no lock',
                meta: 'altitude',
                value: x.dvl.lock ? x.dvl.altitudeM.toFixed(1) : null,
                unit: 'm',
                level: x.dvl.lock ? level('DVL') : 'caution',
              },
              'DVL',
            ),
          );
        }
        break;
      case 'link':
        if (has(v, 'link')) {
          const name = x.linkName;
          out.push(
            lost
              ? {
                  id,
                  icon: 'wifi',
                  label: `Link · ${name ?? 'telemetry radio'}`,
                  meta: `lost ${Math.round(t.link.lostForS)} s`,
                  value: null,
                  level: 'critical',
                }
              : {
                  id,
                  icon: 'wifi',
                  label: name ? `Link · ${name}` : 'Telemetry link',
                  meta: `${t.link.lossPct.toFixed(1)} % loss`,
                  value: signed(t.link.rssiDbm),
                  unit: 'dBm',
                  level: level('Link'),
                },
          );
        }
        break;
      case 'gnss':
        if (has(v, 'gnss') && t.gnss) {
          out.push(
            frozen(
              {
                id,
                icon: 'satellite',
                label: `GNSS · ${t.gnss.fix}`,
                meta: `HDOP ${t.gnss.hdop.toFixed(1)}`,
                value: String(t.gnss.sats),
                unit: 'sats',
                level: level('GNSS'),
              },
              'GNSS',
            ),
          );
        }
        break;
      case 'wind':
        if (has(v, 'wind') && t.wind) {
          out.push(
            frozen(
              {
                id,
                icon: 'navigation',
                label: 'Wind · estimated',
                meta:
                  p.windMeta === 'gust'
                    ? `gust ${t.wind.gust.toFixed(1)}`
                    : `from ${String(Math.round(t.wind.dir)).padStart(3, '0')}°`,
                value: t.wind.speed.toFixed(1),
                unit: 'm/s',
                level: level('Weather'),
              },
              'Wind',
            ),
          );
        }
        break;
    }
  }
  return out;
}

const vsText = (vs: number) => `VS ${signed(vs, 1, true)} m/s ${vs >= 0 ? '↑' : '↓'}`;

export function speedRibbon(v: VehicleInfo, t: Telemetry): RibbonSpec | undefined {
  const r = PROFILES[v.profile].speedRibbon;
  const air = r.source === 'air';
  if (air ? !has(v, 'airspeed') || t.airSpeed === null : !has(v, 'groundspeed')) return undefined;
  const x = t.extra ?? {};
  const secondary =
    r.secondary === 'airspeed'
      ? has(v, 'airspeed') && t.airSpeed !== null
        ? `AS ${t.airSpeed.toFixed(1)} m/s`
        : undefined
      : r.secondary === 'groundspeed'
        ? `GS ${t.groundSpeed.toFixed(1)} m/s`
        : r.secondary === 'direction'
          ? x.direction
            ? `DIR ${x.direction}`
            : undefined
          : x.lateralSpeed !== undefined
            ? `LAT ${x.lateralSpeed.toFixed(1)} m/s`
            : undefined;
  const ground = onGround(v, t);
  return {
    label: r.label,
    value: air ? (t.airSpeed ?? 0) : t.groundSpeed,
    unit: 'm/s',
    min: 0,
    max: r.max,
    target: ground ? null : (t.target.speed ?? undefined),
    targetLabel: x.failsafe?.short ?? r.targetLabel,
    secondary: ground ? 'on ground' : secondary,
  };
}

/** Disarmed on the ground (pre-flight): nothing commanded, the target is the take-off altitude. */
export const onGround = (v: VehicleInfo, t: Telemetry) =>
  has(v, 'altitude') && !t.armed && (t.altRel ?? 0) <= 0.1 && t.groundSpeed < 0.1;

export function verticalRibbon(v: VehicleInfo, t: Telemetry): RibbonSpec | undefined {
  const r = PROFILES[v.profile].verticalRibbon;
  const x = t.extra ?? {};
  const base = {
    label: r.label,
    min: 0,
    max: r.max,
    targetLabel: x.failsafe?.short ?? (onGround(v, t) ? 'takeoff' : r.targetLabel),
  };
  if (r.source === 'alt' && has(v, 'altitude') && t.altRel !== null) {
    return {
      ...base,
      value: t.altRel,
      unit: 'm',
      target: t.target.alt ?? undefined,
      secondary: t.climbRate === null ? undefined : vsText(t.climbRate),
    };
  }
  if (r.source === 'depth' && has(v, 'depth') && t.depth !== null) {
    return {
      ...base,
      value: t.depth,
      unit: 'm',
      target: t.target.alt ?? undefined,
      // Depth is positive down: a descending ROV has a negative vertical speed.
      secondary: t.climbRate === null ? undefined : vsText(t.climbRate),
    };
  }
  if (r.source === 'throttle') {
    return {
      ...base,
      value: t.throttlePct,
      unit: '%',
      decimals: 0,
      target: x.throttleCmdPct,
      secondary: x.steerDeg !== undefined ? `STEER ${signed(x.steerDeg, 0)}°` : undefined,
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
  const x = t.extra ?? {};
  const out: FlightDataField[] = [];
  for (const id of PROFILES[v.profile].flightData) {
    switch (id) {
      case 'time':
        out.push({ id, label: 'FLIGHT TIME', value: clock(t.flightTimeS) });
        break;
      case 'dive-time':
        out.push({ id, label: 'DIVE TIME', value: clock(t.flightTimeS) });
        break;
      case 'odometer':
        if (x.odometerM !== undefined)
          out.push({ id, label: 'ODOMETER', value: dist(x.odometerM) });
        break;
      case 'home':
        out.push({
          id,
          label: 'HOME',
          value: `${dist(t.home.distM)} · ${Math.round(t.home.bearing)}°`,
          level: x.failsafe?.short === 'RTL' ? 'critical' : undefined,
        });
        break;
      case 'dive-start':
        if (x.local) {
          const d = Math.hypot(x.local.x, x.local.y);
          const brg = (Math.atan2(x.local.x, x.local.y) * 180) / Math.PI;
          out.push({
            id,
            label: 'TO DIVE START',
            value: `${d.toFixed(1)} m · ${String(Math.round((brg + 360) % 360)).padStart(3, '0')}°`,
          });
        }
        break;
      case 'throttle':
        out.push({ id, label: 'THROTTLE', value: `${Math.round(t.throttlePct)} %` });
        break;
      case 'pitch-roll':
        if (t.pitch !== null && t.roll !== null)
          out.push({
            id,
            label: 'PITCH · ROLL',
            value: `${signed(t.pitch, 0, true)}° · ${signed(t.roll, 0, true)}°`,
          });
        break;
      case 'stall':
        if (x.stallMarginMs !== undefined)
          out.push({ id, label: 'STALL MARGIN', value: `${signed(x.stallMarginMs, 1, true)} m/s` });
        break;
      case 'lift-motors':
        if (x.liftMotors) out.push({ id, label: 'LIFT MOTORS', value: x.liftMotors });
        break;
      case 'water-temp':
        if (x.waterTempC !== undefined)
          out.push({ id, label: 'WATER TEMP', value: `${x.waterTempC.toFixed(1)} °C` });
        break;
      case 'pilot-gain':
        if (x.pilotGainPct !== undefined)
          out.push({ id, label: 'PILOT GAIN', value: `${Math.round(x.pilotGainPct)} %` });
        break;
      case 'nextwp':
        if (x.failsafe?.short === 'RTL') {
          out.push({
            id: 'rtl-eta',
            label: 'RTL ETA',
            value: clock(t.home.distM / Math.max(t.groundSpeed, 0.1)),
          });
        } else if (m && has(v, 'mission')) {
          const d = routeDistances(m, t).get(m.currentSeq);
          if (d !== undefined) out.push({ id, label: 'NEXT WP', value: dist(d) });
        }
        break;
      case 'climb':
        if (t.climbRate !== null)
          out.push({ id, label: 'CLIMB RATE', value: `${signed(t.climbRate, 1, true)} m/s` });
        break;
      case 'dist':
        out.push({ id, label: 'DIST FLOWN', value: dist(t.distFlownM) });
        break;
      case 'battime':
        if (t.battery) out.push({ id, label: 'BATTERY TIME', value: clock(t.battery.remainingS) });
        break;
    }
  }
  return out;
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
    const takeoff = i.kind === 'takeoff' || i.kind === 'vtol-takeoff';
    const land = i.kind === 'land' || i.kind === 'vtol-land';
    const type: WaypointType = takeoff
      ? 'takeoff'
      : land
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
    const label = takeoff ? 'T' : land ? 'L' : i.kind === 'roi' ? 'R' : String(i.seq);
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
  'vtol-takeoff': 'VTOL take off',
  'vtol-land': 'VTOL land',
  'transition-fw': 'Transition to FW',
  'transition-mc': 'Transition to MC',
  'landing-approach': 'Landing approach',
};
const SHORT: Partial<Record<MissionItem['kind'], string>> = {
  rtl: 'RTL',
  land: 'Land',
  takeoff: 'Take off',
};

export interface SpineRow {
  key: string;
  state: 'done' | 'active' | 'next';
  number: string;
  title: string;
  detail: string;
  facts?: { label: string; value: string }[] | undefined;
}

function facts(v: VehicleInfo, i: MissionItem): SpineRow['facts'] {
  const list = PROFILES[v.profile].spineFacts;
  if (!list.length) return undefined;
  const radius = i.radiusM ?? (v.profile === 'ugv' ? 2 : 40);
  return list.map((f) => {
    switch (f) {
      case 'alt':
        return { label: 'ALT', value: `${i.alt ?? 0} m` };
      case 'spd':
        return { label: 'SPD', value: `${i.speed ?? 0} m/s` };
      case 'aspd':
        return { label: 'ASPD', value: `${i.speed ?? 0} m/s` };
      case 'radius':
        return { label: 'RADIUS', value: `${radius} m` };
      case 'hold':
        return { label: 'HOLD', value: `${i.holdS ?? 0} s` };
    }
  });
}

/**
 * Window of the spine: some done items, the active item and the next ones;
 * the profile can pin the final items (landing sequence). Hidden items are
 * summarised in a "+N more" line.
 */
export function spineRows(
  v: VehicleInfo,
  m: Mission,
  t: Telemetry,
): { rows: SpineRow[]; more: string | null } {
  if (t.extra?.failsafe) return { rows: failsafeRows(v, m, t), more: null };
  if (t.link.state === 'lost') return { rows: linkLostRows(v, m, t), more: null };
  const { before, after, pinLast } = PROFILES[v.profile].spine;
  const labels = PROFILES[v.profile].kindLabels ?? {};
  const d = routeDistances(m, t);
  const speed = Math.max(t.groundSpeed, 0.1);
  const idx = Math.max(
    0,
    m.items.findIndex((i) => i.seq === m.currentSeq),
  );
  const start = Math.max(0, idx - before);
  let end = Math.min(m.items.length, idx + 1 + after);
  const pinStart = Math.max(end, m.items.length - pinLast);
  const pinned = pinLast ? m.items.slice(pinStart) : [];
  const hidden = m.items.slice(end, pinLast ? pinStart : m.items.length);
  if (!pinLast) end = Math.min(m.items.length, end);
  const row = (i: MissionItem): SpineRow => {
    const state = i.seq < m.currentSeq ? 'done' : i.seq === m.currentSeq ? 'active' : 'next';
    let detail = '';
    if (i.param) detail = i.param;
    else if (state === 'done')
      detail = i.passedS !== undefined ? `Passed ${clock(i.passedS).padStart(5, '0')}` : 'Passed';
    else if (i.kind === 'change-speed') detail = `${i.speed ?? 0} m/s`;
    else if (isPositional(i)) {
      const dm = d.get(i.seq) ?? 0;
      detail = `${dist(dm)} · ETA ${clock(dm / speed)}`;
    }
    return {
      key: String(i.seq),
      state,
      number: String(i.seq).padStart(2, '0'),
      title: labels[i.kind] ?? KIND_LABEL[i.kind],
      detail,
      facts: state === 'active' ? facts(v, i) : undefined,
    };
  };
  const rows = [...m.items.slice(start, end), ...pinned].map(row);
  let more: string | null = null;
  if (hidden.length) {
    const names = hidden.map((i) => SHORT[i.kind]).filter(Boolean);
    more =
      pinLast || !names.length
        ? `+${hidden.length} more`
        : `+${hidden.length} more · ${names.join(' · ')}`;
  }
  return { rows, more };
}

/** ROV dive log rows: past events, the current hold (active) and Surface. */
export function diveRows(log: DiveLog, t: Telemetry): SpineRow[] {
  const x = t.extra ?? {};
  const rows: SpineRow[] = log.events.map((e, n) => ({
    key: `e${n}`,
    state: 'done',
    number: clock(e.t).padStart(5, '0'),
    title: e.title,
    detail: e.detail,
  }));
  const since = Math.max(0, t.flightTimeS - log.current.t);
  rows.push({
    key: 'now',
    state: 'active',
    number: clock(log.current.t).padStart(5, '0'),
    title: log.current.title,
    detail: `${(t.depth ?? 0).toFixed(1)} m · ${clock(since)} so far`,
    facts: [
      { label: 'DEPTH', value: `${(t.depth ?? 0).toFixed(1)} m` },
      { label: 'HDG', value: `${String(Math.round(t.heading)).padStart(3, '0')}°` },
      ...(x.tether ? [{ label: 'TETHER', value: `${Math.round(x.tether.paidOutM)} m` }] : []),
    ],
  });
  rows.push({
    key: 'surface',
    state: 'next',
    number: '—',
    title: 'Surface',
    detail: 'Manual · hold to surface',
  });
  return rows;
}

/** Done items just before the current one (shown above a state-specific active row). */
function doneBefore(v: VehicleInfo, m: Mission, n: number): SpineRow[] {
  const labels = PROFILES[v.profile].kindLabels ?? {};
  return m.items
    .filter((i) => i.seq < m.currentSeq)
    .slice(-n)
    .map((i) => ({
      key: String(i.seq),
      state: 'done' as const,
      number: String(i.seq).padStart(2, '0'),
      title: labels[i.kind] ?? KIND_LABEL[i.kind],
      detail:
        i.param ??
        (i.passedS !== undefined ? `Passed ${clock(i.passedS).padStart(5, '0')}` : 'Passed'),
    }));
}

/**
 * Failsafe (DLG-04, Figma 76:13147): the failsafe action is the active item,
 * then landing, then the paused mission item.
 */
function failsafeRows(v: VehicleInfo, m: Mission, t: Telemetry): SpineRow[] {
  const fs = t.extra?.failsafe;
  const cur = m.items.find((i) => i.seq === m.currentSeq);
  const speed = Math.max(t.groundSpeed, 0.1);
  const rows = doneBefore(v, m, 2);
  rows.push({
    key: 'failsafe',
    state: 'active',
    number: fs?.short ?? 'RTL',
    title: fs?.short === 'LAND' ? 'Land' : 'Return to launch',
    detail: `${dist(t.home.distM)} · ETA ${clock(t.home.distM / speed)}`,
    facts: [
      { label: 'ALT', value: `${t.target.alt ?? Math.round(t.altRel ?? 0)} m` },
      { label: 'SPD', value: `${t.target.speed ?? Math.round(t.groundSpeed)} m/s` },
      ...(t.battery ? [{ label: 'BATT', value: `${t.battery.voltage.toFixed(1)} V` }] : []),
    ],
  });
  rows.push({
    key: 'land',
    state: 'next',
    number: '—',
    title: 'Land at home',
    detail: 'then disarm',
  });
  if (cur)
    rows.push({
      key: String(cur.seq),
      state: 'next',
      number: String(cur.seq).padStart(2, '0'),
      title: KIND_LABEL[cur.kind],
      detail: 'skipped · mission paused',
    });
  return rows;
}

/**
 * Link lost (DLG-03, Figma 76:12130): the last known item is active, followed
 * by what the vehicle is expected to do on its own (its GCS failsafe).
 */
function linkLostRows(v: VehicleInfo, m: Mission, t: Telemetry): SpineRow[] {
  const cur = m.items.find((i) => i.seq === m.currentSeq);
  const lostS = Math.round(t.link.lostForS);
  const timeout = t.extra?.gcsFailsafeTimeoutS ?? 20;
  const rows = doneBefore(v, m, 2);
  if (cur)
    rows.push({
      key: String(cur.seq),
      state: 'active',
      number: String(cur.seq).padStart(2, '0'),
      title: KIND_LABEL[cur.kind],
      detail: `last known · ${lostS} s ago`,
      facts: [
        { label: 'ALT', value: `${Math.round(t.altRel ?? cur.alt ?? 0)} m` },
        { label: 'SPD', value: `${cur.speed ?? Math.round(t.groundSpeed)} m/s` },
        { label: 'AGE', value: `${lostS} s` },
      ],
    });
  rows.push({
    key: 'expected-rtl',
    state: 'next',
    number: 'RTL',
    title: 'Return to launch',
    detail:
      lostS < timeout
        ? `Expected failsafe after ${timeout - lostS} s`
        : `Expected failsafe active · ${lostS - timeout} s`,
  });
  rows.push({
    key: 'expected-land',
    state: 'next',
    number: '—',
    title: 'Land at home',
    detail: `${dist(t.home.distM)} from last position`,
  });
  return rows;
}

/* ---------- Vitals detail popover (GLB-15 v2) ---------- */

export interface TileDetail {
  title: string;
  rows: [string, string][];
  action?: { label: string; route: string };
}

/** Detail rows for a vitals tile, from the same telemetry it summarises. */
export function tileDetail(id: string, t: Telemetry): TileDetail | null {
  const x = t.extra ?? {};
  switch (id) {
    case 'battery': {
      const b = t.battery;
      if (!b) return null;
      const rows: [string, string][] = [
        ['Remaining', `${Math.round(b.pct)} % · ${clock(b.remainingS)} min`],
        ['Voltage', `${b.voltage.toFixed(1)} V${b.cells ? ` (${b.cells}S)` : ''}`],
      ];
      if (b.currentA !== undefined) rows.push(['Current', `${b.currentA.toFixed(1)} A`]);
      if (b.consumedMah !== undefined)
        rows.push(['Consumed', `${b.consumedMah.toLocaleString('en-GB')} mAh`]);
      if (b.failsafe)
        rows.push(['Failsafe at', `${b.failsafe.voltage.toFixed(1)} V → ${b.failsafe.action}`]);
      return {
        title: x.batteryPacks && x.batteryPacks > 1 ? 'Power · Batteries' : 'Power · Battery 1',
        rows,
        action: { label: 'Open power setup', route: '/configure' },
      };
    }
    case 'link':
      return {
        title: `Link · ${t.link.transport}`,
        rows: [
          ['RSSI', `${signed(t.link.rssiDbm)} dBm`],
          ['Packet loss', `${t.link.lossPct.toFixed(1)} %`],
          ['Latency', `${t.link.latencyMs} ms`],
          ['Quality', `${t.link.qualityPct} %`],
        ],
        action: { label: 'Open link manager', route: '/settings' },
      };
    case 'gnss':
      return t.gnss
        ? {
            title: 'GNSS · Receiver 1',
            rows: [
              ['Fix', t.gnss.fix],
              ['Satellites', String(t.gnss.sats)],
              ['HDOP', t.gnss.hdop.toFixed(1)],
            ],
            action: { label: 'Open sensor setup', route: '/configure' },
          }
        : null;
    case 'wind':
      return t.wind
        ? {
            title: 'Wind · estimated',
            rows: [
              ['Speed', `${t.wind.speed.toFixed(1)} m/s`],
              ['Gust', `${t.wind.gust.toFixed(1)} m/s`],
              ['From', `${String(Math.round(t.wind.dir)).padStart(3, '0')}°`],
            ],
          }
        : null;
    case 'fuel':
      return x.fuel
        ? {
            title: `Fuel · ${x.fuel.source}`,
            rows: [
              ['Remaining', `${Math.round(x.fuel.pct)} %`],
              ['Endurance', clock(x.fuel.remainingS)],
            ],
          }
        : null;
    case 'tether':
      return x.tether
        ? {
            title: 'Tether',
            rows: [
              ['Paid out', `${Math.round(x.tether.paidOutM)} m`],
              ['Length', `${x.tether.lengthM} m`],
              ['Remaining', `${Math.round(x.tether.lengthM - x.tether.paidOutM)} m`],
            ],
          }
        : null;
    default:
      return null;
  }
}

/** Camera footprint drawn in Figma relative to the vehicle (design px offsets). */
const FOOTPRINT_PX: [number, number][] = [
  [-3, -8],
  [81, -8],
  [39, 70],
];

export function footprintFor(t: Telemetry): { fc: FeatureCollection; apex: [number, number] } {
  const [vx, vy] = lngLatToPx(t.lon, t.lat);
  const pts = FOOTPRINT_PX.map(([dx, dy]) => pxToLngLat(vx + dx, vy + dy));
  const apex = pts[2] ?? pxToLngLat(vx, vy);
  return {
    fc: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [...pts, pts[0] ?? apex] },
        },
      ],
    },
    apex,
  };
}
