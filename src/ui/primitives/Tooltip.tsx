import { useCallback, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../cx';
import styles from './Tooltip.module.css';

const DELAY_MS = 500;
const GAP = 8;

export interface TooltipProps {
  label: string;
  shortcut?: string | undefined;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  children: ReactElement;
}

/**
 * Figma: Tooltip 8:383. 500 ms delay; shows on hover and keyboard focus;
 * never the only place essential information lives.
 */
export function Tooltip({ label, shortcut, placement = 'bottom', children }: TooltipProps) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const show = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const x =
        placement === 'left'
          ? r.left - GAP
          : placement === 'right'
            ? r.right + GAP
            : r.left + r.width / 2;
      const y =
        placement === 'top'
          ? r.top - GAP
          : placement === 'bottom'
            ? r.bottom + GAP
            : r.top + r.height / 2;
      setPos({ x, y });
    }, DELAY_MS);
  }, [placement]);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setPos(null);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const transform = {
    top: 'translate(-50%, -100%)',
    bottom: 'translate(-50%, 0)',
    left: 'translate(-100%, -50%)',
    right: 'translate(0, -50%)',
  }[placement];

  return (
    <span
      ref={anchor}
      className={styles.anchor}
      aria-describedby={pos ? id : undefined}
      onPointerEnter={show}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={show}
      onBlur={hide}
      onKeyDown={(e) => e.key === 'Escape' && hide()}
    >
      {children}
      {pos &&
        createPortal(
          <span
            id={id}
            role="tooltip"
            className={styles.tooltip}
            style={{ left: pos.x, top: pos.y, transform }}
          >
            <span className="ugcs-type-body-dense">{label}</span>
            {shortcut && <kbd className={cx(styles.key, 'ugcs-type-readout-xs')}>{shortcut}</kbd>}
          </span>,
          document.body,
        )}
    </span>
  );
}
