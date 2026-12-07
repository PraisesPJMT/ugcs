import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Window, getCurrentWindow } from '@tauri-apps/api/window';

/** True when running inside a Tauri webview (false in the plain Vite/Playwright build). */
export const isTauri = (): boolean => '__TAURI_INTERNALS__' in window;

export const windowControls = {
  minimize: () => (isTauri() ? getCurrentWindow().minimize() : Promise.resolve()),
  toggleMaximize: () => (isTauri() ? getCurrentWindow().toggleMaximize() : Promise.resolve()),
  close: () => (isTauri() ? getCurrentWindow().close() : Promise.resolve()),
  setAlwaysOnTop: (on: boolean) =>
    isTauri() ? getCurrentWindow().setAlwaysOnTop(on) : Promise.resolve(),
  /** Quits UGCS (every window). The main window asks first while armed (DLG-08). */
  quit: () => (isTauri() ? invoke('app_quit') : Promise.resolve()),
};

/** The OS asked to close the main window (Alt+F4, taskbar): it decides (DLG-08). */
export function onCloseRequested(cb: () => void): Promise<() => void> {
  return isTauri() ? listen('close-requested', cb) : Promise.resolve(() => undefined);
}

/**
 * Detached map window (Operate "Detach map", payload mini-map). The web build
 * opens the map route in a new browser tab.
 */
export const mapWindow = {
  open: (): Promise<void> => {
    if (isTauri()) return invoke('map_window_open');
    window.open(`${window.location.pathname}${window.location.search}#/map`, 'ugcs-map');
    return Promise.resolve();
  },
  close: (): Promise<void> => (isTauri() ? invoke('map_window_close') : Promise.resolve()),
  onChange: async (cb: (open: boolean) => void): Promise<() => void> => {
    if (!isTauri()) return () => undefined;
    const a = await listen('map-window-opened', () => cb(true));
    const b = await listen('map-window-closed', () => cb(false));
    return () => {
      a();
      b();
    };
  },
};

/**
 * Shows and focuses another native window by label (e.g. the payload window
 * from the main rail). Returns false in the web build, where there is none.
 */
export async function focusWindow(label: string): Promise<boolean> {
  if (!isTauri()) return false;
  const w = await Window.getByLabel(label);
  if (!w) return false;
  await w.show();
  await w.unminimize();
  await w.setFocus();
  return true;
}
