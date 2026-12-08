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

/** A logo the operator picked (with an advisory note), or why it cannot be used. */
export type PickedImage = { dataUrl: string; note?: string } | { error: string } | null;

const MAX_SVG_BYTES = 1024 * 1024;
const MAX_RASTER_BYTES = 25 * 1024 * 1024;
/** Raster logos are stored at most this size (the title bar shows 28 px). */
const LOGO_PX = 256;

const readDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });

const decode = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode'));
    img.src = src;
  });

/** Scales a raster image down to fit LOGO_PX (keeps proportions) as PNG. */
function shrink(img: HTMLImageElement): string | null {
  const k = Math.min(1, LOGO_PX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/**
 * Asks for a logo image (SVG, PNG, JPG or WebP) and returns it as a data URL
 * stored with the settings, so every window and the next launch show it.
 * Raster images are scaled to 256 px; logos that are not square or are small
 * are still used, with a note (they are fitted into the square slot).
 * Resolves null when cancelled.
 */
export async function pickLogoImage(): Promise<PickedImage> {
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/svg+xml,image/png,image/jpeg,image/webp,.svg,.png,.jpg,.jpeg,.webp';
    // In the document while choosing: WebKit (Linux, macOS) is more reliable then.
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = (f: File | null) => {
      input.remove();
      resolve(f);
    };
    input.addEventListener('change', () => done(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => done(null));
    input.click();
  });
  if (!file) return null;
  const name = file.name.toLowerCase();
  const svg = file.type === 'image/svg+xml' || name.endsWith('.svg');
  const raster = /^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/.test(name);
  if (!svg && !raster) return { error: 'Choose an SVG, PNG, JPG or WebP image.' };
  if (file.size > (svg ? MAX_SVG_BYTES : MAX_RASTER_BYTES))
    return { error: `The file is larger than ${svg ? '1' : '25'} MB.` };
  let raw: string;
  let img: HTMLImageElement;
  try {
    raw = await readDataUrl(file);
    // Files without a type still decode once labelled.
    if (svg) raw = raw.replace(/^data:[^;,]*/, 'data:image/svg+xml');
    img = await decode(raw);
  } catch {
    return { error: 'The image could not be opened. Try exporting it again as PNG.' };
  }
  const { naturalWidth: w, naturalHeight: h } = img;
  const notes: string[] = [];
  if (w && h && Math.abs(w - h) > Math.max(w, h) * 0.02)
    notes.push(`It is ${w} × ${h} px, not square, so it is fitted into the square slot.`);
  if (!svg && Math.max(w, h) < 128)
    notes.push(`At ${w} px it may look soft; 128 px or more is best.`);
  const dataUrl = svg ? raw : shrink(img);
  if (!dataUrl) return { error: 'The image could not be prepared.' };
  return notes.length ? { dataUrl, note: notes.join(' ') } : { dataUrl };
}
