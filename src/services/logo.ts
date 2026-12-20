import afitKaduna from '@/assets/logo/afit-kaduna.svg';
import { useSettingsStore } from '@/state/settings';
import { isTauri } from './window';

/**
 * Logo used until the operator picks one (SET-01): the Air Force Institute of
 * Technology, Kaduna crest in the desktop app. The web build is the Figma
 * screenshot target and keeps the UGCS mark.
 */
export const defaultLogo = (): string | null => (isTauri() ? afitKaduna : null);

/** The logo to show: the operator's choice, else the default (null = UGCS mark). */
export const useLogo = (): string | null =>
  useSettingsStore((s) => s.settings.general.logo) ?? defaultLogo();
