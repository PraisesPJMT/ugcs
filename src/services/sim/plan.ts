import { ANCHOR, METRES_PER_PX, distanceM, lngLatToPx, pxToLngLat } from '@/ui/map/projection';
import { isTauri } from '@/services/window';
import type {
  LibraryEntry,
  Mission,
  MissionDraft,
  MissionItem,
  VehicleCategory,
} from '@/services/types';

/**
 * Planning data for the simulator: a synthetic terrain model standing in for
 * SRTM 30 m, the GCS-side draft of each vehicle's mission and the mission
 * library. Mirrored in `src-tauri/src/plan/` so both builds show the same plan.
 */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Launch point elevation of the simulated field, m AMSL. */
export const HOME_AMSL = 46;

/**
 * The desktop simulator flies from AFIT Kaduna (`src-tauri/src/vehicle/geo.rs`,
 * `plan::HOME_AMSL`); the web scenario keeps the Figma reference area so its
 * screenshots match. The terrain model is laid out around whichever is in use.
 */
const DESKTOP_HOME = { lon: 7.44748, lat: 10.6099, amsl: 615 } as const;
const fieldAmsl = () => (isTauri() ? DESKTOP_HOME.amsl : HOME_AMSL);

/** Operate-map px of a point in the simulated field. */
function fieldPx(lon: number, lat: number): [number, number] {
  if (!isTauri()) return lngLatToPx(lon, lat);
  const k = Math.PI / 180;
  const R = 6378137;
  const dx = (lon - DESKTOP_HOME.lon) * k * Math.cos(DESKTOP_HOME.lat * k) * R;
  const dy = (lat - DESKTOP_HOME.lat) * k * R;
  return [ANCHOR.x + dx / METRES_PER_PX, ANCHOR.y - dy / METRES_PER_PX];
}

/** Item 9 of the survey (Operate map px) sits on the field's hill. */
const HILL_PX: [number, number] = [1020, 120];
/** Hill top above the launch point: item 9 at 45 m rel clears it by 8 m. */
const HILL_TOP_REL = 37;
const HILL_SIGMA_PX = 90;

const undulation = (x: number, y: number) =>
  fieldAmsl() + 6 * Math.sin(x / 130) * Math.cos(y / 170) + 3 * Math.sin((x + y) / 310);

/** Terrain elevation, m AMSL (deterministic; replaces the SRTM tile set). */
export function terrainAmsl(lon: number, lat: number): number {
  const [x, y] = fieldPx(lon, lat);
  const d2 = (x - HILL_PX[0]) ** 2 + (y - HILL_PX[1]) ** 2;
  const amplitude = fieldAmsl() + HILL_TOP_REL - undulation(...HILL_PX);
  return undulation(x, y) + amplitude * Math.exp(-d2 / (2 * HILL_SIGMA_PX ** 2));
}

const at = (x: number, y: number): [number, number] => pxToLngLat(x, y);

/**
 * The saved plan for a vehicle. The survey's draft carries three local edits
 * (items 7, 9, 10) not yet uploaded, as in Figma 78:3395 / 78:4326.
 */
export function simulatedDraft(vehicleId: string, m: Mission, savedAt: number): MissionDraft {
  const uploaded = m.items.map((i) => ({ ...i }));
  let items = m.items.map((i) => ({ ...i }));
  let rally: [number, number][] = [];
  if (m.id === 'survey-north-field') {
    items = items.map((i): MissionItem => {
      if (i.seq === 7) return { ...i, radiusM: 2, speed: 8 };
      if (i.seq === 9) return { ...i, alt: 45 };
      if (i.seq === 10) return { seq: 10, kind: 'loiter', holdS: 30, radiusM: 25 };
      return i;
    });
    rally = [at(574, 694), at(1394, 114)];
  }
  return {
    vehicleId,
    missionId: m.id,
    name: m.name,
    items,
    uploaded,
    home: m.home,
    homeAmsl: HOME_AMSL,
    geofence: m.geofence,
    rally,
    savedAt,
  };
}

const DAY = 86_400_000;
const pathLen = (pts: [number, number][]) =>
  pts.slice(1).reduce((s, p, i) => s + distanceM(pts[i] ?? p, p), 0);

function routeOf(m: Mission): [number, number][] {
  return m.items
    .filter((i) => i.lat !== undefined && i.lon !== undefined)
    .map((i): [number, number] => [i.lon ?? 0, i.lat ?? 0]);
}

/** Route in a 0–1 box for the library preview. */
function normalise(pts: [number, number][]): [number, number][] {
  const px = pts.map(([lon, lat]) => lngLatToPx(lon, lat));
  const xs = px.map((p) => p[0]);
  const ys = px.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.max(x1 - x0, y1 - y0) || 1;
  return px.map(([x, y]) => [(x - x0) / s, (y - y0) / s]);
}

export interface FleetMission {
  vehicle: string;
  category: VehicleCategory;
  mission: Mission;
  /** True when the GCS draft differs from the vehicle copy. */
  modified: boolean;
  durationS: number;
}

/**
 * Mission library (MIS-08): the missions loaded on the fleet's vehicles plus
 * the saved plans and templates in the local database.
 */
