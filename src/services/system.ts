import { invoke } from '@tauri-apps/api/core';
import type { SystemInfo } from './types';
import info from '../../src-tauri/sim/system.json';
import { isTauri } from './window';

/** Typed wrappers over Tauri commands. Components never call invoke() directly. */
export function ping(): Promise<string> {
  return invoke<string>('ping');
}

/** Version, platform, codecs, storage and controllers. */
export function getSystemInfo(): Promise<SystemInfo> {
  return isTauri() ? invoke<SystemInfo>('system_info') : Promise.resolve(info as SystemInfo);
}
