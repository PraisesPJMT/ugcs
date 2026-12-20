import type { PointerEventHandler, MouseEventHandler } from 'react';
import { cx } from '@/ui/cx';
import styles from './Resize.module.css';

export type ResizeOrientation = 'edge-x' | 'edge-y' | 'corner';

export interface ResizeHandleProps {
  /** edge-x = right edge (ew), edge-y = top edge (ns), corner = top-right (nesw). */
  orientation: ResizeOrientation;
  active?: boolean | undefined;
  disabled?: boolean | undefined;
  onPointerDown?: PointerEventHandler<HTMLDivElement> | undefined;
  onPointerMove?: PointerEventHandler<HTMLDivElement> | undefined;
  onPointerUp?: PointerEventHandler<HTMLDivElement> | undefined;
  onLostPointerCapture?: PointerEventHandler<HTMLDivElement> | undefined;
  onDoubleClick?: MouseEventHandler<HTMLDivElement> | undefined;
}

const CORNER_DOTS = [
  [11, 3],
  [7, 7],
  [11, 7],
  [3, 11],
  [7, 11],
  [11, 11],
] as const;

/**
 * Panel/Resize handle (Figma 114:1283). 8 px hit area straddling the edge (16 px
 * at corners); 4 × 24 grip idle, 2 px accent rail on hover, pressed rail while active.
 * Pointer-only: keyboard resizing is on the focused panel (Alt + arrows).
 */
export function ResizeHandle({ orientation, active, disabled, ...handlers }: ResizeHandleProps) {
  const cls =
    orientation === 'edge-x'
      ? styles.edgeX
      : orientation === 'edge-y'
        ? styles.edgeY
        : styles.corner;
  return (
    <div
      aria-hidden
      data-orientation={orientation}
      className={cx(styles.handle, cls, active && styles.active, disabled && styles.disabled)}
      {...(disabled ? {} : handlers)}
    >
      {orientation === 'corner' ? (
        <>
          {CORNER_DOTS.map(([x, y]) => (
            <span key={`${x}-${y}`} className={styles.dot} style={{ left: x, top: y }} />
          ))}
          <span className={cx(styles.rail, styles.railTop)} />
          <span className={cx(styles.rail, styles.railSide)} />
        </>
      ) : (
        <>
          <span className={styles.rail} />
          <span className={styles.grip} />
        </>
      )}
    </div>
  );
}

/** Panel/Size readout (Figma 114:1284): "PFD  135 % · 837 × 373". */
export function SizeReadout({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={cx(styles.readout, className)}>
      <span className="ugcs-type-label-micro">{label}</span>
      <span className="ugcs-type-readout-xs">{value}</span>
    </div>
  );
}
