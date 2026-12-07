import { describe, expect, it } from 'vitest';
import { loadScenario } from '@/services/sim/scenarios';
import { flightData, spineRows, verticalRibbon, vitals } from './model';

describe('Operate model by profile', () => {
  it('UGV leads with packs and fuel, no wind tile, acknowledged alert keeps caution', () => {
    const s = loadScenario('ugv', 'nominal');
    const tiles = vitals(s.vehicle, s.telemetry, s.alerts);
    expect(tiles.map((t) => t.id)).toEqual(['battery', 'fuel', 'link', 'gnss']);
    expect(tiles[0]?.label).toBe('Batteries · 2 packs');
    expect(tiles[0]?.level).toBe('caution');
    expect(verticalRibbon(s.vehicle, s.telemetry)?.label).toBe('THROTTLE');
  });

  it('ROV has no link/GNSS tiles and dive flight data', () => {
    const s = loadScenario('rov', 'nominal');
    expect(vitals(s.vehicle, s.telemetry, s.alerts).map((t) => t.id)).toEqual([
      'battery',
      'tether',
      'leak',
      'lights',
      'dvl',
    ]);
    expect(flightData(s.vehicle, s.telemetry, undefined).map((f) => f.label)).toEqual([
      'DIVE TIME',
      'TO DIVE START',
      'WATER TEMP',
      'PILOT GAIN',
      'BATTERY TIME',
    ]);
  });

  it('fixed-wing spine pins the landing sequence and summarises the rest', () => {
    const s = loadScenario('fixed-wing', 'nominal');
    if (!s.mission) throw new Error('mission expected');
    const { rows, more } = spineRows(s.vehicle, s.mission, s.telemetry);
    expect(rows.map((r) => r.number)).toEqual(['07', '08', '09', '10', '11', '21', '22']);
    expect(rows.find((r) => r.state === 'active')?.facts?.map((f) => f.label)).toEqual([
      'ALT',
      'ASPD',
      'RADIUS',
    ]);
    expect(more).toBe('+9 more');
  });

  it('VTOL shows the flight phase tile first', () => {
    const s = loadScenario('vtol', 'nominal');
    const tiles = vitals(s.vehicle, s.telemetry, s.alerts);
    expect(tiles[0]).toMatchObject({ id: 'vtol-phase', value: 'FW' });
    expect(tiles.find((t) => t.id === 'lift-battery')?.level).toBe('caution');
  });
});
