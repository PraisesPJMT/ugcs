import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useInteractionStore } from '@/state/interaction';

export const HOLD_MS = 1500;

/** Operator's hold duration (Settings › Alerts & audio, SET-03); 0.8–3.0 s. */
export const HoldDurationContext = createContext(HOLD_MS);

/**
 * Drives a hold gesture: progress 0→1 over `durationMs`, confirming at 1.
 * Releasing early cancels. Registers with the interaction store while active.
 */
export function useHold(onConfirm: () => void, duration?: number, disabled = false) {
  const configured = useContext(HoldDurationContext);
  const durationMs = duration ?? configured;
  const [progress, setProgress] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const start = useRef<number | null>(null);
  const raf = useRef(0);
  const { beginHold, endHold } = useInteractionStore.getState();

  const stop = useCallback(
    (done: boolean) => {
      if (start.current === null) return;
      cancelAnimationFrame(raf.current);
      start.current = null;
      endHold();
      if (!done) setProgress(0);
    },
    [endHold],
  );

  const begin = useCallback(() => {
    if (disabled || confirmed || start.current !== null) return;
    start.current = performance.now();
    beginHold();
    const tick = (now: number) => {
      if (start.current === null) return;
      const p = Math.min(1, (now - start.current) / durationMs);
      setProgress(p);
      if (p >= 1) {
        stop(true);
        setConfirmed(true);
        onConfirm();
      } else {
        raf.current = requestAnimationFrame(tick);
      }
    };
    raf.current = requestAnimationFrame(tick);
  }, [beginHold, confirmed, disabled, durationMs, onConfirm, stop]);

  const cancel = useCallback(() => stop(false), [stop]);
  const reset = useCallback(() => {
    stop(false);
    setConfirmed(false);
    setProgress(0);
  }, [stop]);

  useEffect(() => () => stop(false), [stop]);

  return { progress, confirmed, holding: progress > 0 && !confirmed, begin, cancel, reset };
}