export function simulatedLibrary(fleet: FleetMission[], now: number): LibraryEntry[] {
  const onFleet = fleet.map((f, i): LibraryEntry => ({
    id: f.mission.id,
    name: f.mission.name,
    kind: 'mission',
    category: f.category,
    pattern: 'Waypoints',
    items: f.mission.items.length,
    distM: pathLen(routeOf(f.mission)),
    durationS: f.durationS,
    status: f.modified
      ? { kind: 'modified', vehicle: f.vehicle }
      : { kind: 'on-vehicle', vehicle: f.vehicle },
    modifiedAt: now - (i + 1) * 47 * 60_000,
    usedThisWeek: true,
    altitude: `${Math.max(...f.mission.items.map((it) => it.alt ?? 0))} m rel`,
    energyPct: null,
    geofence: f.mission.geofence
      ? `Inclusion polygon · ${f.mission.geofence.length} vertices`
      : 'None',
    preview: normalise(routeOf(f.mission)),
    sequence: f.mission.items.slice(0, 5).map((it) => ({
      number: String(it.seq),
      title:
        ({ rtl: 'Return to launch' } as Record<string, string>)[it.kind] ??
        cap(it.kind.replace(/-/g, ' ')),
      detail: it.alt !== undefined ? `${it.alt} m` : (it.param ?? '—'),
    })),
  }));
  const grid: [number, number][] = [
    [0.02, 0.9],
    [0.15, 0.7],
    [0.95, 0.15],
    [0.15, 0.15],
    [0.15, 0.35],
    [0.95, 0.35],
    [0.95, 0.55],
    [0.15, 0.55],
    [0.15, 0.75],
    [0.95, 0.75],
  ];
  const saved: LibraryEntry[] = [
    {
      id: 'quarry-survey-north',
      name: 'Quarry survey north',
      kind: 'mission',
      category: 'multirotor',
      pattern: 'Survey grid',
      items: 14,
      distM: 4800,
      durationS: 18 * 60,
      status: { kind: 'saved' },
      modifiedAt: now - 2 * DAY,
      usedThisWeek: true,
      altitude: '60 m AGL · terrain follow',
      energyPct: 62,
      geofence: 'Inclusion polygon · 4 vertices',
      preview: grid,
      sequence: [
        { number: '1', title: 'Takeoff', detail: '60 m' },
        { number: '2', title: 'Survey leg 1', detail: '420 m · 8 m/s' },
        { number: '3', title: 'Survey leg 2', detail: '420 m' },
        { number: '4', title: 'Survey legs 3 … 12', detail: '3.4 km' },
        { number: '14', title: 'Return to launch', detail: 'RTL' },
      ],
    },
    {
      id: 'hull-inspection-port',
      name: 'Hull inspection port',
      kind: 'mission',
      category: 'rov',
      pattern: 'Inspection',
      items: 11,
      distM: 400,
      durationS: 32 * 60,
      status: { kind: 'saved' },
      modifiedAt: now - 3 * DAY,
      usedThisWeek: false,
      altitude: '4 m depth · hold',
      energyPct: 35,
      geofence: 'None',
      preview: [
        [0.1, 0.5],
        [0.9, 0.5],
        [0.9, 0.6],
        [0.1, 0.6],
      ],
      sequence: [
        { number: '1', title: 'Dive', detail: '4 m' },
        { number: '2', title: 'Hull pass 1', detail: '40 m' },
        { number: '11', title: 'Surface', detail: '—' },
      ],
    },
    {
      id: 'tower-inspection',
      name: 'Tower inspection',
      kind: 'template',
      category: 'multirotor',
      pattern: 'Template · orbit',
      items: 6,
      distM: null,
      durationS: null,
      status: { kind: 'template' },
      modifiedAt: now - 9 * DAY,
      usedThisWeek: false,
      altitude: 'Set per site',
      energyPct: null,
      geofence: 'None',
      preview: Array.from({ length: 13 }, (_, k): [number, number] => [
        0.5 + 0.4 * Math.cos((k / 12) * 2 * Math.PI),
        0.5 + 0.4 * Math.sin((k / 12) * 2 * Math.PI),
      ]),
      sequence: [
        { number: '1', title: 'Takeoff', detail: 'site altitude' },
        { number: '2', title: 'Orbit', detail: 'radius 30 m' },
        { number: '6', title: 'Return to launch', detail: 'RTL' },
      ],
    },
    {
      id: 'search-expanding-square',
      name: 'Search pattern (expanding square)',
      kind: 'template',
      category: 'multirotor',
      pattern: 'Template',
      items: 8,
      distM: null,
      durationS: null,
      status: { kind: 'template' },
      modifiedAt: now - 16 * DAY,
      usedThisWeek: false,
      altitude: 'Set per search',
      energyPct: null,
      geofence: 'None',
      preview: [
        [0.5, 0.5],
        [0.6, 0.5],
        [0.6, 0.6],
        [0.4, 0.6],
        [0.4, 0.4],
        [0.8, 0.4],
        [0.8, 0.8],
        [0.2, 0.8],
        [0.2, 0.2],
      ],
      sequence: [
        { number: '1', title: 'Takeoff', detail: 'search altitude' },
        { number: '2', title: 'Expanding legs', detail: 'track spacing' },
        { number: '8', title: 'Return to launch', detail: 'RTL' },
      ],
    },
  ];
  return [...onFleet, ...saved];
}
