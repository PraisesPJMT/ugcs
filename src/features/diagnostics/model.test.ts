import { describe, expect, it } from 'vitest';
import {
  SAMPLES,
  atClock,
  commandEvents,
  simulatedLog,
  simulatedSnapshot,
} from '@/services/sim/diagnostics';
import { filterLog, hhmm, hms, logCsv } from './model';

const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);

describe('diagnostics data', () => {
  it('holds ten minutes of samples with the spike five minutes ago', () => {
    const s = simulatedSnapshot('survey-01', NOW, undefined);
    expect(s.series.latency).toHaveLength(SAMPLES);
    expect(s.spike && hhmm(s.spike.time)).toBe('08:36');
    expect(s.subsystems.find((x) => x.id === 'thermal')?.state).toBe('degraded');
  });

  it('reads the shared history at clock times on the day of now', () => {
    const log = simulatedLog('survey-01', NOW);
    expect(log).toHaveLength(10);
    expect(hms(log[1]?.time ?? 0, true)).toBe('08:40:58.212');
    expect(atClock(NOW, '08:41:06')).toBe(NOW);
  });

  it('records a command and its acknowledgement', () => {
    const [ack, cmd] = commandEvents(
      'v',
      'V-1',
      'rtl',
      { command: 'rtl', state: 'accepted', text: 'Return accepted' },
      NOW,
      120,
    );
    expect(cmd).toMatchObject({
      level: 'command',
      command: 'NAV_RETURN_TO_LAUNCH',
      result: 'Accepted · 120 ms',
    });
    expect(ack).toMatchObject({
      level: 'ack',
      text: 'COMMAND_ACK NAV_RETURN_TO_LAUNCH · accepted · 120 ms',
    });
  });
});

describe('event log', () => {
  const log = simulatedLog('survey-01', NOW);

  it('filters commands, alerts and text, newest first', () => {
    expect(filterLog(log, { query: '', kind: 'commands' }).map((e) => e.id)).toEqual([
      'goto-ack',
      'goto',
      'arm',
    ]);
    expect(filterLog(log, { query: '', kind: 'alerts' }).map((e) => e.level)).toEqual([
      'caution',
      'caution',
      'advisory',
    ]);
    expect(filterLog(log, { query: 'udp', kind: 'all' })).toHaveLength(2);
  });

  it('exports CSV with quoting', () => {
    const csv = logCsv(log.slice(0, 2));
    expect(csv.split('\n')[0]).toBe('time,level,source,event,command,result');
    expect(csv).toContain(
      '08:40:58.212,Command,You · Operate,Guided go-to sent · 51.5072 N 0.1275 W · 60 m,DO_REPOSITION,Accepted · 120 ms',
    );
  });
});
