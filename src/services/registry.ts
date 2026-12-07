import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  DeviceInfo,
  DiscoveredSystem,
  LinkConfig,
  LinkInfo,
  LinkTestResult,
  VehicleRecord,
} from './types';
import {
  simulatedDevices,
  simulatedDiscovery,
  simulatedLinks,
  simulatedRecords,
} from './sim/registry';
import { isTauri } from './window';

/**
 * Vehicle registry (VEH-01/02/04/07): known vehicles, links, discovered
 * systems and devices.
 */
export interface RegistryBackend {
  listRecords(): Promise<VehicleRecord[]>;
  listLinks(): Promise<LinkInfo[]>;
  setAutoConnect(linkId: string, on: boolean): Promise<LinkInfo[]>;
  listDiscovery(): Promise<DiscoveredSystem[]>;
  /** Stops listing an unknown system until it is heard again after restart. */
  ignoreSystem(id: string): Promise<DiscoveredSystem[]>;
  /** Listens briefly on the configured link for a heartbeat (VEH-03 "Test link"). */
  testLink(config: LinkConfig): Promise<LinkTestResult>;
  /** Creates or updates a link and connects it when auto-connect is on. */
  saveLink(config: LinkConfig): Promise<LinkInfo[]>;
  /** Opens (connected) or closes (standby) a link now. */
  setLinkConnected(linkId: string, on: boolean): Promise<LinkInfo[]>;
  removeLink(linkId: string): Promise<LinkInfo[]>;
  listDevices(): Promise<DeviceInfo[]>;
  /** Re-opens the device's stream or connection; returns the device afterwards. */
  reconnectDevice(id: string): Promise<DeviceInfo>;
  /** Serial ports present on this computer ("/dev/ttyUSB0", "COM3"). */
  serialPorts(): Promise<string[]>;
  /** Live link status and traffic, about once a second. */
  onLinks(cb: (links: LinkInfo[]) => void): Promise<() => void>;
  /** Records, discovery or devices changed (a system was heard or dropped). */
  onChanged(cb: () => void): Promise<() => void>;
}

const tauriRegistry: RegistryBackend = {
  listRecords: () => invoke<VehicleRecord[]>('registry_records'),
  listLinks: () => invoke<LinkInfo[]>('registry_links'),
  setAutoConnect: (linkId, on) => invoke<LinkInfo[]>('registry_link_auto_connect', { linkId, on }),
  listDiscovery: () => invoke<DiscoveredSystem[]>('registry_discovery'),
  ignoreSystem: (id) => invoke<DiscoveredSystem[]>('registry_discovery_ignore', { id }),
  testLink: (config) => invoke<LinkTestResult>('registry_link_test', { config }),
  saveLink: (config) => invoke<LinkInfo[]>('registry_link_save', { config }),
  setLinkConnected: (linkId, on) => invoke<LinkInfo[]>('registry_link_connect', { linkId, on }),
  removeLink: (linkId) => invoke<LinkInfo[]>('registry_link_remove', { linkId }),
  listDevices: () => invoke<DeviceInfo[]>('registry_devices'),
  reconnectDevice: (id) => invoke<DeviceInfo>('registry_device_reconnect', { id }),
  serialPorts: () => invoke<string[]>('registry_serial_ports'),
  onLinks: (cb) => listen<LinkInfo[]>('links', (e) => cb(e.payload)),
  onChanged: (cb) => listen('registry-changed', () => cb()),
};

const NOW = Date.UTC(2026, 11, 7, 8, 41, 6);

/** A reconnected device runs at its expected rate again. */
export function reconnected(d: DeviceInfo): DeviceInfo {
  if (d.state === 'available') return d;
  return {
    ...d,
    state: 'available',
    advice: undefined,
    metrics: d.metrics.map((m) =>
      m.id === 'fps' ? { ...m, value: '30', level: 'nominal', bar: 1 } : { ...m, level: 'nominal' },
    ),
  };
}

const PROTOCOL_LABEL: Record<LinkConfig['protocol'], string> = {
  mavlink2: 'MAVLink 2',
  mavlink1: 'MAVLink 1',
  'mavlink2-only': 'MAVLink 2 only',
};

