/**
 * Design-pixel ↔ lon/lat for the simulated operating area. The Figma Operate map
 * frame (1552 × 928) is drawn at 2 m/px (scale bar: 200 m = 100 px); the vehicle
 * at design (1240, 542) sits at 51.50721° N, 0.12758° W (coordinate readout).
 */
export const ANCHOR = { x: 1236, y: 542, lat: 51.50721, lon: -0.12758 } as const;
export const METRES_PER_PX = 2;

const R = 6378137;
const TILE = 512; // MapLibre zoom levels are defined on 512 px tiles.

/** Zoom at which 1 design px = 1 screen px. */
export const REF_ZOOM = Math.log2(
  (2 * Math.PI * R * Math.cos((ANCHOR.lat * Math.PI) / 180)) / (TILE * METRES_PER_PX),
);

const worldSize = TILE * 2 ** REF_ZOOM;
const mercX = (lon: number) => ((lon + 180) / 360) * worldSize;
const mercY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * worldSize;
};
const ax = mercX(ANCHOR.lon);
const ay = mercY(ANCHOR.lat);

/** Design px (Operate map frame) → [lon, lat]. */
export function pxToLngLat(x: number, y: number): [number, number] {
  const wx = ax + (x - ANCHOR.x);
  const wy = ay + (y - ANCHOR.y);
  const lon = (wx / worldSize) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / worldSize;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [lon, lat];
}

/** [lon, lat] → design px. */
export function lngLatToPx(lon: number, lat: number): [number, number] {
  return [mercX(lon) - ax + ANCHOR.x, mercY(lat) - ay + ANCHOR.y];
}

/** A real position, or undefined for the 0,0 an autopilot reports before a fix. */
export const knownPosition = (
  p: readonly [number, number] | undefined,
): [number, number] | undefined => (p && (p[0] !== 0 || p[1] !== 0) ? [p[0], p[1]] : undefined);

/** Metres between two lon/lat points (equirectangular; fine at mission scale). */
export function distanceM(a: readonly [number, number], b: readonly [number, number]): number {
  const k = Math.PI / 180;
  const x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k);
  const y = (b[1] - a[1]) * k;
  return Math.sqrt(x * x + y * y) * R;
}
