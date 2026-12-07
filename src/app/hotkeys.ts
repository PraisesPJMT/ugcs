/** Shared keyboard-shortcut helpers (GLB-14). */

/** True when a single-key shortcut must not fire: typing, or a control that uses the key. */
export function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  return (
    el.isContentEditable ||
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT'
  );
}

/** Plain key with no modifiers (Shift allowed for "?"). */
export const plain = (e: KeyboardEvent) => !e.ctrlKey && !e.metaKey && !e.altKey;

/** Ctrl/⌘ + Shift + key code. */
export const ctrlShift = (e: KeyboardEvent, code: string) =>
  (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === code;

/** Map-level requests from shortcuts and the control bar (the map owns its camera). */
export type MapRequest = 'follow' | 'home' | 'goto';
export const MAP_REQUEST = 'ugcs:map-request';
export const requestMap = (r: MapRequest) =>
  window.dispatchEvent(new CustomEvent<MapRequest>(MAP_REQUEST, { detail: r }));
