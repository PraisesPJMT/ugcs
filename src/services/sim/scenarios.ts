import { distanceM, pxToLngLat } from '@/ui/map/projection';
import type {
  Alert,
  Capability,
  Checklist,
  ChecklistItem,
  DiveLog,
  SessionEvent,
  Mission,
  MissionItem,
  Telemetry,
  VehicleInfo,
  VehicleMode,
} from '../types';

/**
 * Deterministic scenarios for the web build (Playwright, `npm run dev`): the same
 * vehicles, missions and telemetry the Rust SimulatedVehicle produces, frozen at
 * the state drawn in Figma so screenshots compare 1:1.
 */
export type ScenarioName = 'rotorcraft' | 'ugv' | 'rov' | 'fixed-wing' | 'vtol';
export type ScenarioState = 'nominal' | 'link-lost' | 'failsafe' | 'preflight';

export interface Scenario {
  vehicle: VehicleInfo;
  mission?: Mission | undefined;
  diveLog?: DiveLog | undefined;
  telemetry: Telemetry;
  alerts: Alert[];
  /** Pre-operation checklist (OPS-14), preflight state only. */
  checklist?: Checklist | undefined;
  /** Session log (alert centre, GLB-06); generated from the vehicle when absent. */
  events?: SessionEvent[] | undefined;
}

/** Map-frame design px of the Operate map (alert bar shown) → lon/lat. */
const ll = (x: number, y: number) => pxToLngLat(x, y);
const at = (x: number, y: number) => {
  const [lon, lat] = ll(x, y);
  return { lon, lat };
};
/** Frames without an alert bar have a map region 32 px taller (centre shifts 16 px). */
const atTall = (x: number, y: number) => at(x, y - 16);

const T0 = Date.UTC(2026, 11, 7, 8, 41, 6);

type ModeRow = [group: string, label: string, reason?: string];
const modes = (rows: ModeRow[]): VehicleMode[] =>
  rows.map(([group, label, reason]) => ({
    id: `${group.split(' · ')[0] ?? group} · ${label}`,
    label,
    group,
    available: !reason,
    ...(reason ? { reason } : {}),
  }));

const COPTER_MODES = modes([
  ['AUTO', 'Mission'],
  ['AUTO', 'Guided'],
  ['ASSISTED', 'Loiter'],
  ['ASSISTED', 'Position hold'],
  ['ASSISTED', 'Altitude hold'],
  ['RETURN · HOLD', 'Return to launch'],
  ['RETURN · HOLD', 'Land'],
  ['RETURN · HOLD', 'Brake'],
  ['MANUAL', 'Stabilize', 'Stabilize needs an RC link'],
]);
const PLANE_MODES = modes([
  ['AUTO', 'Mission'],
  ['AUTO', 'Guided'],
  ['ASSISTED', 'Loiter'],
  ['ASSISTED', 'Cruise'],
  ['ASSISTED', 'FBW A'],
  ['RETURN · HOLD', 'Return to launch'],
  ['RETURN · HOLD', 'Circle'],
  ['MANUAL', 'Manual', 'Manual needs an RC link'],
]);
const VTOL_MODES = modes([
  ['AUTO', 'Mission'],
  ['AUTO', 'Guided'],
  ['ASSISTED', 'Loiter'],
  ['ASSISTED', 'QHover'],
  ['ASSISTED', 'QLoiter'],
  ['RETURN · HOLD', 'Return to launch'],
  ['RETURN · HOLD', 'QRTL'],
  ['RETURN · HOLD', 'QLand'],
  ['MANUAL', 'Manual', 'Manual needs an RC link'],
]);
const ROVER_MODES = modes([
  ['AUTO', 'Mission'],
  ['AUTO', 'Guided'],
  ['ASSISTED', 'Hold'],
  ['ASSISTED', 'Steering'],
  ['RETURN · HOLD', 'Return to start'],
  ['RETURN · HOLD', 'Smart return'],
  ['MANUAL', 'Manual'],
]);
const SUB_MODES = modes([
  ['MANUAL', 'Manual'],
  ['MANUAL', 'Stabilize'],
  ['MANUAL', 'Depth hold'],
  ['ASSISTED', 'Position hold', 'Position hold needs a DVL velocity lock'],
  ['RETURN · HOLD', 'Surface'],
]);

