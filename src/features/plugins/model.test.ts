import { describe, expect, it } from 'vitest';
import catalogue from '../../../src-tauri/sim/plugins.json';
import { updated } from '@/services/plugins';
import type { PluginInfo } from '@/services/types';
import { pluginStats, uptime } from './model';

const plugins = catalogue as PluginInfo[];

describe('plugins', () => {
  it('summarises installed, updates, permissions and faults', () => {
    expect(pluginStats(plugins)).toEqual({
      installed: 6,
      enabled: 5,
      updates: 2,
      newPermissions: 1,
      permissions: 13,
      faults: 1,
      faultNames: 'Sonar view',
    });
  });

  it('an update grants only the ticked permissions', () => {
    const gas = plugins.find((p) => p.id === 'gas');
    if (!gas) throw new Error('no gas plugin');
    const next = updated(gas, ['telemetry', 'files']);
    expect(next.version).toBe('1.2.0');
    expect(next.update).toBeUndefined();
    expect(next.state).toBe('available');
    expect(next.granted.map((g) => g.id)).toEqual(['telemetry', 'files']);
    expect(next.granted[0]).not.toHaveProperty('isNew');
  });

  it('formats uptime as h:mm', () => {
    expect(uptime(15120)).toBe('4:12');
    expect(uptime(412)).toBe('0:06');
  });
});
