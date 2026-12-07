import type { StatusSegment } from '@/ui/shell';
import { dist, utc } from '@/features/operate/format';
import type { Alert, Telemetry } from '@/services/types';
import { activeAlerts } from '@/state/alerts';

/** Status-bar segments shared by the main and payload windows. */
const RANK = { advisory: 0, caution: 1, warning: 2, critical: 3 } as const;

export function statusSegments(
  t: Telemetry | undefined,
  alerts: Alert[],
  wp: string | null,
): { left: StatusSegment[]; right: StatusSegment[] } {
  if (!t) return { left: [], right: [] };
  const lost = t.link.state === 'lost';
  const active = activeAlerts(alerts);
  const battery = active
    .filter((a) => a.source === 'Battery')
    .sort((a, b) => RANK[b.level] - RANK[a.level])[0];
  const left: StatusSegment[] = [
    lost
      ? {
          key: 'link',
          label: 'Link',
          value: `LOST ${Math.round(t.link.lostForS)} s`,
          state: 'critical',
        }
      : { key: 'link', label: 'Link', value: `${t.link.qualityPct}% · ${t.link.latencyMs} ms` },
    { key: 'mode', label: 'Mode', value: t.modeShort },
    { key: 'armed', label: 'Armed', value: t.armed ? 'Yes' : 'No' },
  ];
  const x = t.extra ?? {};
  if (t.battery) {
    const second = x.fuel ? `fuel ${Math.round(x.fuel.pct)}%` : `${t.battery.voltage.toFixed(1)} V`;
    left.push({
      key: 'power',
      label: 'Power',
      value: `${Math.round(t.battery.pct)}% · ${second}`,
      ...(battery
        ? {
            state:
              battery.level === 'caution' || battery.level === 'advisory' ? 'caution' : 'critical',
          }
        : {}),
    });
  }
  if (t.gnss) {
    left.push({
      key: 'gnss',
      label: 'GNSS',
      value: `${t.gnss.fix.startsWith('RTK') ? 'RTK' : t.gnss.fix} · ${t.gnss.sats}`,
    });
    left.push({ key: 'home', label: 'Home', value: dist(t.home.distM) });
  } else if (x.local) {
    left.push({ key: 'position', label: 'Position', value: 'DVL · local' });
  }
  if (x.tether)
    left.push({ key: 'tether', label: 'Tether', value: `${Math.round(x.tether.paidOutM)} m` });
  if (t.depth !== null)
    left.push({ key: 'depth', label: 'Depth', value: `${t.depth.toFixed(1)} m` });
  if (wp) left.push({ key: 'wp', label: 'WP', value: wp });
  // Acknowledged alerts stay counted until their condition clears.
  const counted = [...alerts]
    .filter((a) => a.level !== 'advisory' && a.vehicleId === t.vehicleId)
    .sort((a, b) => RANK[b.level] - RANK[a.level]);
  const right: StatusSegment[] = [];
  if (counted.length) {
    const lvl = counted[0]?.level ?? 'caution';
    const n = counted.filter((a) => a.level === lvl).length;
    right.push({
      key: 'alerts',
      label: 'Alerts',
      value: `${n} ${lvl}`,
      state: lvl === 'advisory' ? 'normal' : lvl,
    });
  }
  right.push({ key: 'utc', label: 'UTC', value: utc(t.time) });
  return { left, right };
}

/** Status bar while no vehicle is connected (GLB-02). */
export function noVehicleSegments(): { left: StatusSegment[]; right: StatusSegment[] } {
  return {
    left: [{ key: 'link', label: 'Link', value: 'No vehicle' }],
    right: [{ key: 'alerts', label: 'Alerts', value: 'None' }],
  };
}