const AIR_CAPS: Capability[] = [
  'attitude',
  'heading',
  'groundspeed',
  'airspeed',
  'altitude',
  'battery',
  'gnss',
  'link',
  'wind',
  'mission',
  'camera',
  'gimbal',
  'cmd.arm',
  'cmd.takeoff',
  'cmd.land',
  'cmd.rtl',
  'cmd.hold',
  'cmd.goto',
];

/* ------------------------------------------------------------ rotorcraft */

/** Figma 63:10211 mission, in Operate map-frame design px. */
const ROUTE_PX: Record<number, [number, number]> = {
  1: [680, 600],
  2: [680, 380],
  3: [900, 260],
  4: [1080, 380],
  5: [1080, 600],
  6: [1230, 660],
  7: [1240, 430],
  8: [1240, 210],
  9: [1020, 120],
  12: [800, 140],
  14: [800, 140],
};
const HOME_PX: [number, number] = [718, 620];
const GEOFENCE_PX: [number, number][] = [
  [600, 70],
  [1320, 70],
  [1340, 740],
  [600, 750],
];

/** Flight time at which completed items were passed (spine: "Passed 06:12"). */
const PASSED: Record<number, number> = { 2: 130, 3: 245, 4: 372, 5: 520, 6: 658 };

const pos = (seq: number) => {
  const p = ROUTE_PX[seq];
  return p ? at(p[0], p[1]) : {};
};

function rotorMission(): Mission {
  const items: MissionItem[] = [
    { seq: 1, kind: 'takeoff', alt: 60, passedS: 21, ...pos(1) },
    ...[2, 3, 4, 5, 6, 7, 8, 9].map((seq): MissionItem => ({
      seq,
      kind: 'waypoint',
      alt: 60,
      speed: 12,
      holdS: 0,
      ...(PASSED[seq] !== undefined ? { passedS: PASSED[seq] } : {}),
      ...pos(seq),
    })),
    { seq: 10, kind: 'change-speed', speed: 8 },
    { seq: 11, kind: 'camera-trigger', param: 'Distance 20 m' },
    { seq: 12, kind: 'waypoint', alt: 60, speed: 8, holdS: 0, ...pos(12) },
    { seq: 13, kind: 'rtl' },
    { seq: 14, kind: 'land', alt: 0, ...pos(14) },
  ];
  return mission('survey-north-field', 'Survey north field', items, 7, HOME_PX, GEOFENCE_PX);
}

function mission(
  id: string,
  name: string,
  items: MissionItem[],
  currentSeq: number,
  home: [number, number],
  fence: [number, number][] | null,
  tall = false,
): Mission {
  const p = tall ? atTall(...home) : at(...home);
  const pts = items
    .filter((i) => i.lat !== undefined && i.lon !== undefined)
    .map((i) => [i.lon ?? 0, i.lat ?? 0] as const);
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) total += distanceM(a, b);
  }
  return {
    id,
    name,
    items,
    geofence: fence ? fence.map(([x, y]) => ll(x, y)) : null,
    home: [p.lon, p.lat],
    currentSeq,
    sync: 'in-sync',
    totalDistM: total,
    remainingS: 0,
  };
}

const VEHICLE_PX: [number, number] = [1236, 542];

function baseTelemetry(id: string): Telemetry {
  const { lat, lon } = at(...VEHICLE_PX);
  return {
    vehicleId: id,
    time: T0,
    link: {
      state: 'connected',
      transport: 'UDP 14550',
      latencyMs: 42,
      rssiDbm: -62,
      lossPct: 0.4,
      qualityPct: 98,
      lostForS: 0,
    },
    armed: true,
    mode: 'AUTO · Mission',
    modeShort: 'AUTO',
    lat,
    lon,
    altAmsl: 46,
    altRel: 58.2,
    depth: null,
    heading: 87,
    roll: 8,
    pitch: 3,
    groundSpeed: 12.4,
    airSpeed: 13.1,
    climbRate: 0.4,
    courseOverGround: 2,
    throttlePct: 46,
    battery: {
      pct: 72,
      voltage: 22.8,
      remainingS: 700,
      currentA: 14.2,
      consumedMah: 1840,
      cells: 6,
      failsafe: { voltage: 20, action: 'RTL' },
    },
    gnss: { fix: 'RTK fixed', sats: 18, hdop: 0.7 },
    wind: { speed: 9.8, gust: 12.1, dir: 250 },
    target: { speed: 12, alt: 60, heading: 92 },
    home: { distM: 412, bearing: 248 },
    distFlownM: 1210,
    flightTimeS: 702,
    vtolRegime: null,
  };
}

