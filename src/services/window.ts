import { Window, getCurrentWindow } from '@tauri-apps/api/window';

/** True when running inside a Tauri webview (false in the plain Vite/Playwright build). */
export const isTauri = (): boolean => '__TAURI_INTERNALS__' in window;

export const windowControls = {
  minimize: () => (isTauri() ? getCurrentWindow().minimize() : Promise.resolve()),
  toggleMaximize: () => (isTauri() ? getCurrentWindow().toggleMaximize() : Promise.resolve()),
  close: () => (isTauri() ? getCurrentWindow().close() : Promise.resolve()),
  setAlwaysOnTop: (on: boolean) =>
    isTauri() ? getCurrentWindow().setAlwaysOnTop(on) : Promise.resolve(),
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
