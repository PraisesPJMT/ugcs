import { invoke } from '@tauri-apps/api/core';

/** Typed wrappers over Tauri commands. Components never call invoke() directly. */
export function ping(): Promise<string> {
  return invoke<string>('ping');
}
