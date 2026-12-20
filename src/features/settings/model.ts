import type { AppSettings } from '@/services/settings';

export type SettingsSection =
  | 'general'
  | 'units'
  | 'alerts'
  | 'windows'
  | 'connection'
  | 'maps'
  | 'video'
  | 'input'
  | 'privacy'
  | 'data';

export const SECTIONS: { value: SettingsSection; label: string; keywords: string }[] = [
  {
    value: 'general',
    label: 'General & appearance',
    keywords: 'theme dark light density language logo start-up startup operator',
  },
  {
    value: 'units',
    label: 'Units & formats',
    keywords: 'metric imperial nautical distance altitude speed coordinates time clock utc',
  },
  {
    value: 'alerts',
    label: 'Alerts & audio',
    keywords: 'sound volume critical warning caution link loss stale hold slide confirm',
  },
  {
    value: 'windows',
    label: 'Windows & layouts',
    keywords: 'payload window display layout reset map views',
  },
  {
    value: 'connection',
    label: 'Connection defaults',
    keywords: 'mavlink system id component heartbeat reconnect telemetry rates',
  },
  {
    value: 'maps',
    label: 'Maps & offline data',
    keywords: 'tiles source offline package cache elevation srtm',
  },
  {
    value: 'video',
    label: 'Video',
    keywords: 'layout overlays reticle hud recording folder container decoding codec h264 h265',
  },
  {
    value: 'input',
    label: 'Input & shortcuts',
    keywords: 'keyboard shortcuts keys game controller joystick deadman',
  },
  {
    value: 'privacy',
    label: 'Privacy & updates',
    keywords: 'updates crash reports endpoints network analytics version',
  },
  {
    value: 'data',
    label: 'Data & storage',
    keywords: 'usage locations folders retention cleanup export delete',
  },
];

export const settingsSection = (sub: string | undefined): SettingsSection =>
  SECTIONS.find((s) => s.value === sub)?.value ?? 'general';

/** Sections whose label or keywords match the search text. */
export function searchSections(q: string) {
  const t = q.trim().toLowerCase();
  if (!t) return SECTIONS;
  return SECTIONS.filter((s) => `${s.label} ${s.keywords}`.toLowerCase().includes(t));
}

/* ----------------------------------------------------------------- Units */

type U = AppSettings['units'];

/** Unit presets (SET-02); changing one quantity afterwards marks the preset Custom. */
export const PRESETS: Record<
  'metric' | 'imperial' | 'nautical',
  Omit<U, 'preset' | 'coordinates' | 'time' | 'clock'>
> = {
  metric: {
    distance: 'm-km',
    altitude: 'm',
    depth: 'm',
    speed: 'mps',
    vspeed: 'mps',
    temperature: 'c',
    pressure: 'hpa',
    volume: 'l',
    fuel: 'l',
  },
  imperial: {
    distance: 'ft-mi',
    altitude: 'ft',
    depth: 'ft',
    speed: 'mph',
    vspeed: 'ftmin',
    temperature: 'f',
    pressure: 'inhg',
    volume: 'gal',
    fuel: 'gal',
  },
  nautical: {
    distance: 'm-nm',
    altitude: 'ft',
    depth: 'm',
    speed: 'kn',
    vspeed: 'ftmin',
    temperature: 'c',
    pressure: 'hpa',
    volume: 'l',
    fuel: 'l',
  },
};

export function applyPreset(u: U, preset: 'metric' | 'imperial' | 'nautical'): U {
  return { ...u, ...PRESETS[preset], preset };
}

/** Changing one quantity keeps the others and marks the preset Custom unless it still matches one. */
export function setQuantity<K extends keyof U>(u: U, key: K, value: U[K]): U {
  const next = { ...u, [key]: value };
  const match = (Object.keys(PRESETS) as (keyof typeof PRESETS)[]).find((p) =>
    Object.entries(PRESETS[p]).every(([k, v]) => next[k as keyof U] === v),
  );
  return { ...next, preset: match ?? 'custom' };
}

/** "ALT 58.2 m · GS 12.4 m/s · 14 °C · 1013 hPa" in the chosen units. */
export function unitsExample(u: U): string {
  const alt = u.altitude === 'ft' ? `${(58.2 * 3.28084).toFixed(0)} ft` : '58.2 m';
  const gs = {
    mps: '12.4 m/s',
    kmh: `${(12.4 * 3.6).toFixed(1)} km/h`,
    mph: `${(12.4 * 2.23694).toFixed(1)} mph`,
    kn: `${(12.4 * 1.94384).toFixed(1)} kn`,
  }[u.speed];
  const temp = u.temperature === 'f' ? `${(14 * 1.8 + 32).toFixed(0)} °F` : '14 °C';
  const pressure = u.pressure === 'inhg' ? `${(1013 * 0.02953).toFixed(2)} inHg` : '1013 hPa';
  return `ALT ${alt} · GS ${gs} · ${temp} · ${pressure}`;
}

/** Coordinate format examples at the field's home point. */
export const COORD_EXAMPLE: Record<U['coordinates'], string> = {
  dd: '51.50721° N  0.12758° W',
  dms: '51°30′26.0″ N  0°07′39.3″ W',
  mgrs: '30U XC 99318 06289',
};
