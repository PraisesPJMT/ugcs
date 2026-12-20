import type { VitalsTileProps } from '@/ui/instruments';
import type { SpineState } from '@/ui/instruments';
import type { CameraState, Telemetry } from '@/services/types';
import type { VideoFeed } from '@/state/payload';
import { clock, utc } from '@/features/operate/format';

/** Seconds recorded so far, against the vehicle clock (Rust and web agree). */
export const recordingElapsed = (c: CameraState, t: Telemetry | undefined): number | null =>
  c.recording
    ? Math.max(0, ((t?.time ?? c.recording.startedAt) - c.recording.startedAt) / 1000)
    : null;

export const hms = (s: number) =>
  [Math.floor(s / 3600), Math.floor((s % 3600) / 60), Math.floor(s % 60)]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');

type Tile = VitalsTileProps & { id: string };

/**
 * Payload vitals (Figma 79:4026), capability-driven: recording only while
 * recording, ROI only with a range, storage only with a known card.
 */
export function payloadVitals(c: CameraState, t: Telemetry | undefined): Tile[] {
  const out: Tile[] = [];
  const rec = recordingElapsed(c, t);
  if (c.recording && rec !== null)
    out.push({
      id: 'recording',
      icon: 'record',
      label: `Recording · clip ${String(c.recording.clip).padStart(2, '0')}`,
      meta: `${c.recording.codec} · ${c.recording.format}`,
      value: clock(rec),
      valueTone: 'critical',
    });
  out.push({
    id: 'link',
    icon: 'video',
    label: `Video link · ${c.link.transport}`,
    meta: `${c.link.drops} drops · ${c.link.fps} fps`,
    value: String(c.link.latencyMs),
    unit: 'ms',
    level: c.link.latencyMs > 300 ? 'warning' : c.link.latencyMs > 150 ? 'caution' : 'nominal',
  });
  if (c.storage.totalGb > 0)
    out.push({
      id: 'storage',
      icon: 'download',
      label: `Storage · ${c.storage.label.charAt(0).toLowerCase()}${c.storage.label.slice(1)}`,
      meta: `free of ${Math.round(c.storage.totalGb)}`,
      value: c.storage.freeGb.toFixed(1),
      unit: 'GB',
      bar: c.storage.freeGb / c.storage.totalGb,
      level: c.storage.freeGb / c.storage.totalGb < 0.1 ? 'caution' : 'nominal',
    });
  if (c.roiRangeM !== null)
    out.push({
      id: 'roi',
      icon: 'crosshair',
      label: 'Target · ROI',
      meta: 'laser range',
      value: String(Math.round(c.roiRangeM)),
      unit: 'm',
    });
  return out;
}

export interface CaptureRow {
  key: string;
  number: string;
  state: SpineState;
  tone?: 'record' | undefined;
  title: string;
  detail: string;
  facts?: { label: string; value: string }[] | undefined;
}

/** Capture log spine (PAY-12 v2): done captures, the live recording, the next auto still. */
export function captureRows(c: CameraState, t: Telemetry | undefined, limit = 3): CaptureRow[] {
  const hhmm = (ms: number) => utc(ms).slice(0, 5);
  const done = c.log.slice(-limit).map((e): CaptureRow => ({
    key: e.id,
    number: hhmm(e.time),
    state: 'done',
    title: e.title,
    detail: e.detail,
  }));
  const rows = [...done];
  const rec = recordingElapsed(c, t);
  if (c.recording && rec !== null)
    rows.push({
      key: 'recording',
      number: hhmm(c.recording.startedAt),
      state: 'active',
      tone: 'record',
      title: `Recording clip ${String(c.recording.clip).padStart(2, '0')}`,
      detail: `${hms(rec)} · ${c.recording.codec}`,
      facts: [
        { label: 'SIZE', value: `${c.recording.sizeGb.toFixed(1)} GB` },
        { label: 'BITRATE', value: `${c.recording.bitrateMbps} Mb/s` },
        { label: 'FREE', value: `${c.storage.freeGb.toFixed(1)} GB` },
      ],
    });
  if (c.nextAutoStill)
    rows.push({
      key: 'next',
      number: '—',
      state: 'next',
      title: 'Next auto still',
      detail: c.nextAutoStill,
    });
  return rows;
}

/** Gimbal/zoom HUD line on the video tile, from the live camera state. */
export function cameraHud(c: CameraState): string[] {
  const g = c.gimbal;
  const m = (n: number) => (n < 0 ? '−' : '');
  return [
    `Z ${c.zoom.value.toFixed(1)}×`,
    `TILT ${m(g.tilt)}${Math.abs(Math.round(g.tilt))}°`,
    `PAN ${m(g.pan)}${String(Math.abs(Math.round(g.pan))).padStart(3, '0')}°`,
    `EV ${c.exposure.match(/EV ([−-]?[\d.]+)/)?.[1] ?? '0.0'}`,
  ];
}

/** "1080p30" for the feed selector. */
export const feedMeta = (f: VideoFeed) => (f.codec.includes('H.265') ? '1080p30' : f.codec);

/**
 * "Display 2 · 1440 × 900" for the docked-out placeholder, from the last-used
 * bounds; the default window size when it has never been opened.
 */
export function windowInfo(bounds: Record<string, { w: number; h: number }> | undefined): string {
  const entries = Object.entries(bounds ?? {});
  const last = entries.at(-1);
  if (!last) return '1440 × 900';
  const [display, r] = last;
  return `${display} · ${Math.round(r.w)} × ${Math.round(r.h)}`;
}
