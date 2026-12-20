import { describe, expect, it } from 'vitest';
import { applyCameraCommand, simulatedCamera } from '@/services/sim/camera';
import type { Telemetry } from '@/services/types';
import { captureRows, hms, payloadVitals, recordingElapsed, windowInfo } from './model';

const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);
const tAt = (time: number) => ({ time }) as Telemetry;

describe('payload model', () => {
  it('derives recording time from the vehicle clock', () => {
    const c = simulatedCamera('v', NOW);
    expect(recordingElapsed(c, tAt(NOW))).toBe(768);
    expect(hms(768)).toBe('00:12:48');
  });

  it('shows vitals only for what the camera reports', () => {
    const c = simulatedCamera('v', NOW);
    expect(payloadVitals(c, tAt(NOW)).map((v) => v.id)).toEqual([
      'recording',
      'link',
      'storage',
      'roi',
    ]);
    const stopped = applyCameraCommand({ ...c, roiRangeM: null }, { kind: 'record-stop' }, NOW);
    expect(payloadVitals(stopped, tAt(NOW)).map((v) => v.id)).toEqual(['link', 'storage']);
    expect(payloadVitals(c, tAt(NOW))[2]?.label).toBe('Storage · vehicle SD');
  });

  it('lists captures in time order with the live recording and next auto still', () => {
    const rows = captureRows(simulatedCamera('v', NOW), tAt(NOW));
    expect(rows.map((r) => r.title)).toEqual([
      'Clip 01 · 4K30',
      'Still 0141',
      'Still 0142',
      'Recording clip 02',
      'Next auto still',
    ]);
    expect(rows[3]).toMatchObject({ state: 'active', tone: 'record' });
  });

  it('logs a stopped clip and a manual still', () => {
    let c = simulatedCamera('v', NOW);
    c = applyCameraCommand(c, { kind: 'record-stop' }, NOW);
    c = applyCameraCommand(c, { kind: 'capture-still' }, NOW);
    expect(c.recording).toBeNull();
    expect(c.stills).toBe(143);
    expect(c.log.slice(-2).map((e) => e.title)).toEqual(['Clip 02 · 4K30', 'Still 0143']);
  });

  it('clamps zoom and gimbal commands to travel', () => {
    let c = simulatedCamera('v', NOW);
    c = applyCameraCommand(c, { kind: 'zoom', value: 99 }, NOW);
    c = applyCameraCommand(c, { kind: 'gimbal', tilt: -120, pan: 0, roll: 20 }, NOW);
    expect(c.zoom.cmd).toBe(30);
    expect(c.gimbal.cmdTilt).toBe(-90);
    expect(c.gimbal.cmdRoll).toBe(10);
  });

  it('describes the last-used video window', () => {
    expect(windowInfo(undefined)).toBe('1440 × 900');
    expect(windowInfo({ 'Display 2': { w: 1440, h: 900 } })).toBe('Display 2 · 1440 × 900');
  });
});
