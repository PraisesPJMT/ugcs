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

/** A logo the operator picked, or why it cannot be used. */
export type PickedImage = { dataUrl: string } | { error: string } | null;

const MAX_LOGO_BYTES = 1024 * 1024;

/**
 * Asks for a logo image (SVG or PNG), checks it is square and at least
 * 128 px, and returns it as a data URL (stored with the settings, so every
 * window and the next launch show it). Resolves null when cancelled.
 */
export function pickLogoImage(): Promise<PickedImage> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/svg+xml,image/png,.svg,.png';
    input.addEventListener('cancel', () => resolve(null));
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const svg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
      if (!svg && file.type !== 'image/png' && !file.name.toLowerCase().endsWith('.png'))
        return resolve({ error: 'Choose an SVG or PNG file.' });
      if (file.size > MAX_LOGO_BYTES) return resolve({ error: 'The file is larger than 1 MB.' });
      const reader = new FileReader();
      reader.onerror = () => resolve({ error: 'The file could not be read.' });
      reader.onload = () => {
        const raw = String(reader.result);
        // Some SVG files have no type set: label them so the image decodes.
        const dataUrl = svg ? raw.replace(/^data:[^;,]*/, 'data:image/svg+xml') : raw;
        const img = new Image();
        img.onerror = () => resolve({ error: 'The image could not be opened.' });
        img.onload = () => {
          const { naturalWidth: w, naturalHeight: h } = img;
          // SVGs scale; only their proportions matter (0 = no intrinsic size).
          if (w && h && Math.abs(w - h) > Math.max(w, h) * 0.02)
            return resolve({ error: `The logo must be square (this one is ${w} × ${h} px).` });
          if (!svg && w < 128)
            return resolve({ error: `The logo must be at least 128 px (this one is ${w} px).` });
          resolve({ dataUrl });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  });
}
