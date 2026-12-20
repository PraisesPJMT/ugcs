import { create } from 'zustand';

/**
 * Cross-cutting interaction state. `holds` counts hold/slide-to-confirm gestures
 * in progress; panel resizing is disabled while it is non-zero (D-82).
 */
interface InteractionState {
  holds: number;
  beginHold: () => void;
  endHold: () => void;
  /** Confirmations shown over the main window (DLG-05/07/08/09). */
  leavingTo: string | null;
  switchTo: string | null;
  quitRequested: boolean;
  rebooting: string | null;
  set: (
    patch: Partial<
      Pick<InteractionState, 'leavingTo' | 'switchTo' | 'quitRequested' | 'rebooting'>
    >,
  ) => void;
}

export const useInteractionStore = create<InteractionState>()((set) => ({
  holds: 0,
  beginHold: () => set((s) => ({ holds: s.holds + 1 })),
  endHold: () => set((s) => ({ holds: Math.max(0, s.holds - 1) })),
  leavingTo: null,
  switchTo: null,
  quitRequested: false,
  rebooting: null,
  set: (patch) => set(patch),
}));

export const selectHoldInProgress = (s: InteractionState) => s.holds > 0;