const alert = (
  vehicleId: string,
  id: string,
  level: Alert['level'],
  source: string,
  message: string,
  agoS: number,
  acknowledged = false,
  centre?: { summary: string; detail: string },
): Alert => ({
  id,
  vehicleId,
  level,
  message,
  source,
  time: T0 - agoS * 1000,
  acknowledged,
  ...centre,
});

/** Session event `agoS` seconds before the scenario clock. */
const event = (
  vehicleId: string,
  id: string,
  agoS: number,
  title: string,
  detail: string,
): SessionEvent => ({ id, vehicleId, time: T0 - agoS * 1000, title, detail });

/** Default session log: link up, mission upload and arming before the scenario clock. */
export function sessionEvents(s: Scenario): SessionEvent[] {
  if (s.events) return s.events;
  const id = s.vehicle.id;
  const out: SessionEvent[] = [];
  if (s.mission)
    out.push(
      event(id, 'upload', 600, 'Mission uploaded', `${s.mission.items.length} items · verified`),
    );
  if (s.telemetry.armed) out.push(event(id, 'armed', 1800, 'Armed', 'checklist complete'));
  out.push(event(id, 'link', 2340, 'Link established', s.telemetry.link.transport));
  return out;
}

function rotorcraft(): Scenario {
  const vehicle: VehicleInfo = {
    id: 'survey-01',
    name: 'Survey-01',
    category: 'multirotor',
    profile: 'rotorcraft',
    description: 'Multirotor · ArduPilot',
    firmware: 'ArduCopter 4.5.7',
    capabilities: AIR_CAPS,
    modes: COPTER_MODES,
  };
  return {
    vehicle,
    mission: rotorMission(),
    telemetry: baseTelemetry(vehicle.id),
    alerts: [
      alert(
        vehicle.id,
        'wind',
        'caution',
        'Weather',
        'Wind 9.8 m/s exceeds planned limit of 8.0 m/s',
        60,
        false,
        { summary: 'Wind exceeds planned limit', detail: '9.8 > 8.0 m/s' },
      ),
      alert(
        vehicle.id,
        'cell',
        'advisory',
        'Battery',
        'Battery 2 cell imbalance 0.21 V',
        120,
        false,
        {
          summary: 'Pack 2 cell imbalance',
          detail: '0.21 V',
        },
      ),
    ],
    events: [
      event(vehicle.id, 'upload', 606, 'Mission uploaded', '14 items · verified'),
      event(vehicle.id, 'rec', 666, 'Recording started', 'EO Main · H.265'),
      event(vehicle.id, 'rtk', 1746, 'GNSS RTK fixed', '18 sats'),
      event(vehicle.id, 'armed', 1806, 'Armed', 'checklist complete'),
      event(vehicle.id, 'link', 2346, 'Link established', 'UDP 14550 · MAVLink 2'),
    ],
  };
}

/* ------------------------------------------------------- fixed-wing / VTOL */

/** Same drawn route as OPS-01; seq numbers follow each mission. */
const FW_ROUTE: Record<number, [number, number]> = {
  1: [680, 600],
  2: [680, 380],
  3: [900, 260],
  4: [1080, 380],
  5: [1080, 600],
  6: [1155, 630],
  7: [1230, 660],
  9: [1240, 430],
  10: [1240, 210],
  11: [1020, 120],
  12: [1020, -400],
  13: [1020, -900],
  14: [1020, -1400],
  15: [900, -1700],
  16: [700, -1400],
  17: [700, -900],
  18: [760, -600],
  19: [800, -400],
  20: [800, -250],
  21: [800, -100],
  22: [800, 140],
};

