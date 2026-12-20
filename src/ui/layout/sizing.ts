import type { ResizeAxis, Size } from './ResizablePanel';

/** PFD (D-82): uniform scale of 620 × 276, 80–160 %, snapping at 100/125/150 %. */
export const PFD_SIZE = { w: 620, h: 276 } as const;
export const PFD_SCALE = { min: 0.8, max: 1.6, snaps: [1, 1.25, 1.5], snapWithin: 0.03 } as const;

export const pfdSizeFor = (scale: number): Size => ({
  w: Math.round(PFD_SIZE.w * scale),
  h: Math.round(PFD_SIZE.h * scale),
});

/** Converts a proposed box into a clamped, snapped PFD scale. `avail` = free map area. */
export function pfdScaleFrom(proposed: Size, axis: ResizeAxis, avail?: Size): number {
  const sx = proposed.w / PFD_SIZE.w;
  const sy = proposed.h / PFD_SIZE.h;
  let s = axis === 'x' ? sx : axis === 'y' ? sy : Math.max(sx, sy);
  const snap = PFD_SCALE.snaps.find((v) => Math.abs(v - s) <= PFD_SCALE.snapWithin);
  if (snap !== undefined) s = snap;
  let max: number = PFD_SCALE.max;
  if (avail) max = Math.min(max, avail.w / PFD_SIZE.w, avail.h / PFD_SIZE.h);
  s = Math.min(Math.max(s, PFD_SCALE.min), Math.max(PFD_SCALE.min, max));
  return Math.round(s * 100) / 100;
}

export const pfdReadout = (s: Size) =>
  `${Math.round((s.w / PFD_SIZE.w) * 100)} % · ${s.w} × ${s.h}`;

/** Flight data (D-82): 140–360 px wide, up to 60 % of the map height. */
export const FLIGHT_DATA = {
  defaultW: 172,
  minW: 140,
  maxW: 360,
  minH: 96,
  maxHFraction: 0.6,
} as const;

export function flightDataConstrain(proposed: Size, mapHeight: number, availW?: number): Size {
  const maxW = Math.min(FLIGHT_DATA.maxW, availW ?? Infinity);
  const maxH = Math.max(FLIGHT_DATA.minH, Math.floor(mapHeight * FLIGHT_DATA.maxHFraction));
  return {
    w: Math.round(
      Math.min(Math.max(proposed.w, FLIGHT_DATA.minW), Math.max(FLIGHT_DATA.minW, maxW)),
    ),
    h: Math.round(Math.min(Math.max(proposed.h, FLIGHT_DATA.minH), maxH)),
  };
}

export const flightDataReadout = (s: Size) => `${s.w} × ${s.h}`;
