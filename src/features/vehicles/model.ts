import type {
  Alert,
  DeviceInfo,
  LinkConfig,
  LinkInfo,
  Mission,
  Telemetry,
  VehicleCategory,
  VehicleInfo,
  VehicleRecord,
} from '@/services/types';
import type { StatusBadgeProps } from '@/ui/primitives';

export type VehiclesSection = 'roster' | 'links' | 'discovery' | 'profiles' | 'devices';

export const vehiclesSection = (sub: string | undefined): VehiclesSection =>
  sub === 'links' || sub === 'discovery' || sub === 'devices' ? sub : 'roster';

/** Power bars turn amber below this charge (Figma 104:2726: 64 % amber, 72 % green). */
export const POWER_CAUTION_PCT = 70;

const DAY = 86_400_000;
const HOUR = 3_600_000;

export function lastSeenLabel(at: number, now: number): string {
  const d = now - at;
  if (d >= DAY) return `${Math.floor(d / DAY)} d ago`;
  if (d >= HOUR) return `${Math.floor(d / HOUR)} h ago`;
  return `${Math.max(1, Math.round(d / 60_000))} min ago`;
}

export interface RosterRow {
  id: string;
  name: string;
  category: VehicleCategory;
  sub: string;
  state: { level: StatusBadgeProps['level']; text: string };
  power: { pct: number; caution: boolean } | null;
  link: string;
  mission: string;
  alerts: { level: StatusBadgeProps['level']; text: string } | null;
  connected: boolean;
}

export interface RosterInputs {
  records: VehicleRecord[];
  vehicles: VehicleInfo[];
  telemetry: Record<string, Telemetry | undefined>;
  missions: Record<string, Mission | undefined>;
  alerts: Alert[];
  links: LinkInfo[];
  now: number;
}

const ALERT_ORDER = ['critical', 'warning', 'caution', 'advisory'] as const;

function alertCell(alerts: Alert[], vehicleId: string): RosterRow['alerts'] {
  const mine = alerts.filter((a) => a.vehicleId === vehicleId && !a.acknowledged);
  for (const level of ALERT_ORDER) {
    const n = mine.filter((a) => a.level === level).length;
    if (n > 0) return { level: level === 'advisory' ? 'info' : level, text: `${n} ${level}` };
  }
  return null;
}

function missionCell(v: VehicleInfo | undefined, m: Mission | undefined): string {
  if (m) return `${m.currentSeq} / ${m.items.length} · ${m.name}`;
  if (v && !v.capabilities.includes('mission'))
    return v.category === 'rov' ? 'Manual dive' : 'Manual';
  return 'No mission';
}

/** Fleet roster rows (VEH-01): live vehicles from telemetry, offline ones from their profile. */
export function rosterRows(x: RosterInputs): RosterRow[] {
  return x.records.map((r): RosterRow => {
    const v = x.vehicles.find((i) => i.id === r.vehicleId);
    const t = x.telemetry[r.vehicleId];
    const link = x.links.find((l) => l.id === r.linkId);
    const firmware = v?.firmware ?? r.firmware;
    if (!r.connected || !t) {
      return {
        id: r.vehicleId,
        name: r.name,
        category: r.category,
        sub: `Profile only · last seen ${r.lastSeen ? lastSeenLabel(r.lastSeen, x.now) : 'never'}`,
        state: { level: 'unknown', text: 'Offline' },
        power: null,
        link: 'Not connected',
        mission: r.missionName ?? 'No mission',
        alerts: null,
        connected: false,
      };
    }
    const lost = t.link.state === 'lost';
    return {
      id: r.vehicleId,
      name: r.name,
      category: v?.category ?? r.category,
      sub: `${firmware} · ${r.note ?? `SYS ${r.sysId ?? '—'}`}`,
      state: lost
        ? { level: 'warning', text: 'Link lost' }
        : {
            level: t.armed ? 'nominal' : 'info',
            text: `${t.modeShort} · ${t.armed ? 'armed' : 'disarmed'}`,
          },
      power: t.battery
        ? { pct: Math.round(t.battery.pct), caution: t.battery.pct < POWER_CAUTION_PCT }
        : null,
      link: lost
        ? `${link?.short ?? t.link.transport} · lost`
        : `${link?.short ?? t.link.transport} · ${Math.round(t.link.latencyMs)} ms`,
      mission: missionCell(v, x.missions[r.vehicleId]),
      alerts: alertCell(x.alerts, r.vehicleId),
      connected: true,
    };
  });
}