function fixedWing(): Scenario {
  const vehicle: VehicleInfo = {
    id: 'ranger-fw',
    name: 'Ranger-FW',
    category: 'fixed-wing',
    profile: 'fixed-wing',
    description: 'Fixed-wing · PX4',
    firmware: 'PX4 1.15.2',
    capabilities: [...AIR_CAPS, 'airspeed-sensor'],
    modes: PLANE_MODES,
  };
  const p = (seq: number) => {
    const xy = FW_ROUTE[seq];
    return xy ? at(xy[0], xy[1]) : {};
  };
  const items: MissionItem[] = [];
  for (let seq = 1; seq <= 22; seq++) {
    const base = { seq, alt: 120, speed: 22, radiusM: 40, ...p(seq) };
    if (seq === 1) items.push({ ...base, kind: 'takeoff', alt: 40, passedS: 30 });
    else if (seq === 8) items.push({ seq, kind: 'camera-trigger', param: 'Distance 50 m' });
    else if (seq === 10)
      items.push({ ...base, kind: 'loiter', radiusM: 80, param: '3 turns · r 80 m' });
    else if (seq === 21)
      items.push({ ...base, kind: 'landing-approach', alt: 45, param: 'Glide 6° · 450 m' });
    else if (seq === 22) items.push({ ...base, kind: 'land', alt: 0, param: 'Runway 29' });
    else
      items.push({ ...base, kind: 'waypoint', ...(seq < 9 ? { passedS: 400 + seq * 120 } : {}) });
  }
  const seven = items.find((i) => i.seq === 7);
  if (seven) seven.passedS = 1300;
  return {
    vehicle,
    mission: mission('corridor-mapping', 'Corridor mapping', items, 9, HOME_PX, GEOFENCE_PX),
    telemetry: {
      ...baseTelemetry(vehicle.id),
      link: { ...baseTelemetry(vehicle.id).link, rssiDbm: -74, lossPct: 1.4, qualityPct: 96 },
      heading: 112,
      roll: 8,
      pitch: 3,
      groundSpeed: 24.1,
      airSpeed: 19.8,
      climbRate: 1.6,
      altRel: 118.4,
      altAmsl: 131,
      throttlePct: 62,
      battery: { pct: 64, voltage: 22.4, remainingS: 38 * 60 },
      gnss: { fix: '3D fix', sats: 21, hdop: 0.6 },
      wind: { speed: 6.2, gust: 8.4, dir: 250 },
      target: { speed: 22, alt: 120, heading: 2 },
      home: { distM: 2410, bearing: 304 },
      distFlownM: 11800,
      flightTimeS: 24 * 60 + 16,
      extra: {
        linkName: '900 MHz',
        airspeedSensor: { ok: true, source: 'pitot', deltaMs: 0.3 },
        stallMarginMs: 6.4,
      },
    },
    alerts: [
      alert(
        vehicle.id,
        'aspd',
        'caution',
        'Navigation',
        'Airspeed below cruise target by 2.2 m/s on climb',
        40,
      ),
      alert(vehicle.id, 'gnss', 'advisory', 'GNSS', 'GNSS HDOP rose to 0.9 for 6 s', 300),
    ],
  };
}

