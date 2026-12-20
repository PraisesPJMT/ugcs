import type { KeyboardEvent } from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import { useHold } from './useHold';
import { ariaCombo, useHotkeyHold } from './useHotkeyHold';
import styles from './Confirm.module.css';

export interface HoldButtonProps {
  /** Must name the action and the vehicle, e.g. "Hold to RTL Survey-01". */
  children: string;
  onConfirm: () => void;
  disabled?: boolean;
  durationMs?: number;
  /** Keyboard hold, e.g. "Ctrl+R" (GLB-14): holding the combo holds the button. */
  hotkey?: string | undefined;
}

const R = 6;
const C = 2 * Math.PI * R;

/**
 * Figma: Button/Critical command 3:161 — critical risk class (D-45).
 * Hold 1.5 s (pointer, Space or Enter) to confirm; ring and fill show progress.
 */
export function HoldButton({ children, onConfirm, disabled, durationMs, hotkey }: HoldButtonProps) {
  const { progress, confirmed, holding, begin, cancel } = useHold(onConfirm, durationMs, disabled);
  useHotkeyHold(hotkey, begin, cancel, disabled);
  const onKey = (e: KeyboardEvent, down: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (down && !e.repeat) begin();
    if (!down) cancel();
  };
  return (
    <button
      type="button"
      disabled={disabled}
      className={cx(styles.hold, confirmed && styles.confirmed)}
      style={{ '--progress': progress } as React.CSSProperties}
      aria-label={`${children}. Press and hold to confirm.`}
      aria-pressed={holding}
      aria-keyshortcuts={hotkey ? ariaCombo(hotkey) : undefined}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        begin();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => onKey(e, true)}
      onKeyUp={(e) => onKey(e, false)}
      onBlur={cancel}
    >
      {holding && <span className={styles.progress} aria-hidden />}
      {confirmed ? (
        <Icon name="check" />
      ) : (
        <svg className={styles.ring} width={14} height={14} viewBox="0 0 14 14" aria-hidden>
          <circle
            cx={7}
            cy={7}
            r={R}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeDasharray={C}
            strokeDashoffset={holding ? C * (1 - progress) : 0}
            transform="rotate(-90 7 7)"
          />
        </svg>
      )}
      <span className={styles.label}>{children}</span>
    </button>
  );
}
