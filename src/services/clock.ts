import { isTauri } from './window';

/** Scenario time of the web build and its screenshots (2026-12-07 08:41:06 UTC). */
export const SCENARIO_NOW = Date.UTC(2026, 11, 7, 8, 41, 6);

/** Wall clock in the desktop app; the fixed scenario time in the web build. */
export const clockNow = (): number => (isTauri() ? Date.now() : SCENARIO_NOW);