function vtol(): Scenario {
  const vehicle: VehicleInfo = {
    id: 'heron-vt',
    name: 'Heron-VT',
    category: 'vtol',
    profile: 'vtol',
    description: 'Quadplane VTOL · ArduPilot',
    firmware: 'ArduPlane 4.5.7',
    capabilities: [...AIR_CAPS, 'vtol-transition', 'lift-battery', 'cmd.transition'],
    modes: VTOL_MODES,
  };
  const route: Record<number, [number, number]> = {
    1: [680, 600],
    3: [680, 380],
    4: [1080, 380],
    5: [1230, 660],
    6: [1240, 430],
    8: [1240, 210],
    9: [1020, 120],
    10: [1020, -400],
    11: [800, -900],
    12: [500, -900],
    13: [600, -400],
    14: [800, -150],
    16: [800, 140],
  };
  const p = (seq: number) => {
    const xy = route[seq];
    return xy ? at(xy[0], xy[1]) : {};
  };
  const items: MissionItem[] = [];
  for (let seq = 1; seq <= 16; seq++) {
    const base = { seq, alt: 120, speed: 22, radiusM: 40, ...p(seq) };
    if (seq === 1)
      items.push({ ...base, kind: 'vtol-takeoff', alt: 40, param: 'to 40 m', passedS: 40 });
    else if (seq === 2)
      items.push({ seq, kind: 'transition-fw', param: '02:14 · 18 m/s', passedS: 134 });
    else if (seq === 7) items.push({ seq, kind: 'camera-trigger', param: 'Distance 40 m' });
    else if (seq === 15)
      items.push({ seq, kind: 'transition-mc', param: 'Back-transition 300 m out' });
    else if (seq === 16) items.push({ ...base, kind: 'vtol-land', alt: 0, param: 'Landing pad' });
    else
      items.push({
        ...base,
        kind: 'waypoint',
        ...(seq < 6 ? { passedS: seq === 5 ? 962 : 300 + seq * 150 } : {}),
      });
  }
  return {
    vehicle,
    mission: mission('pipeline-survey', 'Pipeline survey', items, 6, HOME_PX, GEOFENCE_PX),
    telemetry: {
      ...baseTelemetry(vehicle.id),
      link: { ...baseTelemetry(vehicle.id).link, rssiDbm: -71, lossPct: 1.1, qualityPct: 97 },
      heading: 112,
      roll: 8,
      pitch: 3,
      groundSpeed: 24.1,
      airSpeed: 19.6,
      climbRate: 1.6,
      altRel: 118.4,
      altAmsl: 131,
      throttlePct: 58,
      battery: { pct: 68, voltage: 22.6, remainingS: 31 * 60 },
      gnss: { fix: '3D fix', sats: 19, hdop: 0.7 },
      wind: { speed: 6.2, gust: 8.1, dir: 250 },
      target: { speed: 22, alt: 120, heading: 2 },
      home: { distM: 3060, bearing: 291 },
      distFlownM: 7300,
      flightTimeS: 18 * 60 + 22,
      vtolRegime: 'forward',
      extra: {
        linkName: '900 MHz',
        liftBattery: { pct: 41, landings: 1 },
        transitionS: 134,
        liftMotors: 'Idle · locked',
      },
    },
    alerts: [
      alert(
        vehicle.id,
        'lift',
        'caution',
        'Lift battery',
        'Quad lift battery 41 % · enough for one VTOL landing',
        30,
      ),
      alert(vehicle.id, 'wind', 'advisory', 'Weather', 'Crosswind 6.2 m/s at landing zone', 200),
    ],
  };
}

/* ------------------------------------------------------------------ UGV */

/** Figma 74:11513 (no alert bar), map-frame px of marker centres. */
const UGV_ROUTE: [number, number][] = [
  [520, 350],
  [840, 346],
  [842, 620],
  [850, 840],
  [1140, 880],
  [1260, 560],
  [1080, 330],
];

function ugv(): Scenario {
  const vehicle: VehicleInfo = {
    id: 'rover-03',
    name: 'Rover-03',
    category: 'ugv-wheeled',
    profile: 'ugv',
    description: 'Wheeled UGV · ArduPilot Rover',
    firmware: 'ArduRover 4.5.7',
    modes: ROVER_MODES,
    capabilities: [
      'heading',
      'groundspeed',
      'battery',
      'fuel',
      'gnss',
      'link',
      'mission',
      'camera',
      'gimbal',
      'cmd.arm',
      'cmd.start',
      'cmd.stop',
      'cmd.rtl',
      'cmd.hold',
      'cmd.goto',
    ],
  };
  const passed = [130, 295, 451];
  const items: MissionItem[] = UGV_ROUTE.map(([x, y], n): MissionItem => {
    const seq = n + 1;
    return {
      seq,
      kind: seq === 1 ? 'takeoff' : seq === 7 ? 'rtl' : 'waypoint',
      speed: 2.5,
      radiusM: 2,
      holdS: 0,
      ...(passed[n] !== undefined ? { passedS: passed[n] } : {}),
      ...atTall(x, y),
    };
  });
  const { lat, lon } = atTall(846, 738);
  const base = baseTelemetry(vehicle.id);
  return {
    vehicle,
    mission: mission('perimeter-patrol', 'Perimeter patrol', items, 4, [494, 386], null, true),
    telemetry: {
      ...base,
      lat,
      lon,
      link: { ...base.link, rssiDbm: -58, lossPct: 0.2 },
      altRel: null,
      altAmsl: 46,
      heading: 47,
      roll: -1,
      pitch: 3,
      groundSpeed: 2.4,
      airSpeed: null,
      climbRate: null,
      courseOverGround: 50,
      throttlePct: 38,
      battery: { pct: 74, voltage: 50.2, remainingS: 3.1 * 3600 },
      wind: null,
      target: { speed: 2.5, alt: null, heading: 52 },
      home: { distM: 1280, bearing: 212 },
      distFlownM: 1980,
      flightTimeS: 9 * 60 + 2,
      extra: {
        linkName: 'telemetry radio',
        batteryPacks: 2,
        cellDeltaV: 0.21,
        fuel: { pct: 61, remainingS: 2 * 3600 + 14 * 60, source: 'generator' },
        odometerM: 6420,
        steerDeg: -12,
        throttleCmdPct: 40,
        direction: 'Forward',
      },
    },
    alerts: [
      alert(
        vehicle.id,
        'pack',
        'caution',
        'Battery',
        'Pack 2 is 0.21 V below pack 1 · check balance',
        200,
        true,
      ),
    ],
  };
}

