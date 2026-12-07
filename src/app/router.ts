import { useSyncExternalStore } from 'react';

/**
 * Hash routes. Each native window loads the same bundle at a different hash:
 *   main window     → #/ (and #/plan, #/vehicles, …)
 *   payload window  → #/payload
 *   video windows   → #/video/<feedId>   (Tauri label `video-<feedId>`)
 */
export type Route =
  | { kind: 'main'; section: string; sub?: string; detail?: string }
  | { kind: 'payload' }
  | { kind: 'video'; feedId: string }
  | { kind: 'kitchen-sink' };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [head, arg, extra] = parts;
  if (head === 'payload') return { kind: 'payload' };
  if (head === 'video' && arg) return { kind: 'video', feedId: decodeURIComponent(arg) };
  if (head === 'kitchen-sink') return { kind: 'kitchen-sink' };
  if (!arg) return { kind: 'main', section: head ?? 'operate' };
  return extra
    ? {
        kind: 'main',
        section: head ?? 'operate',
        sub: decodeURIComponent(arg),
        detail: decodeURIComponent(extra),
      }
    : { kind: 'main', section: head ?? 'operate', sub: decodeURIComponent(arg) };
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseRoute(hash);
}

export function navigate(path: string): void {
  window.location.hash = path.startsWith('/') ? path : `/${path}`;
}
