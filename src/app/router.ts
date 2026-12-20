import { useSyncExternalStore } from 'react';

/**
 * Hash routes. Each native window loads the same bundle at a different hash:
 *   main window     → #/ (and #/plan, #/vehicles, …)
 *   payload window  → #/payload
 *   video windows   → #/video/<feedId>   (Tauri label `video-<feedId>`)
 *   map window      → #/map              (Tauri label `map`)
 */
export type Route =
  | { kind: 'main'; section: string; sub?: string; detail?: string }
  | { kind: 'payload' }
  | { kind: 'video'; feedId: string }
  | { kind: 'kitchen-sink' }
  | { kind: 'map' };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [head, arg, extra] = parts;
  if (head === 'payload') return { kind: 'payload' };
  if (head === 'video' && arg) return { kind: 'video', feedId: decodeURIComponent(arg) };
  if (head === 'kitchen-sink') return { kind: 'kitchen-sink' };
  if (head === 'map') return { kind: 'map' };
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

/** Returns false to stop a navigation (it then asks the operator and retries with `force`). */
type NavigationGuard = (path: string) => boolean;
let guard: NavigationGuard | null = null;

/** Plan installs a guard while it has unsaved changes (DLG-05). */
export function setNavigationGuard(g: NavigationGuard | null): void {
  guard = g;
}

export function navigate(path: string, opts: { force?: boolean } = {}): void {
  const target = path.startsWith('/') ? path : `/${path}`;
  if (!opts.force && guard && !guard(target)) return;
  window.location.hash = target;
}
