import { invoke } from '@tauri-apps/api/core';
import { useAlertsStore } from '@/state/alerts';
import { isTauri } from './window';

/** Characters Windows (and so every OS) rejects in file names. */
const safe = (name: string) =>
  [...name].map((c) => (c < ' ' || '\\/:*?"<>|'.includes(c) ? '-' : c)).join('');

/**
 * Saves text the operator exports (event log CSV, mission, diagnostics).
 * Desktop: written to the Downloads folder by Rust (webview downloads are not
 * dependable in WebKitGTK/WebView2) and confirmed with a toast. Web build: a
 * browser download.
 */
export function downloadText(filename: string, text: string, mime = 'text/plain') {
  if (isTauri()) {
    void invoke<string>('files_save_text', { name: filename, text }).then(
      (path) =>
        useAlertsStore.getState().pushToast({ level: 'nominal', title: 'Exported', body: path }),
      (e: unknown) =>
        useAlertsStore
          .getState()
          .pushToast({ level: 'advisory', title: 'Export failed', body: String(e) }),
    );
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = safe(filename);
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Asks the operator for a text file (mission, parameters). Resolves null when
 * cancelled. The webview's file chooser works in both builds.
 */
export function pickTextFile(accept: string): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      void file.text().then((text) => resolve({ name: file.name, text }));
    };
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
