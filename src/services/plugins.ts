import { invoke } from '@tauri-apps/api/core';
import type { PluginInfo, PluginPermission } from './types';
import catalogue from '../../src-tauri/sim/plugins.json';
import { isTauri } from './window';

/**
 * Plugins (PLG-01/02/03): installed plugins, enable/disable, updates with a
 * permission review, uninstall. Plugins run sandboxed with granted
 * permissions only; their commands still need hold-to-confirm in flight.
 */
export interface PluginsBackend {
  list(): Promise<PluginInfo[]>;
  setEnabled(id: string, on: boolean): Promise<PluginInfo[]>;
  /** Installs the pending update, granting only `grant` (permission ids). */
  installUpdate(id: string, grant: string[]): Promise<PluginInfo[]>;
  uninstall(id: string): Promise<PluginInfo[]>;
}

const tauriPlugins: PluginsBackend = {
  list: () => invoke<PluginInfo[]>('plugins_list'),
  setEnabled: (id, on) => invoke<PluginInfo[]>('plugins_set_enabled', { id, on }),
  installUpdate: (id, grant) => invoke<PluginInfo[]>('plugins_install_update', { id, grant }),
  uninstall: (id) => invoke<PluginInfo[]>('plugins_uninstall', { id }),
};

/** The plugin after its update is installed with the granted permissions. */
export function updated(p: PluginInfo, grant: string[]): PluginInfo {
  if (!p.update) return p;
  const granted = p.update.permissions
    .filter((x) => grant.includes(x.id))
    .map((x): PluginPermission => ({
      id: x.id,
      label: x.label,
      description: x.description,
      risk: x.risk,
      kind: x.kind,
    }));
  return { ...p, version: p.update.version, granted, state: 'available', update: undefined };
}

function webPlugins(): PluginsBackend {
  let plugins = structuredClone(catalogue as PluginInfo[]);
  const later = <T>(v: T, ms = 300) => new Promise<T>((r) => window.setTimeout(() => r(v), ms));
  return {
    list: () => Promise.resolve(plugins),
    setEnabled: (id, on) => {
      plugins = plugins.map((p) => (p.id === id ? { ...p, enabled: on } : p));
      return Promise.resolve(plugins);
    },
    installUpdate: (id, grant) => {
      plugins = plugins.map((p) => (p.id === id ? updated(p, grant) : p));
      return later(plugins, 600);
    },
    uninstall: (id) => {
      plugins = plugins.filter((p) => p.id !== id);
      return later(plugins);
    },
  };
}

let backend: PluginsBackend | null = null;

export function pluginsBackend(): PluginsBackend {
  backend ??= isTauri() ? tauriPlugins : webPlugins();
  return backend;
}
