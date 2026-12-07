import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import { useInteractionStore } from '@/state/interaction';
import { useHold } from './useHold';
import { useHotkeyHold } from './useHotkeyHold';
import styles from './Confirm.module.css';

const TRAVEL = 232 - 4; // thumb x from 4 → 232 inside the 280 px track (Figma)

export interface SlideToConfirmProps {
  label: string;
  sentLabel: string;
  onConfirm: () => void;
  /** Keyboard hold that slides the thumb, e.g. "Ctrl+Shift+E" (GLB-14). */
  hotkey?: string | undefined;
}

/**
 * Figma: Control/Slide to confirm 3:178 — emergency risk class (D-45, D-55).
 * Drag the thumb to the end, or hold Space for 1.5 s.
 */
export function SlideToConfirm({ label, sentLabel, onConfirm, hotkey }: SlideToConfirmProps) {
  const [x, setX] = useState(0);
  const [sent, setSent] = useState(false);
  const [dragStart, setDragStart] = useState<number | null>(null);
  const { beginHold, endHold } = useInteractionStore.getState();
  const hold = useHold(() => {
    setSent(true);
    onConfirm();
  });
  useHotkeyHold(hotkey, hold.begin, hold.cancel, sent);
  const offset = sent ? TRAVEL : dragStart !== null ? x : hold.progress * TRAVEL;

  const onDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (sent) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart(e.clientX);
    beginHold();
  };
  const onMove = (e: PointerEvent) => {
    if (dragStart === null) return;
    setX(Math.max(0, Math.min(TRAVEL, e.clientX - dragStart)));
  };
  const onUp = () => {
    if (dragStart === null) return;
    setDragStart(null);
    endHold();
    if (x >= TRAVEL - 2) {
      setSent(true);
      onConfirm();
    }
    setX(0);
  };
  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (e.key !== ' ') return;
    e.preventDefault();
    if (down && !e.repeat) hold.begin();
    if (!down) hold.cancel();
  };

  return (
    <div
      className={cx(styles.slide, sent && styles.sent)}
      role="button"
      tabIndex={0}
      aria-label={sent ? sentLabel : `${label}. Slide or hold Space to confirm.`}
      onKeyDown={(e) => onKey(e, true)}
      onKeyUp={(e) => onKey(e, false)}
      onBlur={hold.cancel}
    >
      {!sent && offset > 0 && (
        <span className={styles.track} style={{ width: offset + 44 + 4 }} aria-hidden />
      )}
      <span className={cx(styles.slideLabel, styles.label)}>{sent ? sentLabel : label}</span>
      <span
        className={styles.thumb}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        aria-hidden
      >
        <Icon name={sent ? 'check' : 'chevron-right'} />
      </span>
    </div>
  );
}
