/** Map formatting helpers. */
const NICE = [1, 2, 5];
/** Picks a round distance whose bar is ≤ 100 px. */
export function niceScale(metresPerPx: number, maxPx = 100): { metres: number; px: number } {
  const target = metresPerPx * maxPx;
  const pow = 10 ** Math.floor(Math.log10(target));
  let best = pow;
  for (const n of NICE) if (n * pow <= target * 1.01) best = n * pow;
  return { metres: best, px: Math.round(best / metresPerPx) };
}

export const fmtDistance = (m: number) =>
  m >= 1000 ? `${(m / 1000).toFixed(m % 1000 === 0 ? 0 : 2)} km` : `${Math.round(m)} m`;

export function fmtLatLon(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? 'N' : 'S'}  ${Math.abs(lon).toFixed(5)}° ${lon >= 0 ? 'E' : 'W'}`;
}