export function fleetStats(rows: RosterRow[], x: RosterInputs) {
  const live = rows.filter((r) => r.connected);
  const armed = live.filter((r) => x.telemetry[r.id]?.armed).length;
  const lowest = live
    .filter((r) => r.power)
    .reduce<RosterRow | null>(
      (lo, r) => (!lo || (r.power?.pct ?? 101) < (lo.power?.pct ?? 101) ? r : lo),
      null,
    );
  const active = x.alerts.filter((a) => !a.acknowledged);
  return {
    vehicles: rows.length,
    live: live.length,
    offline: rows.length - live.length,
    armed,
    lowest,
    alerts: active.length,
    unacked: active.filter((a) => a.level !== 'advisory').length,
  };
}

/** Vehicles that only report a local frame (no GNSS) sit off the fleet map. */
export const isLocalOnly = (v: VehicleInfo) =>
  !v.capabilities.includes('gnss') && v.capabilities.includes('local-position');

/* ---------------------------------------------------------------- Links */

export function linkTraffic(l: LinkInfo): string {
  if (l.status === 'no-data') return `No data for ${Math.round((l.idleS ?? 0) / 60)} min`;
  if (l.msgPerS === null) return '—';
  const parts = [
    ...(l.latencyMs !== null && l.kind !== 'tcp' ? [`${l.latencyMs} ms`] : []),
    `${l.msgPerS} msg/s`,
    `${l.vehicles} vehicle${l.vehicles === 1 ? '' : 's'}`,
  ];
  return parts.join(' · ');
}

export function linkStats(links: LinkInfo[], systems: number, components: number) {
  const by = (k: LinkInfo['kind']) =>
    links.filter((l) => l.kind === k).reduce((s, l) => s + (l.msgPerS ?? 0), 0);
  return {
    links: links.length,
    autoConnect: links.filter((l) => l.autoConnect).length,
    connected: links.filter((l) => l.status === 'connected').length,
    standby: links.filter((l) => l.status === 'standby').length,
    noData: links.filter((l) => l.status === 'no-data').length,
    traffic: links.reduce((s, l) => s + (l.msgPerS ?? 0), 0),
    udp: by('udp'),
    tcp: by('tcp'),
    systems,
    components,
  };
}

/* -------------------------------------------------------------- Devices */

export const DEVICE_TYPE: Record<DeviceInfo['type'], string> = {
  camera: 'Camera',
  gimbal: 'Gimbal',
  payload: 'Payload',
  sensor: 'Sensor',
};

/** Devices on the selected vehicle plus direct devices (not on any vehicle). */
export const devicesFor = (devices: DeviceInfo[], vehicleId: string | undefined) =>
  devices.filter((d) => d.vehicleId === null || d.vehicleId === vehicleId);

export function deviceStats(devices: DeviceInfo[]) {
  const degraded = devices.filter((d) => d.state === 'degraded');
  const plugins = devices.filter((d) => d.plugin);
  const first = degraded[0];
  const fps = first?.metrics.find((m) => m.id === 'fps');
  return {
    total: devices.length,
    available: devices.filter((d) => d.state === 'available').length,
    degraded: degraded.length,
    degradedMeta: first ? `${first.name}${fps ? ` · ${fps.value} ${fps.unit}` : ''}` : 'none',
    plugins: plugins.length,
    pluginMeta: plugins.map((p) => p.name).join(' · ') || 'none',
  };
}

/* ---------------------------------------------------------- Link editor */

