import { create } from 'zustand';

/** Telemetry domain store. Shape is filled in when the telemetry feature is built. */
export type TelemetryState = Record<string, never>;

export const useTelemetryStore = create<TelemetryState>()(() => ({}));
