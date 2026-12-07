/** Shared geometry for the Operate v2 cluster instruments (Figma 62:438, 71:441). */

export const RING = 232;
export const C = RING / 2;

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Point at `r` from the ring centre, `deg` clockwise from 12 o'clock. */
export function polar(deg: number, r: number, cx = C, cy = C): [number, number] {
  return [cx + r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];
}

const f = (n: number) => Math.round(n * 100) / 100;

/** Normalises any angle to 0…359.99. */
export const norm360 = (deg: number) => ((deg % 360) + 360) % 360;

/** Formats a heading as the 3-digit readout "087°". */
export const fmtHeading = (deg: number) =>
  `${String(Math.round(norm360(deg)) % 360).padStart(3, '0')}°`;

/**
 * Compass card ticks every 5°, outer radius 115: long (11) every 30°,
 * medium (7) every 10°, short (4) otherwise. `rotation` = −heading for heading-up.
 */
export function headingTicks(rotation: number): string {
  let d = '';
  for (let a = 0; a < 360; a += 5) {
    const len = a % 30 === 0 ? 11 : a % 10 === 0 ? 7 : 4;
    const [x1, y1] = polar(a + rotation, 115);
    const [x2, y2] = polar(a + rotation, 115 - len);
    d += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
  }
  return d;
}

export const CARDINALS: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
/** Labelled headings: cardinals plus every 30° in tens of degrees. */
export const HEADING_LABELS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => ({
  a,
  text: CARDINALS[a] ?? String(a / 10),
  cardinal: a in CARDINALS,
}));

/** Commanded-heading bug: a V whose tip sits at r=104, arms at the bezel edge. */
export function headingBug(deg: number): string {
  const [tx, ty] = polar(deg, 103.6);
  const [lx, ly] = polar(deg - 3, 116);
  const [rx, ry] = polar(deg + 3, 116);
  return `M${f(lx)} ${f(ly)}L${f(tx)} ${f(ty)}L${f(rx)} ${f(ry)}`;
}

/** Roll scale (ball coords, centre 84): long ticks at ±30/±60, short at ±10/±20/±45. */
export function rollScale(): string {
  let d = '';
  for (const a of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) {
    const len = Math.abs(a) % 30 === 0 ? 11 : 7;
    const [x1, y1] = polar(a, 83, 84, 84);
    const [x2, y2] = polar(a, 83 - len, 84, 84);
    d += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
  }
  return d;
}

/** 2.6 px per degree of pitch on the 168 px ball. */
export const PITCH_PX = 2.6;
