import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isTauri } from './window';

/** Alert level audio (SET-03). Critical sound can only be turned off with confirmation. */
export interface LevelAudio {
  sound: boolean;
  volume: number;
}

export interface SavedLayout {
  id: string;
  name: string;
  /** "1920 × 1080" */
  displays: string;
  lastUsed: number;
}

export interface MapSource {
  id: string;
  name: string;
  kind: 'raster' | 'vector';
  url: string;
  licence: string;
  bulk: boolean;
  /** Epoch ms since unreachable; null when reachable. */
  unreachableSince: number | null;
}

export interface ElevationSource {
  id: string;
  name: string;
  detail: string;
}

export interface OfflinePackage {
  id: string;
  file: string;
  detail: string;
  /** 0–1 while importing; null when ready. */
  importing: number | null;
}

/** Everything under Settings (SET-01…10), stored as one JSON document. */
export interface AppSettings {
  general: {
    theme: 'light' | 'dark' | 'system';
    density: 'compact' | 'comfortable' | 'auto';
    language: 'en-GB' | 'en-US';
    restoreLayout: boolean;
    payloadOnSecondDisplay: boolean;
    connectSavedLinks: boolean;
    showWelcome: boolean;
    operator: string;
    /** Operator logo (D-35) as a data URL; null shows the default (`services/logo`). */
    logo: string | null;
  };
  units: {
    preset: 'metric' | 'imperial' | 'nautical' | 'custom';
    distance: 'm-km' | 'ft-mi' | 'm-nm';
    altitude: 'm' | 'ft';
    depth: 'm' | 'ft';
    speed: 'mps' | 'kmh' | 'mph' | 'kn';
    vspeed: 'mps' | 'ftmin';
    temperature: 'c' | 'f';
    pressure: 'hpa' | 'inhg';
    volume: 'l' | 'gal';
    fuel: 'l' | 'gal';
    coordinates: 'dd' | 'dms' | 'mgrs';
    time: 'utc' | 'local' | 'both';
    clock: '24' | '12';
  };
  alerts: {
    levels: Record<'critical' | 'warning' | 'caution' | 'advisory', LevelAudio>;
    linkLostS: number;
    staleFactor: number;
    confirmMode: 'hold' | 'slide';
    holdS: number;
  };
  windows: {
    payloadOnStart: 'auto' | 'always' | 'never';
    oneDisplay: 'tab' | 'split';
    syncMaps: boolean;
    layouts: SavedLayout[];
    currentLayout: string;
  };
  connection: {
    sysId: number;
    compId: number;
    heartbeatHz: number;
    retryS: number;
    maxGapS: number;
    attitudeHz: number;
    positionHz: number;
    statusHz: number;
    paramTimeoutS: number;
  };
  maps: {
    sources: MapSource[];
    defaultSource: string;
    packages: OfflinePackage[];
    cacheUsedGb: number;
    cacheLimitGb: number;
    elevation: ElevationSource[];
    defaultElevation: string;
  };
  video: {
    layout: 'single' | 'split' | 'quad';
    reticle: boolean;
    hud: boolean;
    grid: boolean;
    folder: string;
    container: 'mkv' | 'mp4' | 'ts';
    decoding: 'auto' | 'software';
    latency: 'lowest' | 'balanced' | 'smooth';
  };
  input: { deadman: boolean; controllerStatus: boolean; vibrate: boolean };
  privacy: { updates: boolean; crashReports: boolean };
  data: { autoCleanup: boolean; keepLogsDays: number; recordingsGb: number; snapshotsGb: number };
}

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);

export const CONNECTION_DEFAULTS: AppSettings['connection'] = {
  sysId: 255,
  compId: 190,
  heartbeatHz: 1,
  retryS: 1,
  maxGapS: 30,
  attitudeHz: 20,
  positionHz: 10,
  statusHz: 2,
  paramTimeoutS: 2.5,
};

