import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './window';

/**
 * Workspace layout persistence (D-82): one JSON blob per workspace × vehicle
 * profile in SQLite. Outside Tauri (web/Playwright build) an in-memory map stands in.
 */
const memory = new Map<string, string>();
const key = (workspace: string, profile: string) => `${workspace}\u0000${profile}`;

export async function loadLayout(workspace: string, profile: string): Promise<string | null> {
  if (!isTauri()) return memory.get(key(workspace, profile)) ?? null;
  return invoke<string | null>('layout_load', { workspace, profile });
}

export async function saveLayout(workspace: string, profile: string, state: string): Promise<void> {
  if (!isTauri()) {
    memory.set(key(workspace, profile), state);
    return;
  }
  await invoke('layout_save', { workspace, profile, state });
}

export async function resetLayout(workspace: string, profile: string): Promise<void> {
  if (!isTauri()) {
    memory.delete(key(workspace, profile));
    return;
  }
  await invoke('layout_reset', { workspace, profile });
}
