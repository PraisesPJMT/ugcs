import { describe, expect, it } from 'vitest';
import { loadScenario, sessionEvents } from '@/services/sim/scenarios';
import { alertCentreRows } from './rows';

describe('alert centre rows (GLB-06)', () => {
  const s = loadScenario('rotorcraft', 'nominal');
  const events = sessionEvents(s);

  it('lists alerts by severity, then the session log newest first', () => {
    const rows = alertCentreRows(s.alerts, events, 'active');
    expect(rows.map((r) => r.title)).toEqual([
      'Wind exceeds planned limit',
      'Pack 2 cell imbalance',
      'Mission uploaded',
      'Recording started',
      'GNSS RTK fixed',
      'Armed',
      'Link established',
    ]);
    expect(rows[0]?.detail).toBe('9.8 > 8.0 m/s · unacknowledged');
  });

  it('acknowledged shows only acknowledged alerts', () => {
    const acked = s.alerts.map((a, i) => ({ ...a, acknowledged: i === 1 }));
    expect(alertCentreRows(acked, events, 'acknowledged').map((r) => r.title)).toEqual([
      'Pack 2 cell imbalance',
    ]);
  });
});
