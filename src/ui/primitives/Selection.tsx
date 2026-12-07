import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../icons';
import fieldStyles from './Field.module.css';
import styles from './Selection.module.css';

/* ------------------------------------------------------------------ Checkbox */

export interface CheckboxProps {
  label: ReactNode;
  checked: boolean | 'mixed';
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** Figma: Checkbox 6:125 — Off / On / Mixed. */
export function Checkbox({ label, checked, onChange, disabled }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = checked === 'mixed';
  }, [checked]);
  return (
    <label className={cx(styles.option, disabled && styles.disabled, 'ugcs-type-body-default')}>
      <input
        ref={ref}
        type="checkbox"
        className={styles.native}
        checked={checked === true}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={cx(styles.box, checked && styles.on)} aria-hidden>
        {checked === true && <Icon name="check" size="sm" />}
        {checked === 'mixed' && <Icon name="minus" size="sm" />}
      </span>
      {label}
    </label>
  );
}

/* --------------------------------------------------------------------- Radio */

export interface RadioProps {
  label: ReactNode;
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** Figma: Radio 6:138. Single choice from a short list (≤ 5). */
export function Radio({ label, name, value, checked, onChange, disabled }: RadioProps) {
  return (
    <label className={cx(styles.option, disabled && styles.disabled, 'ugcs-type-body-default')}>
      <input
        type="radio"
        className={styles.native}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
      />
      <span className={cx(styles.ring, checked && styles.on)} aria-hidden />
      {label}
    </label>
  );
}

/* -------------------------------------------------------------------- Toggle */

export interface ToggleProps {
  label: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  /** Accessible name when the visible label is only the state ("On"). */
  'aria-label'?: string | undefined;
}

/** Figma: Toggle 6:155. Immediate settings only — never for vehicle commands. */
export function Toggle({ label, on, onChange, disabled, 'aria-label': ariaLabel }: ToggleProps) {
  return (
    <label className={cx(styles.option, disabled && styles.disabled, 'ugcs-type-body-default')}>
      <input
        type="checkbox"
        role="switch"
        className={styles.native}
        checked={on}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={cx(styles.track, on && styles.on)} aria-hidden>
        <span className={styles.knob} />
      </span>
      {label}
    </label>
  );
}

/* --------------------------------------------------------- Segmented control */

export interface SegmentedControlProps<V extends string> {
  options: { value: V; label: string; disabled?: boolean }[];
  value: V;
  onChange: (value: V) => void;
  /** Stretch to the container with equal segments (panel headers). */
  fill?: boolean;
  'aria-label': string;
}

/** Figma: Segmented control 6:165. 2–4 mutually exclusive views or modes. */
export function SegmentedControl<V extends string>({
  options,
  value,
  onChange,
  fill,
  ...aria
}: SegmentedControlProps<V>) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const enabled = options.filter((o) => !o.disabled);
    const i = enabled.findIndex((o) => o.value === value);
    const next = enabled[(i + (e.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length];
    if (next) onChange(next.value);
    e.preventDefault();
  };
  return (
    <div
      role="radiogroup"
      className={cx(styles.segmented, fill && styles.fill)}
      onKeyDown={onKey}
      {...aria}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          disabled={o.disabled}
          className={cx(styles.segment, 'ugcs-type-label-default')}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------- Slider */

export interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  'aria-label': string;
}

/**
 * Figma: Slider 6:196. Always paired with numeric entry (UX brief 6.11).
 * Arrow keys step; Page Up/Down step ×10.
 */
export function Slider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit,
  disabled,
  ...aria
}: SliderProps) {
  const pct = ((value - min) / (max - min)) * 100;
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className={styles.slider}>
      <input
        type="range"
        className={styles.range}
        style={{ '--pct': `${pct}%` } as CSSProperties}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault();
            onChange(clamp(value + (e.key === 'PageUp' ? 10 : -10) * step));
          }
        }}
        {...aria}
      />
      <div
        className={cx(fieldStyles.control, fieldStyles.sm, disabled && fieldStyles.disabled)}
        style={{ width: 64, gap: 4 }}
      >
        <input
          className={cx(fieldStyles.input, fieldStyles.numeric, 'ugcs-type-readout-s')}
          inputMode="decimal"
          aria-label={`${aria['aria-label']} value`}
          disabled={disabled}
          value={value}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) onChange(clamp(v));
          }}
        />
        {unit && <span className={cx(fieldStyles.unit, 'ugcs-type-body-dense')}>{unit}</span>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- Tabs */

export interface TabDef<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
  disabled?: boolean;
  closable?: boolean;
}

export interface TabsProps<V extends string> {
  tabs: TabDef<V>[];
  value: V;
  onChange: (value: V) => void;
  onClose?: (value: V) => void;
  /** Workspace = title bar / documents; Panel = inside panes. */
  variant?: 'workspace' | 'panel';
  'aria-label': string;
}

/**
 * Figma: Tab 6:257 / Tab bar 6:258. Selected = 2 px accent underline + primary
 * text. Tabs for absent capability groups are not passed in (D-69).
 */
export function Tabs<V extends string>({
  tabs,
  value,
  onChange,
  onClose,
  variant = 'panel',
  ...aria
}: TabsProps<V>) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const enabled = tabs.filter((t) => !t.disabled);
    const i = enabled.findIndex((t) => t.value === value);
    const next = enabled[(i + (e.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length];
    if (next) onChange(next.value);
    e.preventDefault();
  };
  return (
    <div role="tablist" className={cx(styles.tabBar, styles[variant])} onKeyDown={onKey} {...aria}>
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={t.value === value}
          tabIndex={t.value === value ? 0 : -1}
          disabled={t.disabled}
          className={styles.tab}
          onClick={() => onChange(t.value)}
        >
          <span
            className={cx(
              styles.tabContent,
              variant === 'workspace' ? 'ugcs-type-body-emphasis' : 'ugcs-type-label-default',
            )}
          >
            {t.icon && <Icon name={t.icon} className={styles.tabIcon} />}
            {t.label}
            {t.closable && onClose && (
              <span
                className={styles.tabClose}
                role="button"
                aria-label={`Close ${t.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(t.value);
                }}
              >
                <Icon name="x" size="sm" />
              </span>
            )}
          </span>
          <span className={styles.indicator} />
        </button>
      ))}
    </div>
  );
}
