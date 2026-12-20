/** Display formatting shared by Operate panels. Tabular figures come from the type styles. */

const MINUS = '−';

/** Signed number with a true minus sign: −62, +0.4. */
export function signed(n: number, decimals = 0, plus = false): string {
  const s = Math.abs(n).toFixed(decimals);
  if (n < 0 && Number(s) !== 0) return `${MINUS}${s}`;
  return plus ? `+${s}` : s;
}

/** Seconds → m:ss (or h:mm:ss past an hour). */
export function clock(totalS: number): string {
  const s = Math.max(0, Math.round(totalS));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Metres → "112 m" / "1.21 km". */
export function dist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

export const pad2 = (n: number) => String(n).padStart(2, '0');

/** UTC hh:mm:ss. */
export function utc(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}
