import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import type { ControlSize } from './Button';
import styles from './Field.module.css';

const VALUE_TYPE: Record<ControlSize, string> = {
  sm: 'ugcs-type-body-dense',
  md: 'ugcs-type-body-default',
  lg: 'ugcs-type-body-emphasis',
};

interface FieldShellProps {
  id: string;
  label?: string | undefined;
  helper?: string | undefined;
  error?: string | undefined;
  disabled?: boolean | undefined;
  readOnly?: boolean | undefined;
  children: ReactNode;
}

function FieldShell({ id, label, helper, error, disabled, readOnly, children }: FieldShellProps) {
  const message = error ?? helper;
  return (
    <div
      className={cx(
        styles.field,
        error && styles.error,
        disabled && styles.disabled,
        readOnly && styles.readOnly,
      )}
    >
      {label && (
        <label htmlFor={id} className={cx(styles.label, 'ugcs-type-label-micro')}>
          {label}
        </label>
      )}
      {children}
      {message && (
        <div className={styles.helper} id={`${id}-help`}>
          {error && <Icon name="triangle-alert" size="sm" />}
          <span className={cx(styles.helperText, 'ugcs-type-body-dense')}>{message}</span>
        </div>
      )}
    </div>
  );
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  helper?: string;
  /** Error text; also switches to the error state. */
  error?: string | undefined;
  unit?: string;
  size?: ControlSize;
}

/** Figma: Input 4:74 — SM/MD/LG × Default/Hover/Focus/Error/Disabled/Read-only. */
export function TextField({
  label,
  helper,
  error,
  unit,
  size = 'md',
  id,
  disabled,
  readOnly,
  className,
  ...rest
}: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <FieldShell
      id={inputId}
      label={label}
      helper={helper}
      error={error}
      disabled={disabled}
      readOnly={readOnly}
    >
      <div className={cx(styles.control, styles[size], VALUE_TYPE[size], className)}>
        <input
          id={inputId}
          className={styles.input}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={!!error || undefined}
          aria-describedby={error || helper ? `${inputId}-help` : undefined}
          {...rest}
        />
        {unit && <span className={styles.unit}>{unit}</span>}
      </div>
    </FieldShell>
  );
}

export interface NumericFieldProps {
  label?: string;
  value: number;
  onChange: (value: number) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  /** Decimal places shown. */
  precision?: number;
  /** Display format when not editing (e.g. grouped coordinates). */
  format?: (value: number) => string;
  helper?: string;
  error?: string;
  disabled?: boolean;
}

/** Figma: Input/Numeric 4:139 — right-aligned readout, unit, stepper. */
export function NumericField({
  label,
  value,
  onChange,
  unit,
  min = -Infinity,
  max = Infinity,
  step = 1,
  precision = 1,
  format,
  helper,
  error,
  disabled,
}: NumericFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft.replace(/\s/g, '').replace('−', '-'));
    if (draft.trim() !== '' && Number.isFinite(v)) onChange(clamp(v));
    setDraft(null);
  };
  return (
    <FieldShell id={id} label={label} helper={helper} error={error} disabled={disabled}>
      <div className={cx(styles.control, styles.md)} style={{ paddingRight: 0 }}>
        <input
          id={id}
          className={cx(styles.input, styles.numeric, 'ugcs-type-readout-s')}
          inputMode="decimal"
          role="spinbutton"
          aria-valuenow={value}
          aria-valuemin={Number.isFinite(min) ? min : undefined}
          aria-valuemax={Number.isFinite(max) ? max : undefined}
          disabled={disabled}
          value={draft ?? (format ? format(value) : value.toFixed(precision))}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setDraft(null);
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const mult = e.shiftKey ? 10 : 1;
              onChange(clamp(value + (e.key === 'ArrowUp' ? step : -step) * mult));
            }
          }}
        />
        {unit && <span className={cx(styles.unit, 'ugcs-type-body-dense')}>{unit}</span>}
        <span className={styles.stepper}>
          <button
            type="button"
            className={styles.step}
            tabIndex={-1}
            aria-label="Decrease"
            disabled={disabled || value <= min}
            onClick={() => onChange(clamp(value - step))}
          >
            <Icon name="minus" size="sm" />
          </button>
          <button
            type="button"
            className={styles.step}
            tabIndex={-1}
            aria-label="Increase"
            disabled={disabled || value >= max}
            onClick={() => onChange(clamp(value + step))}
          >
            <Icon name="plus" size="sm" />
          </button>
        </span>
      </div>
    </FieldShell>
  );
}

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Shortcut hint shown while empty, e.g. "Ctrl K". */
  shortcut?: string;
  label?: string;
}

/** Figma: Input/Search 4:165 — Default / Focus / Filled. */
export function SearchField({
  value,
  onChange,
  placeholder,
  shortcut,
  label = 'Search',
}: SearchFieldProps) {
  return (
    <div className={cx(styles.control, styles.md, 'ugcs-type-body-default')}>
      <Icon name="search" className={styles.icon} />
      <input
        type="search"
        aria-label={label}
        className={styles.input}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onChange('')}
      />
      {value ? (
        <button
          type="button"
          className={styles.clear}
          aria-label="Clear search"
          onClick={() => onChange('')}
        >
          <Icon name="x" />
        </button>
      ) : (
        shortcut && <kbd className={cx(styles.kbd, 'ugcs-type-readout-xs')}>{shortcut}</kbd>
      )}
    </div>
  );
}
