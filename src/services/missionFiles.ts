import type { MissionItem, MissionItemKind } from './types';

/**
 * Mission files in the QGroundControl / Mission Planner text format
 * ("QGC WPL 110"): one line per item, tab separated —
 * index, current, frame, command, p1…p4, lat, lon, alt, autocontinue.
 * Line 0 is home (absolute frame); items use the relative-altitude frame (3).
 */

/** MAV_CMD numbers for the item kinds UGCS writes. */
const CMD: Partial<Record<MissionItemKind, number>> = {
  waypoint: 16,
  loiter: 19,
  rtl: 20,
  land: 21,
  takeoff: 22,
  'landing-approach': 31,
  'vtol-takeoff': 84,
  'vtol-land': 85,
  'change-speed': 178,
  roi: 201,
  'camera-trigger': 206,
  'transition-fw': 3000,
  'transition-mc': 3000,
};

const KIND = Object.fromEntries(
  Object.entries(CMD)
    .filter(([k]) => k !== 'transition-mc')
    .map(([k, v]) => [v, k]),
) as Record<number, MissionItemKind>;

const FRAME_GLOBAL = 0;
const FRAME_RELATIVE = 3;

/** "Distance 20 m" → 20 */
const triggerDistance = (param: string | undefined) =>
  Number(/(\d+(\.\d+)?)/.exec(param ?? '')?.[1] ?? 0);

function params(i: MissionItem): [number, number, number, number] {
  switch (i.kind) {
    case 'waypoint':
      return [i.holdS ?? 0, i.radiusM ?? 0, 0, 0];
    case 'loiter':
      return [i.holdS ?? 0, 0, i.radiusM ?? 0, 0];
    case 'change-speed':
      return [1, i.speed ?? 0, -1, 0];
    case 'camera-trigger':
      return [triggerDistance(i.param), 0, 1, 0];
    case 'transition-fw':
      return [4, 0, 0, 0];
    case 'transition-mc':
      return [3, 0, 0, 0];
    default:
      return [0, 0, 0, 0];
  }
}

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(8).replace(/0+$/, ''));

/** Writes a mission as a .waypoints file. */
export function toWaypoints(items: MissionItem[], home: [number, number], homeAltAmsl = 0): string {
  const lines = ['QGC WPL 110'];
  lines.push(
    [0, 1, FRAME_GLOBAL, 16, 0, 0, 0, 0, num(home[1]), num(home[0]), num(homeAltAmsl), 1].join(
      '\t',
    ),
  );
  items.forEach((i, k) => {
    const cmd = CMD[i.kind];
    if (cmd === undefined) return;
    lines.push(
      [
        k + 1,
        0,
        FRAME_RELATIVE,
        cmd,
        ...params(i).map(num),
        num(i.lat ?? 0),
        num(i.lon ?? 0),
        num(i.alt ?? 0),
        1,
      ].join('\t'),
    );
  });
  return `${lines.join('\n')}\n`;
}

export interface ParsedMission {
  home: [number, number] | null;
  items: MissionItem[];
  /** Commands UGCS cannot show, by line. */
  skipped: number[];
}

/** Reads a .waypoints file. Throws with a readable message when it is not one. */
export function fromWaypoints(text: string): ParsedMission {
  const rows = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!/^QGC WPL 1\d0$/.test(rows[0] ?? ''))
    throw new Error('Not a .waypoints file (missing "QGC WPL 110" header)');
  let home: [number, number] | null = null;
  const items: MissionItem[] = [];
  const skipped: number[] = [];
  rows.slice(1).forEach((row, n) => {
    const f = row.split(/\s+/).map(Number);
    if (f.length < 12 || f.some((x) => Number.isNaN(x)))
      throw new Error(`Line ${n + 2} is not a mission item`);
    const [index, , , cmd, p1 = 0, p2 = 0, p3 = 0, , lat = 0, lon = 0, alt = 0] = f;
    if (index === 0) {
      home = [lon, lat];
      return;
    }
    const kind = cmd === 3000 ? (p1 === 3 ? 'transition-mc' : 'transition-fw') : KIND[cmd ?? -1];
    if (!kind) {
      skipped.push(n + 2);
      return;
    }
    const item: MissionItem = { seq: items.length + 1, kind };
    if (lat || lon) Object.assign(item, { lat, lon });
    if (
      [
        'waypoint',
        'loiter',
        'takeoff',
        'land',
        'roi',
        'vtol-takeoff',
        'vtol-land',
        'landing-approach',
      ].includes(kind)
    )
      item.alt = alt;
    if (kind === 'waypoint') Object.assign(item, { holdS: p1, ...(p2 ? { radiusM: p2 } : {}) });
    if (kind === 'loiter') Object.assign(item, { holdS: p1, radiusM: p3 });
    if (kind === 'change-speed') item.speed = p2;
    if (kind === 'camera-trigger') item.param = `Distance ${p1} m`;
    items.push(item);
  });
  return { home, items, skipped };
}
