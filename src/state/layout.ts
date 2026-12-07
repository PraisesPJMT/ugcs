import { create } from 'zustand';
import { loadLayout, resetLayout, saveLayout } from '@/services/layout';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface VideoWindowLayout {
  /** Last-used bounds keyed by display id. */
  bounds: Record<string, Rect>;
  alwaysOnTop: boolean;
}

/** The persisted slice (D-82). Everything sizes-related lives here. */
export interface LayoutSlice {
  /** PFD uniform scale, 0.8–1.6. */
  pfdScale: number;
  /** Flight data panel; h = null follows the PFD height. */
  flightData: { w: number; h: number | null };
  /** Payload window splitter: controls column width (360–560). */
  payloadControlsWidth: number;
  videoWindows: Record<string, VideoWindowLayout>;
}

export const DEFAULT_LAYOUT: LayoutSlice = {
  pfdScale: 1,
  flightData: { w: 172, h: null },
  payloadControlsWidth: 440,
  videoWindows: {},
};

interface LayoutState extends LayoutSlice {
  workspace: string;
  profile: string;
  /** Loads the saved layout for a workspace × vehicle profile (defaults if none). */
  load: (workspace: string, profile: string) => Promise<void>;
  setPfdScale: (scale: number) => void;
  setFlightData: (size: { w: number; h: number | null }) => void;
  setPayloadControlsWidth: (w: number) => void;
  setVideoWindow: (feedId: string, patch: Partial<VideoWindowLayout>) => void;
  /** "Reset layout": restores defaults and forgets the saved layout. */
  reset: () => Promise<void>;
}

const slice = (s: LayoutSlice): LayoutSlice => ({
  pfdScale: s.pfdScale,
  flightData: s.flightData,
  payloadControlsWidth: s.payloadControlsWidth,
  videoWindows: s.videoWindows,
});

/**
 * Profile defaults: profiles whose flight data leads with longer readings
 * (km distances, "Idle · locked") start with a wider panel.
 */
export function defaultLayoutFor(profile: string): LayoutSlice {
  const wide = ['ugv', 'fixed-wing', 'vtol', 'rov', 'surface'].includes(profile);
  return wide ? { ...DEFAULT_LAYOUT, flightData: { w: 184, h: null } } : DEFAULT_LAYOUT;
}

function parse(json: string | null, profile: string): LayoutSlice {
  const base = defaultLayoutFor(profile);
  if (!json) return base;
  try {
    return { ...base, ...(JSON.parse(json) as Partial<LayoutSlice>) };
  } catch {
    return base;
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

export const useLayoutStore = create<LayoutState>()((set, get) => {
  /** Applies a change and persists it (debounced) for the current workspace × profile. */
  const commit = (patch: Partial<LayoutSlice>) => {
    set(patch);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const s = get();
      void saveLayout(s.workspace, s.profile, JSON.stringify(slice(s)));
    }, 250);
  };
  return {
    ...DEFAULT_LAYOUT,
    workspace: 'operate',
    profile: 'default',
    load: async (workspace, profile) => {
      set({ workspace, profile });
      const saved = parse(await loadLayout(workspace, profile), profile);
      if (get().workspace === workspace && get().profile === profile) set(saved);
    },
    setPfdScale: (pfdScale) => commit({ pfdScale }),
    setFlightData: (flightData) => commit({ flightData }),
    setPayloadControlsWidth: (payloadControlsWidth) => commit({ payloadControlsWidth }),
    setVideoWindow: (feedId, patch) => {
      const prev = get().videoWindows[feedId] ?? { bounds: {}, alwaysOnTop: false };
      commit({ videoWindows: { ...get().videoWindows, [feedId]: { ...prev, ...patch } } });
    },
    reset: async () => {
      clearTimeout(saveTimer);
      set(defaultLayoutFor(get().profile));
      const s = get();
      await resetLayout(s.workspace, s.profile);
    },
  };
});
