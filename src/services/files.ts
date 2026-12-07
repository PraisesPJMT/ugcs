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
