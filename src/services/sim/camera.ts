import type { CameraCommand, CameraState } from '../types';

const MIN = 60_000;

/** Web-build twin of the Rust simulator's EO camera (Figma 79:3672), recording clip 02. */
export function simulatedCamera(vehicleId: string, now: number): CameraState {
  const ev = (id: string, agoMin: number, title: string, detail: string) => ({
    id,
    time: now - agoMin * MIN,
    title,
    detail,
  });
  return {
    vehicleId,
    feedId: 'eo-main',
    name: 'EO',
    model: 'Sony FCB-EV9520',
    protocol: 'MAVLink camera',
    mode: 'video',
    zoom: { value: 4, cmd: 4, max: 30, opticalMax: 10, hfovDeg: 15.6 },
    exposure: 'Auto · EV 0.0',
    whiteBalance: 'Auto',
    resolution: '3840 × 2160 · 30',
    focus: 'Continuous AF',
    options: CAMERA_OPTIONS,
    storage: { label: 'Vehicle SD', freeGb: 41.2, totalGb: 64 },
    recording: {
      clip: 2,
      startedAt: now - 768_000,
      codec: 'H.265',
      format: '4K30',
      sizeGb: 0.9,
      bitrateMbps: 12,
    },
    gimbal: {
      tilt: -32,
      pan: 14,
      roll: 0.4,
      cmdTilt: -30,
      cmdPan: 15,
      cmdRoll: 0,
      mode: 'Follow',
      panBearing: 14.8,
    },
    link: { transport: 'RTSP', drops: 0, fps: 30, latencyMs: 84 },
    roiRangeM: 286,
    stills: 142,
    clips: 2,
    log: [
      ev('clip-01', 25.5, 'Clip 01 · 4K30', '2:41 · 1.8 GB'),
      ev('still-0141', 19.5, 'Still 0141', 'WP 6 · 51.5071 N'),
      ev('still-0142', 13.5, 'Still 0142', 'WP 7 · auto 25 m'),
    ],
    nextAutoStill: 'in 18 m · WP 8',
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const p2 = (n: number) => String(n).padStart(2, '0');

/** Same rules as `CameraState::apply` in Rust. */
/** Settings the simulated Sony FCB accepts (mirrored in src-tauri/src/video/camera.rs). */
export const CAMERA_OPTIONS: CameraState['options'] = {
  exposure: ['Auto · EV 0.0', 'Auto · EV +0.7', 'Auto · EV −0.7', 'Shutter priority', 'Manual'],
  whiteBalance: ['Auto', 'Daylight', 'Cloudy', 'Tungsten', 'Fluorescent'],
  resolution: ['3840 × 2160 · 30', '1920 × 1080 · 60', '1920 × 1080 · 30'],
  focus: ['Continuous AF', 'One-shot AF', 'Manual', 'Infinity'],
};

export function applyCameraCommand(c: CameraState, cmd: CameraCommand, now: number): CameraState {
  switch (cmd.kind) {
    case 'setting':
      return c.options[cmd.key].includes(cmd.value) ? { ...c, [cmd.key]: cmd.value } : c;
    case 'autofocus':
      return { ...c, focus: 'One-shot AF' };
    case 'record-start':
      if (c.recording) return c;
      return {
        ...c,
        clips: c.clips + 1,
        recording: {
          clip: c.clips + 1,
          startedAt: now,
          codec: 'H.265',
          format: '4K30',
          sizeGb: 0,
          bitrateMbps: 12,
        },
      };
    case 'record-stop': {
      const r = c.recording;
      if (!r) return c;
      const s = Math.max(0, Math.round((now - r.startedAt) / 1000));
      return {
        ...c,
        recording: null,
        log: [
          ...c.log,
          {
            id: `clip-${p2(r.clip)}`,
            time: r.startedAt,
            title: `Clip ${p2(r.clip)} · ${r.format}`,
            detail: `${Math.floor(s / 60)}:${p2(s % 60)} · ${r.sizeGb.toFixed(1)} GB`,
          },
        ],
      };
    }
    case 'capture-still': {
      const n = c.stills + 1;
      const id = String(n).padStart(4, '0');
      return {
        ...c,
        stills: n,
        log: [...c.log, { id: `still-${id}`, time: now, title: `Still ${id}`, detail: 'manual' }],
      };
    }
    case 'zoom': {
      const v = clamp(cmd.value, 1, c.zoom.max);
      return { ...c, zoom: { ...c.zoom, cmd: v, value: v } };
    }
    case 'gimbal':
      return {
        ...c,
        gimbal: {
          ...c.gimbal,
          cmdTilt: clamp(cmd.tilt, -90, 30),
          cmdPan: clamp(cmd.pan, -180, 180),
          cmdRoll: clamp(cmd.roll, -10, 10),
        },
      };
    case 'mode':
      return { ...c, mode: cmd.mode };
  }
}