export const DEFAULT_SETTINGS: AppSettings = {
  general: {
    theme: 'system',
    density: 'compact',
    language: 'en-GB',
    restoreLayout: true,
    payloadOnSecondDisplay: true,
    connectSavedLinks: true,
    showWelcome: true,
    operator: 'Local operator',
    logo: null,
  },
  units: {
    preset: 'metric',
    distance: 'm-km',
    altitude: 'm',
    depth: 'm',
    speed: 'mps',
    vspeed: 'mps',
    temperature: 'c',
    pressure: 'hpa',
    volume: 'l',
    fuel: 'l',
    coordinates: 'dd',
    time: 'both',
    clock: '24',
  },
  alerts: {
    levels: {
      critical: { sound: true, volume: 65 },
      warning: { sound: true, volume: 65 },
      caution: { sound: true, volume: 65 },
      advisory: { sound: false, volume: 65 },
    },
    linkLostS: 3,
    staleFactor: 3,
    confirmMode: 'hold',
    holdS: 1.5,
  },
  windows: {
    payloadOnStart: 'auto',
    oneDisplay: 'tab',
    syncMaps: true,
    currentLayout: 'laptop',
    layouts: [
      {
        id: 'laptop',
        name: 'Laptop · 1 display',
        displays: '1920 × 1080',
        lastUsed: NOW - 29 * 60_000,
      },
      {
        id: 'field',
        name: 'Field kit · 2 displays',
        displays: '1920 × 1080 + 1280 × 800',
        lastUsed: NOW - 5 * DAY,
      },
      {
        id: 'control',
        name: 'Control room · 3 displays',
        displays: '3 × 2560 × 1440',
        lastUsed: NOW - 23 * DAY,
      },
    ],
  },
  connection: CONNECTION_DEFAULTS,
  maps: {
    defaultSource: 'osm',
    sources: [
      {
        id: 'osm',
        name: 'OpenStreetMap',
        kind: 'raster',
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        licence: '© OpenStreetMap contributors · ODbL',
        bulk: false,
        unreachableSince: null,
      },
      {
        id: 'survey',
        name: 'Survey imagery (company server)',
        kind: 'raster',
        url: 'https://tiles.example.org/{z}/{x}/{y}.png',
        licence: 'Company licence',
        bulk: true,
        unreachableSince: null,
      },
      {
        id: 'nautical',
        name: 'Nautical chart',
        kind: 'vector',
        url: 'https://charts.example.org/style.json',
        licence: 'Chart licence',
        bulk: false,
        unreachableSince: NOW - 39 * 60_000,
      },
    ],
    packages: [
      {
        id: 'north',
        file: 'north-field.pmtiles',
        detail: 'Zoom 10 – 18 · 51.49° N 0.14° W area · 184 MB',
        importing: null,
      },
      {
        id: 'harbour',
        file: 'harbour-survey.mbtiles',
        detail: 'Zoom 12 – 19 · 612 MB',
        importing: null,
      },
      { id: 'coast', file: 'coastline-2026.pmtiles', detail: 'Reading tiles', importing: 0.41 },
    ],
    cacheUsedGb: 1.2,
    cacheLimitGb: 4,
    defaultElevation: 'srtm',
    elevation: [
      {
        id: 'srtm',
        name: 'SRTM 1 arc-second (offline)',
        detail: '2 tiles · 51 MB · ~30 m resolution',
      },
      {
        id: 'dsm',
        name: 'Site DSM (GeoTIFF)',
        detail: 'north-field-dsm.tif · 0.5 m resolution · 92 MB',
      },
    ],
  },
  video: {
    layout: 'single',
    reticle: true,
    hud: true,
    grid: false,
    folder: '~/UGCS/Recordings',
    container: 'mkv',
    decoding: 'auto',
    latency: 'lowest',
  },
  input: { deadman: true, controllerStatus: true, vibrate: false },
  privacy: { updates: false, crashReports: false },
  data: { autoCleanup: true, keepLogsDays: 90, recordingsGb: 200, snapshotsGb: 20 },
};

/** Saved values over the defaults, section by section (new keys get defaults). */
export function mergeSettings(saved: Partial<AppSettings> | null): AppSettings {
  const out = structuredClone(DEFAULT_SETTINGS);
  if (!saved) return out;
  for (const k of Object.keys(out) as (keyof AppSettings)[]) {
    const v = saved[k];
    if (v && typeof v === 'object') Object.assign(out[k], v);
  }
  return out;
}

export interface SettingsBackend {
  load(): Promise<AppSettings>;
  save(s: AppSettings): Promise<void>;
  /** Another window saved settings (the JSON it saved). */
  onChanged(cb: (json: string) => void): Promise<() => void>;
}

const tauriSettings: SettingsBackend = {
  load: async () => {
    const json = await invoke<string | null>('settings_get');
    return mergeSettings(json ? (JSON.parse(json) as Partial<AppSettings>) : null);
  },
  save: (s) => invoke('settings_set', { json: JSON.stringify(s) }),
  onChanged: (cb) => listen<string>('settings-changed', (e) => cb(e.payload)),
};

/** Web build: one session only (no localStorage: windows share state via Rust). */
function webSettings(): SettingsBackend {
  let saved: AppSettings | null = null;
  return {
    load: () => Promise.resolve(saved ?? mergeSettings(null)),
    save: (s) => {
      saved = s;
      return Promise.resolve();
    },
    onChanged: () => Promise.resolve(() => undefined),
  };
}

let backend: SettingsBackend | null = null;

export function settingsBackend(): SettingsBackend {
  backend ??= isTauri() ? tauriSettings : webSettings();
  return backend;
}
