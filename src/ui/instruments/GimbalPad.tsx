import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cx } from '@/ui/cx';
import { IconButton } from '../primitives/IconButton';
import styles from './GimbalPad.module.css';

export interface GimbalAxes {
  tilt: number;
  pan: number;
  roll: number;
}

export interface GimbalPadProps {
  actual: GimbalAxes;
  commanded: GimbalAxes;
  /** New commanded attitude (drag, arrows, roll trim). */
  onCommand: (cmd: GimbalAxes) => void;
  onCentre: () => void;
  onNadir: () => void;
  onLock: () => void;
  locked?: boolean | undefined;
  disabled?: boolean | undefined;
}

/** Pad geometry (Figma Gimbal/Pad 3-axis): 140 px square, centre 70. */
const C = 70;
const PAN_PX = 50 / 45; // ±45° pan across the travel box width
const TILT_PX = 18 / 32; // −32° tilt sits 18 px above centre
const TILT = { min: -90, max: 30 };
const PAN = { min: -180, max: 180 };

const deg = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}°`;
const pan3 = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1).padStart(5, '0')}°`;
const signed = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}°`;
const clamp = (v: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, v));

/**
 * Gimbal/Pad (PAY-08 v2, Figma 79:4103): drag the commanded ring (magenta)
 * inside the travel limits; the filled dot is the measured attitude. Arrow keys
 * nudge 1° (Shift 5°); the trim below sets roll.
 */
export function GimbalPad({
  actual,
  commanded,
  onCommand,
  onCentre,
  onNadir,
  onLock,
  locked,
  disabled,
}: GimbalPadProps) {
  const pad = useRef<HTMLDivElement>(null);
  const toPx = (g: GimbalAxes) => ({ x: C + g.pan * PAN_PX, y: C + g.tilt * TILT_PX });
  const a = toPx(actual);
  const c = toPx(commanded);

  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = pad.current?.getBoundingClientRect();
    if (!r) return;
    onCommand({
      ...commanded,
      pan: Math.round(clamp((e.clientX - r.left - C) / PAN_PX, PAN)),
      tilt: Math.round(clamp((e.clientY - r.top - C) / TILT_PX, TILT)),
    });
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 5 : 1;
    const d = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[e.key];
    if (!d) return;
    e.preventDefault();
    onCommand({
      ...commanded,
      pan: clamp(commanded.pan + (d[0] ?? 0), PAN),
      tilt: clamp(commanded.tilt + (d[1] ?? 0), TILT),
    });
  };

  return (
    <div className={styles.gimbal}>
      <div className={styles.header}>
        <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Gimbal</span>
        <span className={cx(styles.subtle, 'ugcs-type-label-micro')}>Tilt · Pan · Roll</span>
      </div>
      <div className={styles.body}>
        <div
          ref={pad}
          className={styles.pad}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label="Gimbal pan and tilt"
          aria-valuetext={`Tilt ${deg(commanded.tilt)}, pan ${pan3(commanded.pan)}`}
          aria-disabled={disabled}
          onKeyDown={disabled ? undefined : onKey}
          onPointerDown={(e) => {
            if (disabled) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            fromPointer(e);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) fromPointer(e);
          }}
        >
          <span className={styles.gridV} />
          <span className={styles.gridH} />
          <span className={styles.limits} />
          <span className={styles.commanded} style={{ left: c.x - 6, top: c.y - 6 }} />
          <span className={styles.actual} style={{ left: a.x - 8, top: a.y - 8 }} />
        </div>
        <dl className={styles.axes}>
          {(
            [
              ['TILT', deg(actual.tilt), deg(commanded.tilt)],
              ['PAN', pan3(actual.pan), pan3(commanded.pan)],
              ['ROLL', signed(actual.roll), deg(commanded.roll)],
            ] as const
          ).map(([k, v, cmd]) => (
            <div key={k}>
              <dt className={cx(styles.subtle, 'ugcs-type-label-micro')}>{k}</dt>
              <dd className="ugcs-type-readout-s">{v}</dd>
              <dd className={cx(styles.target, 'ugcs-type-readout-xs')}>→ {cmd}</dd>
            </div>
          ))}
        </dl>
      </div>
      <input
        type="range"
        className={styles.trim}
        min={-10}
        max={10}
        step={0.5}
        value={commanded.roll}
        disabled={disabled}
        aria-label="Roll trim"
        aria-valuetext={signed(commanded.roll)}
        onChange={(e) => onCommand({ ...commanded, roll: Number(e.target.value) })}
      />
      <div className={styles.actions}>
        <IconButton
          variant="secondary"
          icon="crosshair"
          label="Centre gimbal"
          disabled={disabled}
          onClick={onCentre}
        />
        <IconButton
          variant="secondary"
          icon="scan"
          label="Look down (nadir)"
          disabled={disabled}
          onClick={onNadir}
        />
        <IconButton
          variant="secondary"
          icon="lock"
          label={locked ? 'Unlock gimbal' : 'Lock gimbal'}
          selected={!!locked}
          disabled={disabled}
          onClick={onLock}
        />
      </div>
    </div>
  );
}