/** Editor form for an existing link, or the defaults for a new UDP link (VEH-03). */
export function linkConfigOf(l: LinkInfo | null, links: LinkInfo[]): LinkConfig {
  if (!l) {
    // Next free port above the UDP links already configured.
    const used = links.flatMap((x) => {
      const m = /:(\d+)$/.exec(x.address);
      return m ? [Number(m[1])] : [];
    });
    const port = Math.max(14549, ...used) + 1;
    return {
      id: null,
      kind: 'udp',
      name: `UDP ${port}`,
      address: '0.0.0.0',
      port,
      baud: null,
      protocol: 'mavlink2',
      autoConnect: true,
      forward: false,
    };
  }
  const net = /^(udp|tcp):\/\/(.+):(\d+)$/.exec(l.address);
  const serial = /^(\S+) · (\d+)/.exec(l.address);
  return {
    id: l.id,
    kind: l.kind,
    name: l.name,
    address: net?.[2] ?? serial?.[1] ?? l.address,
    port: net ? Number(net[3]) : null,
    baud: serial ? Number(serial[2]) : null,
    protocol: 'mavlink2',
    autoConnect: l.autoConnect,
    forward: false,
  };
}

/** Switching transport keeps the name and sensible defaults for the new kind. */
export function withKind(c: LinkConfig, kind: LinkConfig['kind']): LinkConfig {
  if (kind === c.kind) return c;
  if (kind === 'serial') return { ...c, kind, address: '/dev/ttyUSB0', port: null, baud: 57600 };
  return {
    ...c,
    kind,
    address: kind === 'tcp' ? '127.0.0.1' : '0.0.0.0',
    port: c.port ?? (kind === 'tcp' ? 5760 : 14550),
    baud: null,
  };
}

export function linkConfigError(c: LinkConfig): string | undefined {
  if (!c.name.trim()) return 'Give the link a name';
  if (!c.address.trim()) return c.kind === 'serial' ? 'Choose a serial device' : 'Enter an address';
  if (c.kind !== 'serial' && (c.port === null || c.port < 1 || c.port > 65535))
    return 'Port must be 1 – 65535';
  return undefined;
}

/* ------------------------------------------------------ Identify wizard */

/** Categories offered when identifying a vehicle (VEH-05), in Figma grid order. */
export const WIZARD_CATEGORIES = [
  { value: 'fixed-wing', label: 'Fixed-wing' },
  { value: 'multirotor', label: 'Multirotor' },
  { value: 'helicopter', label: 'Helicopter' },
  { value: 'vtol', label: 'VTOL' },
  { value: 'airship', label: 'Airship' },
  { value: 'glider', label: 'Glider' },
  { value: 'ugv-wheeled', label: 'Wheeled UGV' },
  { value: 'ugv-tracked', label: 'Tracked UGV' },
  { value: 'surface-vessel', label: 'Surface vessel' },
  { value: 'submarine', label: 'Submarine' },
  { value: 'rov', label: 'ROV' },
  { value: 'generic', label: 'Other / custom' },
] as const;
export type WizardCategory = (typeof WIZARD_CATEGORIES)[number]['value'];

/** MAVLink MAV_TYPE → suggested category and the heartbeat's own name for it. */
export function suggestCategory(mavType: number): { category: WizardCategory; name: string } {
  if (mavType === 1) return { category: 'fixed-wing', name: 'Fixed wing' };
  if ([2, 3, 13, 14, 15, 29, 35].includes(mavType))
    return { category: 'multirotor', name: 'Multirotor' };
  if (mavType === 4) return { category: 'helicopter', name: 'Helicopter' };
  if (mavType === 7) return { category: 'airship', name: 'Airship' };
  if (mavType === 10) return { category: 'ugv-wheeled', name: 'Ground rover' };
  if (mavType === 11) return { category: 'surface-vessel', name: 'Surface boat' };
  if (mavType === 12) return { category: 'rov', name: 'Submarine' };
  if (mavType >= 19 && mavType <= 25) return { category: 'vtol', name: 'VTOL' };
  return { category: 'generic', name: 'Generic' };
}
