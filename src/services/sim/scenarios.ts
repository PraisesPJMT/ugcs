import { distanceM, pxToLngLat } from '@/ui/map/projection';
import type { Alert, Mission, MissionItem, Telemetry, VehicleInfo } from '../types';

/**
 * Deterministic scenarios for the web build (Playwright, `npm run dev`): the same
 * vehicles, missions and telemetry the Rust SimulatedVehicle produces, frozen at
 * the state drawn in Figma so screenshots compare 1:1.
 */
export type ScenarioName = 'rotorcraft' | 'ugv' | 'rov' | 'fixed-wing' | 'vtol';
export type ScenarioState = 'nominal' | 'link-lost' | 'failsafe';

export interface Scenario {
  vehicle: VehicleInfo;
  mission: Mission;
  telemetry: Telemetry;
  alerts: Alert[];
}

const ll = (x: number, y: number) => pxToLngLat(x, y);
const at = (x: number, y: number) => {
  const [lon, lat] = ll(x, y);
  return { lon, lat };
};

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

function airMission(): Mission {
  const pos = (seq: number) => {
    const p = ROUTE_PX[seq];
    return p ? at(p[0], p[1]) : {};
  };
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
  const [hlon, hlat] = ll(...HOME_PX);
  return {
    id: 'survey-north-field',
    name: 'Survey north field',
    items,
    geofence: GEOFENCE_PX.map(([x, y]) => ll(x, y)),
    home: [hlon, hlat],
    currentSeq: 7,
    sync: 'in-sync',
    totalDistM: 0,
    remainingS: 252,
  };
}

const VEHICLE_PX: [number, number] = [1236, 542];

function baseTelemetry(id: string): Telemetry {
  const { lat, lon } = at(...VEHICLE_PX);
  return {
    vehicleId: id,
    time: Date.UTC(2026, 11, 7, 8, 41, 6),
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
    battery: { pct: 72, voltage: 22.8, remainingS: 700 },
    gnss: { fix: 'RTK fixed', sats: 18, hdop: 0.7 },
    wind: { speed: 9.8, gust: 12.1, dir: 250 },
    target: { speed: 12, alt: 60, heading: 92 },
    home: { distM: 412, bearing: 248 },
    distFlownM: 1210,
    flightTimeS: 702,
    vtolRegime: null,
  };
}

const ROTORCRAFT: VehicleInfo = {
  id: 'survey-01',
  name: 'Survey-01',
  category: 'multirotor',
  profile: 'rotorcraft',
  description: 'Multirotor · ArduPilot',
  firmware: 'ArduCopter 4.5.7',
  capabilities: [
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
  ],
};

function withDistances(m: Mission): Mission {
  const pts = m.items
    .filter((i) => i.lat !== undefined && i.lon !== undefined)
    .map((i) => [i.lon ?? 0, i.lat ?? 0] as const);
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a && b) d += distanceM(a, b);
  }
  return { ...m, totalDistM: d };
}

export function loadScenario(name: ScenarioName, state: ScenarioState): Scenario {
  // Stage 4 ships the rotorcraft reference; other profiles arrive in Stage 5.
  void name;
  const vehicle = ROTORCRAFT;
  const mission = withDistances(airMission());
  const telemetry = baseTelemetry(vehicle.id);
  const alerts: Alert[] = [
    {
      id: 'wind',
      vehicleId: vehicle.id,
      level: 'caution',
      message: 'Wind 9.8 m/s exceeds planned limit of 8.0 m/s',
      source: 'Weather',
      time: telemetry.time - 60_000,
      acknowledged: false,
    },
    {
      id: 'cell',
      vehicleId: vehicle.id,
      level: 'advisory',
      message: 'Battery 2 cell imbalance 0.21 V',
      source: 'Battery',
      time: telemetry.time - 120_000,
      acknowledged: false,
    },
  ];
  void state;
  return { vehicle, mission, telemetry, alerts };
}