/** Link row for a saved configuration (shared by the simulator and tests). */
export function linkFromConfig(c: LinkConfig, id: string): LinkInfo {
  const address =
    c.kind === 'serial'
      ? `${c.address} · ${c.baud ?? 57600} 8N1`
      : `${c.kind}://${c.address}:${c.port ?? 0}`;
  return {
    id,
    name: c.name,
    short: c.kind === 'serial' ? c.address : `${c.kind.toUpperCase()} ${c.port ?? ''}`.trim(),
    detail: `${PROTOCOL_LABEL[c.protocol]}${c.forward ? ' · forwarding to UDP 14560' : ''}`,
    kind: c.kind,
    address,
    status: c.autoConnect ? 'connected' : 'standby',
    latencyMs: null,
    msgPerS: null,
    vehicles: 0,
    idleS: null,
    autoConnect: c.autoConnect,
  };
}

/** A link opened or closed now: closed links carry no traffic. */
export function connectLink(l: LinkInfo, on: boolean): LinkInfo {
  return on
    ? { ...l, status: 'connected' }
    : { ...l, status: 'standby', latencyMs: null, msgPerS: null, vehicles: 0 };
}

export function upsertLink(links: LinkInfo[], c: LinkConfig): LinkInfo[] {
  if (c.id) {
    return links.map((l) =>
      l.id === c.id
        ? {
            ...l,
            ...linkFromConfig(c, l.id),
            status: l.status,
            latencyMs: l.latencyMs,
            msgPerS: l.msgPerS,
            vehicles: l.vehicles,
          }
        : l,
    );
  }
  const base = `${c.kind}-${c.port ?? c.address.replace(/\W+/g, '').toLowerCase()}`;
  let id = base;
  for (let n = 2; links.some((l) => l.id === id); n++) id = `${base}-${n}`;
  return [...links, linkFromConfig(c, id)];
}

/** Simulated test: a port another link already listens on cannot be opened twice. */
export function testResult(c: LinkConfig, links: LinkInfo[]): LinkTestResult {
  const clash = links.find(
    (l) =>
      l.id !== c.id && l.kind === c.kind && c.port !== null && l.address.endsWith(`:${c.port}`),
  );
  if (clash) return { ok: false, text: `Port ${c.port} is already used by ${clash.name}` };
  return { ok: true, text: 'Heartbeat from SYS 1 in 0.4 s' };
}

function webRegistry(): RegistryBackend {
  let links = simulatedLinks();
  let discovery = simulatedDiscovery();
  let devices = simulatedDevices();
  return {
    listRecords: () => Promise.resolve(simulatedRecords(NOW)),
    listLinks: () => Promise.resolve(links),
    setAutoConnect: (linkId, on) => {
      links = links.map((l) => (l.id === linkId ? { ...l, autoConnect: on } : l));
      return Promise.resolve(links);
    },
    listDiscovery: () => Promise.resolve(discovery),
    ignoreSystem: (id) => {
      discovery = discovery.filter((s) => s.id !== id);
      return Promise.resolve(discovery);
    },
    testLink: (config) =>
      new Promise((resolve) => window.setTimeout(() => resolve(testResult(config, links)), 400)),
    saveLink: (config) => {
      links = upsertLink(links, config);
      return Promise.resolve(links);
    },
    setLinkConnected: (linkId, on) => {
      links = links.map((l) => (l.id === linkId ? connectLink(l, on) : l));
      return Promise.resolve(links);
    },
    removeLink: (linkId) => {
      links = links.filter((l) => l.id !== linkId);
      return Promise.resolve(links);
    },
    listDevices: () => Promise.resolve(devices),
    reconnectDevice: (id) => {
      const d = devices.find((x) => x.id === id);
      if (!d) return Promise.reject(new Error(`unknown device ${id}`));
      const next = reconnected(d);
      devices = devices.map((x) => (x.id === id ? next : x));
      return new Promise((resolve) => window.setTimeout(() => resolve(next), 400));
    },
    serialPorts: () => Promise.resolve(['/dev/ttyUSB0', '/dev/ttyACM0']),
    onLinks: () => Promise.resolve(() => undefined),
    onChanged: () => Promise.resolve(() => undefined),
  };
}

let backend: RegistryBackend | null = null;

export function registryBackend(): RegistryBackend {
  backend ??= isTauri() ? tauriRegistry : webRegistry();
  return backend;
}