/* ------------------------------------------------------------------ ROV */

/** Local-frame trail from Figma 77:14836 (40 px = 1 m, origin at the dive start). */
function rovTrail(): [number, number][] {
  const P = 40;
  const o: [number, number] = [900, 560];
  const curves: [number, number][][] = [
    [
      [900, 560],
      [960, 520],
      [1040, 400],
      [1000, 330],
    ],
    [
      [1000, 330],
      [960, 260],
      [860, 260],
      [810, 360],
    ],
  ];
  const out: [number, number][] = [];
  for (const [a, b, c, d] of curves) {
    if (!a || !b || !c || !d) continue;
    for (let i = out.length ? 1 : 0; i <= 24; i++) {
      const t = i / 24;
      const u = 1 - t;
      const x = u ** 3 * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t ** 3 * d[0];
      const y = u ** 3 * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t ** 3 * d[1];
      out.push([(x - o[0]) / P, (o[1] - y) / P]);
    }
  }
  return out;
}

function rov(): Scenario {
  const vehicle: VehicleInfo = {
    id: 'reef-rov',
    name: 'Reef-ROV',
    category: 'rov',
    profile: 'rov',
    description: 'ROV · ArduSub · tethered',
    firmware: 'ArduSub 4.5.3',
    modes: SUB_MODES,
    capabilities: [
      'attitude',
      'heading',
      'groundspeed',
      'depth',
      'battery',
      'tether',
      'leak',
      'lights',
      'dvl',
      'local-position',
      'link',
      'camera',
      'gimbal',
      'cmd.arm',
      'cmd.dive',
      'cmd.surface',
      'cmd.hold',
    ],
  };
  const base = baseTelemetry(vehicle.id);
  const trail = rovTrail();
  const last = trail[trail.length - 1] ?? [0, 0];
  return {
    vehicle,
    diveLog: {
      id: 'reef-dive-3',
      name: 'Reef inspection · dive 3',
      maxDepthM: 20.4,
      events: [
        { t: 0, title: 'Dive started', detail: 'Surface · Reef-ROV armed' },
        { t: 210, title: 'Descended to 10 m', detail: 'Vertical −0.4 m/s' },
        { t: 428, title: 'DVL bottom lock', detail: 'Altitude 2.1 m' },
        { t: 891, title: 'Event marked', detail: 'Coral damage · photo 0142' },
      ],
      current: { t: 1198, title: 'Depth hold' },
      trail,
    },
    telemetry: {
      ...base,
      link: { ...base.link, transport: 'Tether UDP 14550' },
      mode: 'MANUAL · Depth hold',
      modeShort: 'DEPTH HOLD',
      altRel: null,
      depth: 18.6,
      heading: 212,
      roll: 4,
      pitch: 2,
      groundSpeed: 0.3,
      airSpeed: null,
      climbRate: -0.2,
      courseOverGround: null,
      throttlePct: 12,
      battery: { pct: 72, voltage: 15.4, remainingS: 700 },
      gnss: null,
      wind: null,
      target: { speed: 0, alt: 20, heading: 299 },
      home: { distM: Math.hypot(last[0], last[1]), bearing: 0 },
      distFlownM: 42,
      flightTimeS: 23 * 60 + 10,
      extra: {
        tether: { paidOutM: 34, lengthM: 100 },
        leak: { sensors: 2, wet: 0 },
        lights: { pct: 70, lamps: 2 },
        dvl: { lock: true, altitudeM: 2.1 },
        waterTempC: 9.4,
        pilotGainPct: 65,
        lateralSpeed: 0,
        local: { x: last[0], y: last[1] },
      },
    },
    alerts: [
      alert(
        vehicle.id,
        'current',
        'caution',
        'Current',
        'Water current 0.6 m/s is pushing the vehicle off station',
        120,
        true,
      ),
    ],
  };
}

