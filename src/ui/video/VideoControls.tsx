import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { IconButton } from '../primitives/IconButton';
import { Menu } from '../primitives/Menu';
import { SegmentedControl } from '../primitives/Selection';
import { Tooltip } from '../primitives/Tooltip';
import styles from './VideoControls.module.css';

/* -------------------------------------------------------------- Feed toolbar */

export type VideoLayout = 'single' | 'split' | 'pip' | 'quad';

const LAYOUTS: { value: VideoLayout; label: string; feeds: number }[] = [
  { value: 'single', label: 'Single', feeds: 1 },
  { value: 'split', label: 'Split', feeds: 2 },
  { value: 'pip', label: 'Picture in picture', feeds: 2 },
  { value: 'quad', label: 'Quad', feeds: 3 },
];

/** 16 × 12 layout glyphs (Figma Video/Layout switcher/Item). */
function LayoutGlyph({ layout }: { layout: VideoLayout }) {
  return (
    <svg width={16} height={12} viewBox="0 0 16 12" fill="none" aria-hidden>
      {layout === 'single' && <rect x={0.75} y={0.75} width={14.5} height={10.5} />}
      {layout === 'split' && (
        <>
          <rect x={0.75} y={0.75} width={6.5} height={10.5} />
          <rect x={8.75} y={0.75} width={6.5} height={10.5} />
        </>
      )}
      {layout === 'pip' && (
        <>
          <rect x={0.75} y={0.75} width={14.5} height={10.5} />
          <rect x={8.75} y={6.25} width={5} height={3.5} className={styles.glyphFill} />
        </>
      )}
      {layout === 'quad' && (
        <>
          <rect x={0.75} y={0.75} width={6.5} height={4.5} />
          <rect x={8.75} y={0.75} width={6.5} height={4.5} />
          <rect x={0.75} y={6.75} width={6.5} height={4.5} />
          <rect x={8.75} y={6.75} width={6.5} height={4.5} />
        </>
      )}
    </svg>
  );
}

export interface FeedOption {
  id: string;
  name: string;
  /** "1080p30" */
  meta: string;
}

export interface FeedToolbarProps {
  feeds: FeedOption[];
  feedId: string;
  onFeed: (id: string) => void;
  layout: VideoLayout;
  onLayout: (l: VideoLayout) => void;
  /** Detach (in the payload window) or omitted in the video window. */
  onDockOut?: (() => void) | undefined;
  onFullscreen: () => void;
  /** Dragging the toolbar out of the stage also docks out (D-82). */
  onDragOut?: (() => void) | undefined;
}

/**
 * Feed toolbar (Figma 79:3947): feed selector, layout switcher, dock out,
 * full screen. Layouts needing more feeds than exist are disabled, not hidden.
 */
