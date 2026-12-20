import { mergeSettings, settingsBackend, type AppSettings } from '@/services/settings';
import { useSettingsStore } from '@/state/settings';
import { applyDensity, applyTheme } from '@/ui/tokens/theme';

const SAVE_DELAY_MS = 400;

const DARK_QUERY = '(prefers-color-scheme: dark)';
const systemTheme = () => (window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light');

/** Theme and density follow settings; "system"/"auto" read the platform. */
export function applyAppearance(g: AppSettings['general']) {
  applyTheme(g.theme === 'system' ? systemTheme() : g.theme);
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  applyDensity(g.density === 'auto' ? (coarse ? 'comfortable' : 'compact') : g.density);
}

let started = false;

/**
 * Loads settings once per window, applies appearance and saves changes.
 * `?theme=` / `?density=` (tests) win over the saved values.
 */
export async function startSettings(): Promise<void> {
  if (started) return;
  started = true;
  const q = new URLSearchParams(window.location.search);
  // "Match system" is the default: take the OS theme before settings load so
  // a dark desktop does not flash the light theme.
  if (!q.get('theme')) applyTheme(systemTheme());
  const s = await settingsBackend().load();
  const theme = q.get('theme');
  const density = q.get('density');
  if (theme === 'light' || theme === 'dark') s.general.theme = theme;
  if (density === 'compact' || density === 'comfortable') s.general.density = density;
  useSettingsStore.getState().replace(s);
  applyAppearance(s.general);
  // Follow the OS switching light/dark while running.
  window.matchMedia?.(DARK_QUERY).addEventListener('change', () => {
    const g = useSettingsStore.getState().settings.general;
    if (g.theme === 'system') applyAppearance(g);
  });
  let timer: number | undefined;
  // JSON last saved or received: an echo of it is not a change.
  let last = JSON.stringify(s);
  let remote = false;
  useSettingsStore.subscribe((now, before) => {
    if (now.settings === before.settings) return;
    if (now.settings.general !== before.settings.general) applyAppearance(now.settings.general);
    if (remote) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      last = JSON.stringify(now.settings);
      void settingsBackend().save(now.settings);
    }, SAVE_DELAY_MS);
  });
  // Every window follows changes saved in another (logo, theme, units…).
  await settingsBackend().onChanged((json) => {
    if (json === last) return;
    last = json;
    remote = true;
    useSettingsStore.getState().replace(mergeSettings(JSON.parse(json) as Partial<AppSettings>));
    remote = false;
  });
}
