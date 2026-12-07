import { describe, expect, it } from 'vitest';
import { loadScenario } from '@/services/sim/scenarios';
import { simulatedDraft, simulatedLibrary } from '@/services/sim/plan';
import { estimateRoute } from '@/services/estimate';
import type { MissionDraft } from '@/services/types';
import { filterLibrary, libraryStats, modifiedLabel } from './library';
import {
  changedSeqs,
  duplicateItem,
  minClearance,
  moveItem,
  newWaypoint,
  planRows,
  removeItem,
  updateItem,
} from './model';

const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);

function survey(): MissionDraft {
  const s = loadScenario('rotorcraft', 'nominal');
  const m = s.mission;
  if (!m) throw new Error('rotorcraft scenario has no mission');
  return simulatedDraft(s.vehicle.id, m, NOW);
}

describe('plan model', () => {
  it('reports the local edits not yet uploaded', () => {
    expect(changedSeqs(survey())).toEqual([7, 9, 10]);
  });

  it('keeps items numbered 1…n through edits', () => {
    const d = survey();
    const n = d.items.length;
    const added = newWaypoint(d.items, 3, [-0.13, 51.51]);
    expect(added.seq).toBe(4);
    expect(added.items).toHaveLength(n + 1);
    expect(added.items.map((i) => i.seq)).toEqual(Array.from({ length: n + 1 }, (_, k) => k + 1));
    // The new waypoint inherits the altitude of the item before it.
    expect(added.items[3]?.alt).toBe(d.items[2]?.alt);
    const dup = duplicateItem(d.items, 2);
    expect(dup.items[2]).toMatchObject({ ...d.items[1], seq: 3 });
    expect(removeItem(d.items, 1)[0]?.seq).toBe(1);
    expect(updateItem(d.items, 5, { alt: 70, seq: 99 })[4]).toMatchObject({ seq: 5, alt: 70 });
  });

  it('moves items up and down, keeping the ends fixed', () => {
    const d = survey();
    const down = moveItem(d.items, 2, 1);
    expect(down.seq).toBe(3);
    expect(down.items[2]).toMatchObject({ ...d.items[1], seq: 3 });
    expect(down.items[1]).toMatchObject({ ...d.items[2], seq: 2 });
    expect(moveItem(d.items, 1, -1).items).toBe(d.items);
    expect(moveItem(d.items, d.items.length, 1).items).toBe(d.items);
  });

  it('flags the hill under item 9 as the minimum terrain clearance', () => {
    const c = minClearance(survey());
    expect(c?.seq).toBe(9);
    expect(c?.clearanceM).toBeCloseTo(8, 0);
    const row = planRows(survey()).find((r) => r.seq === 9);
    expect(row).toMatchObject({ warn: true, changed: true });
  });

  it('stops the route estimate at Return to launch', () => {
    const d = survey();
    const full = estimateRoute(d.items, d.home);
    const rtl = d.items.find((i) => i.kind === 'rtl');
    if (!rtl) throw new Error('survey has no RTL');
    const after = full.at.get(rtl.seq + 1);
    expect(after?.pos).toEqual(d.home);
    expect(full.durationS).toBeGreaterThan(0);
  });
});

describe('mission library', () => {
  const lib = simulatedLibrary([], NOW);

  it('filters by kind and text and sorts by name', () => {
    const f = { query: '', kind: 'template', category: 'any', sort: 'name' } as const;
    expect(filterLibrary(lib, f).map((e) => e.name)).toEqual([
      'Search pattern (expanding square)',
      'Tower inspection',
    ]);
    expect(filterLibrary(lib, { ...f, kind: 'all', query: 'hull' })).toHaveLength(1);
  });

  it('counts missions, templates and modified copies', () => {
    expect(libraryStats(lib)).toMatchObject({ missions: 2, templates: 2, modified: 0 });
  });

  it('labels modification times relative to now', () => {
    expect(modifiedLabel(NOW - 30 * 60_000, NOW)).toMatch(/^Today \d\d:\d\d$/);
    expect(modifiedLabel(NOW - 86_400_000, NOW)).toBe('Yesterday');
    expect(modifiedLabel(Date.UTC(2026, 11, 4, 12), NOW)).toBe('4 Dec');
  });
});