const BUILDERS: Record<ScenarioName, () => Scenario> = {
  rotorcraft,
  'fixed-wing': fixedWing,
  vtol,
  ugv,
  rov,
};

/** Link lost 14 s ago (DLG-03, Figma 76:12130): telemetry frozen at the last sample. */
function linkLost(s: Scenario): Scenario {
  const lostForS = 14;
  const t = s.telemetry;
  return {
    ...s,
    telemetry: {
      ...t,
      link: { ...t.link, state: 'lost', lostForS, qualityPct: 0 },
      extra: {
        ...t.extra,
        linkName: t.extra?.linkName ?? 'telemetry radio',
        gcsFailsafeTimeoutS: 20,
      },
    },
    alerts: [
      alert(
        s.vehicle.id,
        'link',
        'critical',
        'Link',
        `Telemetry link lost ${lostForS} s ago · expected vehicle failsafe: Return to launch`,
        lostForS,
      ),
      ...s.alerts,
    ],
  };
}

/** Battery failsafe → RTL (DLG-04, Figma 76:13147). */
function failsafe(s: Scenario): Scenario {
  const t = s.telemetry;
  const voltage = 19.8;
  return {
    ...s,
    telemetry: {
      ...t,
      mode: 'RTL · Failsafe',
      modeShort: 'RTL',
      throttlePct: 52,
      flightTimeS: t.flightTimeS + 23,
      battery: t.battery ? { ...t.battery, pct: 18, voltage, remainingS: 140 } : null,
      target: { ...t.target, speed: 10, heading: t.home.bearing },
      extra: {
        ...t.extra,
        linkName: t.extra?.linkName ?? 'telemetry radio',
        failsafe: {
          source: 'Battery',
          reason: 'Battery critical',
          trigger: 'BATT_CRT_VOLT < 20.0 V',
          action: 'RTL · BATT_FS_CRT_ACT = 1',
          short: 'RTL',
          startedAt: T0 - 6000,
        },
      },
    },
    alerts: [
      alert(
        s.vehicle.id,
        'failsafe',
        'critical',
        'Battery',
        `FAILSAFE · Battery critical (${voltage.toFixed(1)} V) · vehicle returning to launch`,
        6,
      ),
      ...s.alerts.filter((a) => a.source !== 'Battery'),
    ],
  };
}

/** Disarmed on the ground with the pre-flight checklist open (OPS-14, Figma 102:15901). */
const CHECKLIST_NAME: Record<VehicleInfo['profile'], string> = {
  rotorcraft: 'Pre-flight checklist',
  'fixed-wing': 'Pre-flight checklist',
  vtol: 'Pre-flight checklist',
  ugv: 'Pre-drive checklist',
  rov: 'Pre-dive checklist',
  surface: 'Pre-departure checklist',
};

/** The physical safety check differs per vehicle; the rest is common. */
const SECURE_CHECK: Record<VehicleInfo['profile'], string> = {
  rotorcraft: 'Props secure',
  'fixed-wing': 'Control surfaces free',
  vtol: 'Props & surfaces secure',
  ugv: 'E-stop tested',
  rov: 'Tether & seals checked',
  surface: 'Hull & props checked',
};

