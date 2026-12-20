import { describe, expect, it } from 'vitest';
import { loadScenario } from './sim/scenarios';
import { fromWaypoints, toWaypoints } from './missionFiles';

describe('.waypoints files', () => {
  it('round-trips the survey mission', () => {
    const m = loadScenario('rotorcraft', 'nominal').mission;
    if (!m) throw new Error('no mission');
    const text = toWaypoints(m.items, m.home, 46);
    expect(text.split('\n')[0]).toBe('QGC WPL 110');
    const back = fromWaypoints(text);
    expect(back.home?.[0]).toBeCloseTo(m.home[0], 6);
    expect(back.items.map((i) => i.kind)).toEqual(m.items.map((i) => i.kind));
    const wp = back.items.find((i) => i.kind === 'waypoint');
    const orig = m.items.find((i) => i.kind === 'waypoint');
    expect(wp?.lat).toBeCloseTo(orig?.lat ?? 0, 6);
    expect(wp?.alt).toBe(orig?.alt);
  });

  it('reports unknown commands and rejects other files', () => {
    const text =
      'QGC WPL 110\n0\t1\t0\t16\t0\t0\t0\t0\t51.5\t-0.1\t46\t1\n1\t0\t3\t9999\t0\t0\t0\t0\t0\t0\t0\t1\n';
    expect(fromWaypoints(text).skipped).toEqual([3]);
    expect(() => fromWaypoints('hello')).toThrow(/QGC WPL 110/);
  });
});
