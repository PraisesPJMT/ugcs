import type { PluginInfo } from '@/services/types';

export function pluginStats(plugins: PluginInfo[]) {
  const faulty = plugins.filter((p) => p.state === 'degraded');
  return {
    installed: plugins.length,
    enabled: plugins.filter((p) => p.enabled).length,
    updates: plugins.filter((p) => p.update).length,
    newPermissions: plugins.reduce(
      (n, p) => n + (p.update?.permissions.filter((x) => x.isNew).length ?? 0),
      0,
    ),
    permissions: plugins.reduce((n, p) => n + p.granted.length, 0),
    faults: faulty.length,
    faultNames: faulty.map((p) => p.name).join(' · '),
  };
}

/** "4:12" (hours:minutes). */
export function uptime(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}
