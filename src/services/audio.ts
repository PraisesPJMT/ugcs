/**
 * Alert tones (Settings › Alerts & audio, "Test"). Each level has its own
 * pattern so it is recognisable without looking: critical fast and high,
 * advisory a single low tone.
 */
const PATTERN: Record<
  'critical' | 'warning' | 'caution' | 'advisory',
  { hz: number; beeps: number }
> = {
  critical: { hz: 1320, beeps: 4 },
  warning: { hz: 1040, beeps: 3 },
  caution: { hz: 880, beeps: 2 },
  advisory: { hz: 660, beeps: 1 },
};

let ctx: AudioContext | null = null;

export function playAlertTone(level: keyof typeof PATTERN, volumePct: number) {
  const AC = window.AudioContext as typeof AudioContext | undefined;
  if (!AC) return;
  ctx ??= new AC();
  const { hz, beeps } = PATTERN[level];
  const gain = Math.max(0, Math.min(1, volumePct / 100)) * 0.3;
  for (let k = 0; k < beeps; k++) {
    const t = ctx.currentTime + k * 0.18;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = hz;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }
}
