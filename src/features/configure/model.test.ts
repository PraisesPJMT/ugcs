import { describe, expect, it } from 'vitest';
import {
  calibratedSetup,
  simulatedDraft,
  simulatedParams,
  simulatedSetup,
} from '@/services/sim/config';
import {
  configSection,
  currentStep,
  failsafeRows,
  filterParams,
  gcsFailsafeOff,
  paramGroups,
  pendingChanges,
  rangeLabel,
  setupProgress,
  setupSteps,
  valueOf,
  withBit,
} from './model';

const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);
const params = simulatedParams();
const draft = simulatedDraft();
const setup = simulatedSetup('survey-01', NOW);

describe('setup steps', () => {
  it('counts 7 of 9 complete with compass and failsafes to do', () => {
    const steps = setupSteps(params, draft, setup);
    expect(setupProgress(steps)).toEqual({ complete: 7, total: 9, toDo: 2 });
    expect(steps[0]?.detail).toBe('Quad X · 4 motors');
    expect(steps[2]).toMatchObject({ title: 'Compass', state: 'attention' });
    expect(currentStep(steps)).toMatchObject({
      number: '06',
      detail: '3 of 4 set · GCS failsafe off',
      facts: [
        { label: 'BATT', value: 'RTL' },
        { label: 'RC', value: 'RTL' },
        { label: 'GCS', value: 'off' },
      ],
    });
  });

  it('a calibrated compass and the GCS failsafe complete the setup', () => {
    const steps = setupSteps(params, { ...draft, FS_GCS_ENABLE: 1 }, calibratedSetup(setup));
    expect(setupProgress(steps).toDo).toBe(0);
    expect(currentStep(steps)).toBeUndefined();
  });
});

describe('failsafes', () => {
  it('summarises failsafes with pending values flagged', () => {
    const rows = failsafeRows(params, draft, 4);
    expect(rows.map((r) => `${r.key}: ${r.value}`)).toEqual([
      'Battery low: 21.0 V → RTL',
      'Battery critical: 20.0 V → Land',
      'RC loss: 1.5 s → RTL',
      'GCS loss: off',
      'Geofence: on · 4 vertices · RTL or Land',
    ]);
    expect(rows.find((r) => r.key === 'Battery critical')?.pending).toBe(true);
    expect(rows.find((r) => r.key === 'Battery low')?.pending).toBe(false);
    expect(gcsFailsafeOff(params, draft)).toBe(true);
  });

  it('reads draft values over vehicle values and edits bits', () => {
    expect(valueOf(params, draft, 'BATT_CAPACITY')).toBe(5200);
    expect(valueOf(params, {}, 'BATT_CAPACITY')).toBe(3300);
    expect(withBit(17, 16, false)).toBe(1);
    expect(withBit(1, 16, true)).toBe(17);
  });
});

describe('parameters', () => {
  it('groups with counts in a fixed order', () => {
    const g = paramGroups(params);
    expect(g[0]).toEqual({ value: 'BATT_', label: 'Battery · BATT_', count: 16 });
    expect(g.map((x) => x.value)).toContain('FS_');
  });

  it('filters by group, modified and text', () => {
    const f = { group: 'BATT_', query: '', view: 'all', sort: 'asc' } as const;
    expect(filterParams(params, draft, f)).toHaveLength(16);
    expect(filterParams(params, draft, { ...f, view: 'modified' }).map((p) => p.name)).toEqual([
      'BATT_CAPACITY',
      'BATT_CRT_VOLT',
      'BATT_FS_CRT_ACT',
    ]);
    expect(
      filterParams(params, draft, { ...f, group: 'all', query: 'gcs' }).map((p) => p.name),
    ).toEqual(['FS_GCS_ENABLE', 'FS_GCS_TIMEOUT']);
  });

  it('describes pending changes as in Figma', () => {
    expect(pendingChanges(params, draft).map((c) => `${c.name}: ${c.from} → ${c.to}`)).toEqual([
      'BATT_CAPACITY: 3300 → 5200 mAh',
      'BATT_CRT_VOLT: 0 (off) → 20.0 V',
      'BATT_FS_CRT_ACT: 0 None → 1 Land',
    ]);
  });

  it('labels ranges', () => {
    const p = (n: string) => params.find((x) => x.name === n);
    const act = p('BATT_FS_LOW_ACT');
    const cap = p('BATT_CAPACITY');
    expect(act && rangeLabel(act)).toBe('enum 0 – 5');
    expect(cap && rangeLabel(cap)).toBe('0 – 100000 mAh');
  });

  it('routes only to built sections', () => {
    expect(configSection('safety')).toBe('safety');
    expect(configSection('power')).toBe('overview');
    expect(configSection(undefined)).toBe('overview');
  });
});