/** Pre-operation checklist (OPS-14 v2, Figma 102:15901): 9 of 14 passed, wind failing. */
function preflightChecklist(s: Scenario): Checklist {
  const v = s.vehicle;
  const t = s.telemetry;
  const c = (
    id: string,
    title: string,
    mode: ChecklistItem['mode'],
    state: ChecklistItem['state'],
    extra: Partial<ChecklistItem> = {},
  ): ChecklistItem => ({ id, title, mode, state, required: true, ...extra });
  const items: ChecklistItem[] = [
    c('battery', 'Battery ≥ 95 %', 'auto', 'passed', {
      detail: `${(t.battery?.voltage ?? 0).toFixed(1)} V · ${Math.round(t.battery?.pct ?? 0)} %`,
    }),
  ];
  if (t.gnss)
    items.push(
      c('gnss', 'GNSS RTK fixed', 'auto', 'passed', {
        detail: `${t.gnss.sats} sats · HDOP ${t.gnss.hdop.toFixed(1)}`,
      }),
    );
  items.push(c('compass', 'Compass healthy', 'auto', 'passed', { detail: 'EKF3' }));
  if (s.mission)
    items.push(
      c('mission', 'Mission on vehicle', 'auto', 'passed', {
        detail: `${s.mission.items.length} items · in sync`,
      }),
      c('fence', 'Geofence enabled', 'auto', 'passed', { detail: '4 vertices' }),
    );
  if (t.wind)
    items.push(
      c('wind', 'Wind within limit', 'auto', 'failed', {
        detail: `${t.wind.speed.toFixed(1)} m/s > 8.0 m/s`,
      }),
    );
  items.push(
    c('secure', SECURE_CHECK[v.profile], 'manual', 'passed', { by: 'Operator' }),
    c('payload', 'Payload & gimbal check', 'manual', 'pending', {
      detail: 'Tilt sweep −90° → 0°',
      steps: { current: 2, total: 3 },
      by: 'Operator',
      startedAt: T0 - 14_000,
    }),
    c('airspace', 'Airspace clear', 'manual', 'pending'),
    c('spotter', 'Spotter briefed', 'manual', 'pending'),
    c('rc', 'RC link & failsafe', 'auto', 'pending', { waitingFor: 'RC detected' }),
    c('camera', 'Camera ready', 'auto', 'passed', { short: 'camera' }),
    c('logging', 'Logging active', 'auto', 'passed', { short: 'logging' }),
    c('home', 'Home position set', 'auto', 'passed', { short: 'home' }),
  );
  return {
    id: `${v.id}-preflight`,
    vehicleId: v.id,
    name: CHECKLIST_NAME[v.profile],
    profileLabel: `${v.description.split(' · ')[0] ?? v.category} · ${s.mission ? 'survey' : 'manual'}`,
    items,
    activeId: 'payload',
  };
}

function preflight(s: Scenario): Scenario {
  const t = s.telemetry;
  // Charged for the pre-flight battery check (Figma's 72 % tile is reused OPS-01 mock data).
  const battery = t.battery ? { ...t.battery, pct: 98, voltage: 22.9, remainingS: 960 } : null;
  const ready: Scenario = { ...s, telemetry: { ...t, battery } };
  const checklist = preflightChecklist(ready);
  const left = checklist.items.filter((i) => i.state !== 'passed').length;
  return {
    ...s,
    checklist,
    telemetry: {
      ...t,
      battery,
      armed: false,
      throttlePct: 0,
      groundSpeed: 0,
      airSpeed: null,
      altRel: 0,
      climbRate: 0,
      roll: 0,
      pitch: 0,
      flightTimeS: 0,
      distFlownM: 0,
    },
    alerts: [
      alert(
        s.vehicle.id,
        'checklist',
        'caution',
        'Checklist',
        `${checklist.name} incomplete · ${left} of ${checklist.items.length} checks remaining before arming`,
        30,
      ),
      ...s.alerts,
    ],
  };
}

export function loadScenario(name: ScenarioName, state: ScenarioState): Scenario {
  const s = (BUILDERS[name] ?? rotorcraft)();
  if (state === 'link-lost') return linkLost(s);
  if (state === 'failsafe') return failsafe(s);
  if (state === 'preflight') return preflight(s);
  return s;
}
