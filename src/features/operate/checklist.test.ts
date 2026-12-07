import { describe, expect, it } from 'vitest';
import { loadScenario } from '@/services/sim/scenarios';
import { activate, checklistRows, markDone, passedCount, readyToArm, skipCheck } from './checklist';

const base = () => {
  const s = loadScenario('rotorcraft', 'preflight');
  if (!s.checklist) throw new Error('no checklist');
  return { c: s.checklist, now: s.telemetry.time };
};

describe('pre-op checklist (OPS-14)', () => {
  it('matches the Figma state: 9 of 14 passed, payload active, wind failing', () => {
    const { c, now } = base();
    expect(passedCount(c)).toBe(9);
    expect(c.items).toHaveLength(14);
    const { rows, more } = checklistRows(c, now);
    expect(rows).toHaveLength(11);
    expect(more).toBe('+3 more · camera, logging, home');
    const active = rows.find((r) => r.state === 'active');
    expect(active?.facts).toEqual([
      { label: 'STEP', value: '2 of 3' },
      { label: 'BY', value: 'Operator' },
      { label: 'TIME', value: '0:14' },
    ]);
    expect(rows.find((r) => r.key === 'wind')).toMatchObject({
      tone: 'critical',
      detail: '9.8 m/s > 8.0 m/s · auto',
    });
    expect(readyToArm(c)).toBe(false);
  });

  it('steps through a multi-step check before passing it', () => {
    const { c, now } = base();
    const one = markDone(c, now);
    expect(one.items.find((i) => i.id === 'payload')?.steps?.current).toBe(3);
    const two = markDone(one, now);
    expect(two.items.find((i) => i.id === 'payload')?.state).toBe('passed');
    expect(two.activeId).toBe('airspace');
  });

  it('unlocks arming only when every check is passed or skipped with a reason', () => {
    const { c, now } = base();
    let x = c;
    for (let i = 0; i < 4; i++) x = markDone(x, now);
    expect(readyToArm(x)).toBe(false);
    x = skipCheck(activate(x, 'wind', now), '  ', now);
    expect(x.items.find((i) => i.id === 'wind')?.state).toBe('failed');
    x = skipCheck(x, 'Gusts within airframe limit', now);
    x = skipCheck(activate(x, 'rc', now), 'No RC on this flight', now);
    expect(readyToArm(x)).toBe(true);
  });
});