export function FeedToolbar({
  feeds,
  feedId,
  onFeed,
  layout,
  onLayout,
  onDockOut,
  onFullscreen,
  onDragOut,
}: FeedToolbarProps) {
  const [open, setOpen] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const current = feeds.find((f) => f.id === feedId) ?? feeds[0];

  // A drag that leaves the stage by more than 48 px docks the feed out.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!onDragOut || (e.target as HTMLElement).closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    drag.current = null;
    if (!start || !onDragOut) return;
    const stage = e.currentTarget.parentElement?.getBoundingClientRect();
    if (!stage) return;
    const outside =
      e.clientX < stage.left - 48 ||
      e.clientX > stage.right + 48 ||
      e.clientY < stage.top - 48 ||
      e.clientY > stage.bottom + 48;
    if (outside) onDragOut();
  };

  return (
    <div
      className={styles.toolbar}
      role="toolbar"
      aria-label="Video feed"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      <div className={styles.feedWrap}>
        <button
          type="button"
          className={styles.feedSelector}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Feed ${current?.name ?? ''}`}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="video" />
          <span className="ugcs-type-body-default">{current?.name}</span>
          <span className={cx(styles.subtle, 'ugcs-type-label-micro')}>{current?.meta}</span>
          <Icon name="chevron-down" />
        </button>
        {open && (
          <div className={styles.feedMenu}>
            <Menu
              role="listbox"
              aria-label="Feeds"
              items={feeds.map((f) => ({ value: f.id, label: `${f.name} · ${f.meta}` }))}
              selected={feedId}
              onSelect={(id) => {
                onFeed(id);
                setOpen(false);
              }}
              onClose={() => setOpen(false)}
            />
          </div>
        )}
      </div>
      <div className={styles.layouts} role="radiogroup" aria-label="Video layout">
        {LAYOUTS.map((l) => {
          const disabled = feeds.length < l.feeds;
          return (
            <Tooltip key={l.value} label={disabled ? `${l.label} needs ${l.feeds} feeds` : l.label}>
              <button
                type="button"
                role="radio"
                aria-checked={layout === l.value}
                aria-label={l.label}
                aria-disabled={disabled}
                className={cx(styles.layout, layout === l.value && styles.layoutOn)}
                onClick={() => !disabled && onLayout(l.value)}
              >
                <LayoutGlyph layout={l.value} />
              </button>
            </Tooltip>
          );
        })}
      </div>
      {onDockOut && (
        <IconButton
          icon="detach"
          label="Dock out to own window"
          shortcut="Ctrl+Shift+D"
          onClick={onDockOut}
        />
      )}
      <IconButton icon="maximize" label="Full screen" shortcut="F11" onClick={onFullscreen} />
    </div>
  );
}

/* -------------------------------------------------------------- Zoom control */

export interface ZoomControlProps {
  value: number;
  max: number;
  /** Optical/digital boundary tick. */
  opticalMax: number;
  onChange: (v: number) => void;
  disabled?: boolean | undefined;
}

const TRACK = 120;

/** Camera/Zoom control (Figma): − · track with optical limit · + · value. */
export function ZoomControl({ value, max, opticalMax, onChange, disabled }: ZoomControlProps) {
  const track = useRef<HTMLDivElement>(null);
  const xOf = (v: number) => ((v - 1) / (max - 1)) * TRACK;
  const set = (v: number) => onChange(Math.round(Math.min(max, Math.max(1, v)) * 10) / 10);
  const fromPointer = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (r) set(1 + ((clientX - r.left) / r.width) * (max - 1));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 0.5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') set(value + step);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') set(value - step);
    else if (e.key === 'Home') set(1);
    else if (e.key === 'End') set(max);
    else return;
    e.preventDefault();
  };
  return (
    <div className={styles.zoom}>
      <IconButton
        icon="zoom-out"
        label="Zoom out"
        disabled={disabled}
        onClick={() => set(value - 1)}
      />
      <div
        ref={track}
        className={styles.zoomTrack}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Zoom"
        aria-valuemin={1}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value.toFixed(1)}×${value > opticalMax ? ', digital' : ''}`}
        aria-disabled={disabled}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e.clientX);
        }}
      >
        <span className={styles.zoomRail} />
        <span className={styles.zoomFill} style={{ width: xOf(value) }} />
        <span className={styles.zoomOptical} style={{ left: xOf(opticalMax) }} />
        <span className={styles.zoomThumb} style={{ left: xOf(value) - 6 }} />
      </div>
      <IconButton
        icon="zoom-in"
        label="Zoom in"
        disabled={disabled}
        onClick={() => set(value + 1)}
      />
      <span className={cx(styles.zoomValue, 'ugcs-type-readout-s')}>{value.toFixed(1)}×</span>
    </div>
  );
}

/* -------------------------------------------------------- Camera control bar */

export interface CameraControlBarProps {
  mode: 'photo' | 'video';
  onMode: (m: 'photo' | 'video') => void;
  /** Elapsed seconds while recording, else null. */
  recordingS: number | null;
  onRecord: () => void;
  onStill: () => void;
  zoom: ZoomControlProps;
  onFocus: () => void;
  onExposure: () => void;
  onSettings: () => void;
  disabled?: boolean | undefined;
}

const hms = (s: number) =>
  [Math.floor(s / 3600), Math.floor((s % 3600) / 60), Math.floor(s % 60)]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');

/** Camera/Control bar (Figma 79:3685): mode · record · still · zoom · focus/exposure/settings. */
export function CameraControlBar({
  mode,
  onMode,
  recordingS,
  onRecord,
  onStill,
  zoom,
  onFocus,
  onExposure,
  onSettings,
  disabled,
}: CameraControlBarProps) {
  const recording = recordingS !== null;
  return (
    <div className={styles.cameraBar} role="toolbar" aria-label="Camera">
      <SegmentedControl
        aria-label="Capture mode"
        value={mode}
        onChange={onMode}
        options={[
          { value: 'photo', label: 'Photo' },
          { value: 'video', label: 'Video' },
        ]}
      />
      <span className={styles.divider} />
      <button
        type="button"
        className={styles.record}
        aria-pressed={recording}
        disabled={disabled || mode !== 'video'}
        onClick={onRecord}
      >
        <span className={cx(styles.recDot, !recording && styles.recIdle)} aria-hidden />
        <span className="ugcs-type-readout-xs">
          {recording ? `Stop · ${hms(recordingS)}` : 'Record'}
        </span>
      </button>
      <IconButton icon="camera" label="Capture still" disabled={disabled} onClick={onStill} />
      <span className={styles.divider} />
      <ZoomControl {...zoom} disabled={disabled} />
      <span className={styles.divider} />
      <IconButton icon="focus" label="Focus" disabled={disabled} onClick={onFocus} />
      <IconButton icon="sun" label="Exposure" disabled={disabled} onClick={onExposure} />
      <IconButton icon="settings" label="Camera settings" onClick={onSettings} />
    </div>
  );
}
