import type {
  CommandKind,
  CommandResult,
  DiagnosticsSnapshot,
  LogEvent,
  Telemetry,
} from '@/services/types';
import history from '../../../src-tauri/sim/event-log.json';

/**
 * Diagnostics of the simulator (DIA-01/06): health vitals, the last ten
 * minutes of link and vibration samples, subsystem health and the session
 * event log. Mirrored in `src-tauri/src/diagnostics/`.
 */

/** Samples in the 10 min window, one per 5 s. */
export const SAMPLES = 120;
const STEP_MS = 5000;
/** The latency spike sits 5 min before "now" (08:36 in Figma 107:2949). */
const SPIKE_AT = 60;

export function simulatedSnapshot(
  vehicleId: string,
  now: number,
  t: Telemetry | undefined,
  phase = 0,
): DiagnosticsSnapshot {
  const k = Array.from({ length: SAMPLES }, (_, i) => i + phase);
  const rssi = t?.link.rssiDbm ?? -62;
  const latency = t?.link.latencyMs ?? 42;
  return {
    vehicleId,
    time: now,
    loop: { hz: 400, targetHz: 400 },
    cpuPct: 34,
    ekf: { ok: true, innovation: 0.21 },
    vibration: { x: 12, y: 14, z: 31, limit: 30 },
    link: { qualityPct: 99.6, lossPct: t?.link.lossPct ?? 0.4, rssiDbm: rssi, latencyMs: latency },
    log: { sizeMb: 12.4, writing: true },
    series: {
      rssi: k.map((i) => rssi + 3 * Math.sin(i / 6) + 1.5 * Math.sin(i / 2.3)),
      latency: k.map((i, n) =>
        n === SPIKE_AT || n === SPIKE_AT + 1
          ? 410
          : latency + 6 * Math.sin(i / 9) + 3 * Math.sin(i / 3.1),
      ),
      vibX: k.map((i) => 12 + 2 * Math.sin(i / 2.4)),
      vibY: k.map((i) => 14 + 2.5 * Math.sin(i / 2.4 + 1.3)),
      vibZ: k.map((i) => 30 + 4 * Math.sin(i / 3.2)),
    },
    spike: { time: now - (SAMPLES - SPIKE_AT) * STEP_MS, ms: 410 },
    subsystems: [
      {
        id: 'heartbeat',
        name: 'Autopilot heartbeat',
        state: 'available',
        rate: '1 Hz',
        lastS: 0.3,
        detail: `ArduCopter 4.5.7 · ${t?.armed ? 'armed' : 'disarmed'}`,
      },
      {
        id: 'telemetry',
        name: 'Telemetry stream',
        state: 'available',
        rate: '312 msg/s',
        lastS: 0,
        detail: 'MAVLink 2 · signing off',
      },
      {
        id: 'eo',
        name: 'Video · EO Main',
        state: 'available',
        rate: '30 fps',
        lastS: 0,
        detail: '84 ms glass-to-glass',
      },
      {
        id: 'thermal',
        name: 'Video · Thermal',
        state: 'degraded',
        rate: '9 fps',
        lastS: 0.1,
        detail: 'decoder backlog 4 frames',
      },
      {
        id: 'gas',
        name: 'Gas sensor',
        state: 'stale',
        rate: null,
        lastS: 41,
        detail: 'no NAMED_VALUE since 08:40',
      },
      {
        id: 'tiles',
        name: 'Map tiles',
        state: 'available',
        rate: 'cache',
        lastS: null,
        detail: 'offline pack · 212 MB',
      },
    ],
  };
}

/** Session history shared with the desktop build; times are UTC clock times of the day. */
type HistoryEntry = Omit<LogEvent, 'vehicleId' | 'time'> & { at: string };

/** Clock time "08:40:58.212" on the day of `now`, as epoch ms. */
export function atClock(now: number, clock: string): number {
  const [h = 0, m = 0, s = 0] = clock.split(':').map(Number);
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m, 0) + s * 1000;
}

/** Session history of the simulated rotorcraft, newest first. */
export function simulatedLog(vehicleId: string, now: number): LogEvent[] {
  return (history as HistoryEntry[]).map(({ at, ...e }) => ({
    ...e,
    vehicleId,
    time: Math.round(atClock(now, at)),
  }));
}

const MAVLINK: Partial<Record<CommandKind, string>> = {
  arm: 'COMPONENT_ARM_DISARM',
  disarm: 'COMPONENT_ARM_DISARM',
  takeoff: 'NAV_TAKEOFF',
  land: 'NAV_LAND',
  rtl: 'NAV_RETURN_TO_LAUNCH',
  hold: 'DO_SET_MODE',
  goto: 'DO_REPOSITION',
  pause: 'DO_PAUSE_CONTINUE',
  resume: 'DO_PAUSE_CONTINUE',
  'set-mode': 'DO_SET_MODE',
  'emergency-stop': 'DO_FLIGHTTERMINATION',
};

/** Log entries for a command sent this session: the command and its acknowledgement. */
export function commandEvents(
  vehicleId: string,
  vehicleName: string,
  command: CommandKind,
  result: CommandResult,
  sentAt: number,
  ackMs: number,
): LogEvent[] {
  const mav = MAVLINK[command] ?? command.toUpperCase();
  const ok = result.state === 'accepted';
  const id = `${command}-${sentAt}`;
  return [
    {
      id: `${id}-ack`,
      vehicleId,
      time: sentAt + ackMs,
      level: ok ? 'ack' : 'warning',
      source: vehicleName,
      text: `COMMAND_ACK ${mav} · ${result.state} · ${ackMs} ms`,
    },
    {
      id,
      vehicleId,
      time: sentAt,
      level: 'command',
      source: 'You · Operate',
      text: result.text,
      operator: 'Local operator',
      command: mav,
      result: `${ok ? 'Accepted' : 'Rejected'} · ${ackMs} ms`,
      trail: [
        { offset: '.000', title: 'Sent by operator', detail: command },
        {
          offset: `.${String(ackMs).padStart(3, '0')}`,
          title: ok ? 'Accepted' : 'Rejected',
          detail: 'COMMAND_ACK',
          current: true,
        },
      ],
    },
  ];
}
