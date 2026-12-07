import { getCurrentWindow } from '@tauri-apps/api/window';

/** True when running inside a Tauri webview (false in the plain Vite/Playwright build). */
export const isTauri = (): boolean => '__TAURI_INTERNALS__' in window;

export const windowControls = {
  minimize: () => (isTauri() ? getCurrentWindow().minimize() : Promise.resolve()),
  toggleMaximize: () => (isTauri() ? getCurrentWindow().toggleMaximize() : Promise.resolve()),
  close: () => (isTauri() ? getCurrentWindow().close() : Promise.resolve()),
};
