import { mergeSettings, settingsBackend, type AppSettings } from '@/services/settings';
import { useSettingsStore } from '@/state/settings';
import { applyDensity, applyTheme } from '@/ui/tokens/theme';

const SAVE_DELAY_MS = 400;

/** Theme and density follow settings; "system"/"auto" read the platform. */
export function applyAppearance(g: AppSettings['general']) {
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  applyTheme(g.theme === 'system' ? (dark ? 'dark' : 'light') : g.theme);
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
  const s = await settingsBackend().load();
  const q = new URLSearchParams(window.location.search);
  const theme = q.get('theme');
  const density = q.get('density');
  if (theme === 'light' || theme === 'dark') s.general.theme = theme;
  if (density === 'compact' || density === 'comfortable') s.general.density = density;
  useSettingsStore.getState().replace(s);
  applyAppearance(s.general);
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
