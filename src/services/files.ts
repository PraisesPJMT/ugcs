/**
 * Saves text the operator exports (event log CSV, diagnostics snapshot).
 * The webview's download path is used in both builds; a native save dialog
 * can replace it here without touching callers.
 */
export function downloadText(filename: string, text: string, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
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
