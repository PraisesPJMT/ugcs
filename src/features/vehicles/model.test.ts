import { describe, expect, it } from 'vitest';
import { loadScenario } from '@/services/sim/scenarios';
import { simulatedDevices, simulatedLinks, simulatedRecords } from '@/services/sim/registry';
import { reconnected, testResult, upsertLink } from '@/services/registry';
import type { Mission, Telemetry } from '@/services/types';
import {
  deviceStats,
  devicesFor,
  fleetStats,
  lastSeenLabel,
  linkConfigError,
  linkConfigOf,
  linkTraffic,
  rosterRows,
  suggestCategory,
  withKind,
  type RosterInputs,
} from './model';

const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);

function inputs(): RosterInputs {
  const fleet = (['rotorcraft', 'ugv', 'rov', 'fixed-wing'] as const).map((n) =>
    loadScenario(n, 'nominal'),
  );
  const telemetry: Record<string, Telemetry> = {};
  const missions: Record<string, Mission> = {};
  for (const s of fleet) {
    telemetry[s.vehicle.id] = s.telemetry;
    if (s.mission) missions[s.vehicle.id] = s.mission;
  }
  return {
    records: simulatedRecords(NOW),
    vehicles: fleet.map((s) => s.vehicle),
    telemetry,
    missions,
    alerts: fleet[0]?.alerts ?? [],
    links: simulatedLinks(),
    now: NOW,
  };
}

describe('fleet roster', () => {
  it('lists live vehicles from telemetry and offline ones from their profile', () => {
    const rows = rosterRows(inputs());
    expect(rows.map((r) => r.name)).toEqual([
      'Survey-01',
      'Rover-03',
      'Reef-ROV',
      'Ranger-FW',
      'Heron-VT',
    ]);
    const survey = rows[0];
    expect(survey?.sub).toBe('ArduCopter 4.5.7 · SYS 1');
    expect(survey?.state).toEqual({ level: 'nominal', text: 'AUTO · armed' });
    expect(survey?.link).toBe('UDP 14550 · 42 ms');
    expect(survey?.mission).toMatch(/^7 \/ 14 · Survey north field$/);
    expect(rows.find((r) => r.name === 'Reef-ROV')?.sub).toBe('ArduSub 4.5.3 · tether');
    expect(rows.find((r) => r.name === 'Reef-ROV')?.mission).toBe('Manual dive');
    const heron = rows.find((r) => r.name === 'Heron-VT');
    expect(heron).toMatchObject({
      connected: false,
      sub: 'Profile only · last seen 3 d ago',
      link: 'Not connected',
      mission: 'Pipeline survey',
      power: null,
    });
  });

  it('counts live, armed and the lowest power', () => {
    const x = inputs();
    const st = fleetStats(rosterRows(x), x);
    expect(st).toMatchObject({ vehicles: 5, live: 4, offline: 1 });
    expect(st.lowest?.power?.pct).toBeLessThanOrEqual(72);
  });

  it('labels last-seen ages', () => {
    expect(lastSeenLabel(NOW - 5 * 60_000, NOW)).toBe('5 min ago');
    expect(lastSeenLabel(NOW - 2 * 3_600_000, NOW)).toBe('2 h ago');
  });
});

describe('links', () => {
  it('describes traffic per transport', () => {
    const [udp, serial, tcp] = simulatedLinks();
    expect(udp && linkTraffic(udp)).toBe('42 ms · 312 msg/s · 2 vehicles');
    expect(serial && linkTraffic(serial)).toBe('—');
    expect(tcp && linkTraffic(tcp)).toBe('118 msg/s · 1 vehicle');
  });

  it('proposes the next free UDP port and round-trips an existing link', () => {
    const links = simulatedLinks();
    const fresh = linkConfigOf(null, links);
    expect(fresh).toMatchObject({ kind: 'udp', port: 14552, name: 'UDP 14552' });
    const tcp = linkConfigOf(links[2] ?? null, links);
    expect(tcp).toMatchObject({ kind: 'tcp', address: '127.0.0.1', port: 5760 });
    expect(withKind(fresh, 'serial')).toMatchObject({ port: null, baud: 57600 });
    expect(linkConfigError({ ...fresh, port: 0 })).toBe('Port must be 1 – 65535');
  });

  it('saves a new link with a unique id and rejects a taken port in the test', () => {
    const links = simulatedLinks();
    const fresh = linkConfigOf(null, links);
    const next = upsertLink(links, fresh);
    expect(next).toHaveLength(links.length + 1);
    expect(next.at(-1)).toMatchObject({ id: 'udp-14552', address: 'udp://0.0.0.0:14552' });
    expect(testResult({ ...fresh, port: 14550 }, links).ok).toBe(false);
    expect(testResult(fresh, links).ok).toBe(true);
  });
});

describe('devices and identify', () => {
  it('shows devices on the vehicle plus direct devices', () => {
    const all = simulatedDevices();
    expect(devicesFor(all, 'survey-01')).toHaveLength(7);
    expect(devicesFor(all, 'rover-03').map((d) => d.id)).toEqual(['ground-cam']);
    expect(deviceStats(all)).toMatchObject({
      total: 7,
      available: 4,
      degraded: 1,
      degradedMeta: 'Thermal · 9 fps',
      plugins: 1,
    });
  });

  it('a reconnected device runs at its expected rate', () => {
    const thermal = simulatedDevices().find((d) => d.id === 'thermal');
    if (!thermal) throw new Error('no thermal device');
    const d = reconnected(thermal);
    expect(d.state).toBe('available');
    expect(d.metrics.find((m) => m.id === 'fps')).toMatchObject({ value: '30', level: 'nominal' });
  });

  it('suggests a category from MAV_TYPE', () => {
    expect(suggestCategory(10)).toEqual({ category: 'ugv-wheeled', name: 'Ground rover' });
    expect(suggestCategory(12).category).toBe('rov');
    expect(suggestCategory(21).category).toBe('vtol');
    expect(suggestCategory(99).category).toBe('generic');
  });
});
