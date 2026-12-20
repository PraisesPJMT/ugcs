import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cx } from '@/ui/cx';
import { selectHoldInProgress, useInteractionStore } from '@/state/interaction';
import { ResizeHandle, SizeReadout, type ResizeOrientation } from './ResizeHandle';
import styles from './Resize.module.css';

export interface Size {
  w: number;
  h: number;
}

/** Which axis drove the proposal, so scale-locked panels know what to follow. */
export type ResizeAxis = 'x' | 'y' | 'xy';

export interface ResizablePanelProps {
  /** Short name used in the readout and announcements ("PFD", "Flight data"). */
  label: string;
  /** Committed size from the layout store. */
  size: Size;
  defaultSize: Size;
  /** Applies min/max/aspect/snap and the free-area clamp. */
  constrain: (proposed: Size, axis: ResizeAxis) => Size;
  /** Readout text for a size, e.g. "135 % · 837 × 373". */
  readout: (size: Size) => string;
  onCommit: (size: Size) => void;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children: (size: Size) => ReactNode;
}

const AXIS: Record<ResizeOrientation, ResizeAxis> = { 'edge-x': 'x', 'edge-y': 'y', corner: 'xy' };

/**
 * A panel anchored bottom-left that grows from its top edge, right edge or
 * top-right corner (D-82). Pointer capture while dragging, Esc cancels to the
 * size at press, double-click resets, Alt+arrows ±8 px (Alt+Shift ±32) with an
 * ARIA live announcement. Disabled while a hold-to-confirm is in progress.
 */
export function ResizablePanel({
  label,
  size,
  defaultSize,
  constrain,
  readout,
  onCommit,
  className,
  style,
  children,
}: ResizablePanelProps) {
  const holding = useInteractionStore(selectHoldInProgress);
  const [drag, setDrag] = useState<{
    orientation: ResizeOrientation;
    pointerId: number;
    x: number;
    y: number;
    start: Size;
    draft: Size;
  } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const handleEl = useRef<HTMLDivElement | null>(null);

  const shown = drag ? drag.draft : size;
  const announce = useCallback(
    (s: Size) => setAnnouncement(`${label} ${readout(s)}`),
    [label, readout],
  );

  const cancel = useCallback(() => {
    if (!drag) return;
    handleEl.current?.releasePointerCapture?.(drag.pointerId);
    setDrag(null);
    setAnnouncement(`${label} resize cancelled`);
  }, [drag, label]);

  // Esc cancels to the size at press; a hold starting mid-drag also cancels.
  useEffect(() => {
    if (!drag) return undefined;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [drag, cancel]);
  useEffect(() => {
    if (!drag) return undefined;
    return useInteractionStore.subscribe((st) => {
      if (selectHoldInProgress(st)) cancel();
    });
  }, [drag, cancel]);

  const handlers = (orientation: ResizeOrientation) => ({
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || holding) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      handleEl.current = e.currentTarget;
      setDrag({
        orientation,
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        start: size,
        draft: size,
      });
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      const axis = AXIS[drag.orientation];
      const dx = axis === 'y' ? 0 : e.clientX - drag.x;
      // Anchored bottom-left: dragging the top edge up (negative dy) grows the panel.
      const dy = axis === 'x' ? 0 : drag.y - e.clientY;
      const draft = constrain({ w: drag.start.w + dx, h: drag.start.h + dy }, axis);
      setDrag({ ...drag, draft });
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDrag(null);
      if (drag.draft.w !== drag.start.w || drag.draft.h !== drag.start.h) {
        onCommit(drag.draft);
        announce(drag.draft);
      }
    },
    onDoubleClick: () => {
      if (holding) return;
      const s = constrain(defaultSize, 'xy');
      onCommit(s);
      announce(s);
    },
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!e.altKey || holding || e.target !== e.currentTarget) return;
    const step = e.shiftKey ? 32 : 8;
    const moves: Record<string, [number, number]> = {
      ArrowRight: [step, 0],
      ArrowLeft: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const move = moves[e.key];
    if (!move) return;
    const axis: ResizeAxis = move[0] !== 0 ? 'x' : 'y';
    const next = { w: size.w + move[0], h: size.h + move[1] };
    e.preventDefault();
    const s = constrain(next, axis);
    onCommit(s);
    announce(s);
  };

  return (
    <div
      className={cx(styles.panel, className)}
      style={{ ...style, width: shown.w, height: shown.h }}
      role="group"
      aria-label={`${label}, resizable`}
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
      tabIndex={0}
      onKeyDown={onKeyDown}
      data-resizing={drag ? '' : undefined}
    >
      {children(shown)}
      {(['edge-y', 'edge-x', 'corner'] as const).map((o) => (
        <ResizeHandle
          key={o}
          orientation={o}
          active={drag?.orientation === o}
          disabled={holding}
          {...handlers(o)}
        />
      ))}
      {drag && (
        <SizeReadout className={styles.panelReadout} label={label} value={readout(drag.draft)} />
      )}
      <span className={styles.srOnly} aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
