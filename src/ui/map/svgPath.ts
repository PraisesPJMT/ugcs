/** Flattens an absolute SVG path (M/L/C/Z only, as Figma exports) to polylines. */
export type Pt = [number, number];

export function flattenPath(d: string, steps = 16): Pt[][] {
  const tokens = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  const rings: Pt[][] = [];
  let cur: Pt[] = [];
  let i = 0;
  const num = () => Number(tokens[i++]);
  let cmd = '';
  while (i < tokens.length) {
    const t = tokens[i];
    if (t !== undefined && /[MLCZ]/i.test(t)) {
      cmd = t.toUpperCase();
      i++;
      if (cmd === 'Z') {
        const first = cur[0];
        if (first) cur.push([first[0], first[1]]);
        continue;
      }
    }
    if (cmd === 'M') {
      if (cur.length) rings.push(cur);
      cur = [[num(), num()]];
      cmd = 'L';
    } else if (cmd === 'L') {
      cur.push([num(), num()]);
    } else if (cmd === 'C') {
      const p0 = cur[cur.length - 1] ?? [0, 0];
      const c1: Pt = [num(), num()];
      const c2: Pt = [num(), num()];
      const p3: Pt = [num(), num()];
      for (let s = 1; s <= steps; s++) {
        const u = s / steps;
        const a = (1 - u) ** 3;
        const b = 3 * (1 - u) ** 2 * u;
        const c = 3 * (1 - u) * u ** 2;
        const e = u ** 3;
        cur.push([
          a * p0[0] + b * c1[0] + c * c2[0] + e * p3[0],
          a * p0[1] + b * c1[1] + c * c2[1] + e * p3[1],
        ]);
      }
    } else {
      i++;
    }
  }
  if (cur.length) rings.push(cur);
  return rings;
}
