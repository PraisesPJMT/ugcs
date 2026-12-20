import type { CSSProperties, ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../icons';
import { Button } from './Button';
import { StatusGlyph } from './StatusGlyph';
import styles from './DataDisplay.module.css';

/* ------------------------------------------------------------ Telemetry value */

export type TelemetryState = 'live' | 'target' | 'caution' | 'warning' | 'stale' | 'lost';

export interface TelemetryValueProps {
  label: string;
  /** Formatted value; ignored when state is "lost". */
  value: string;
  unit?: string;
  /** Commanded target (magenta), e.g. "60.0". */
  target?: string | undefined;
  state?: TelemetryState;
  /** Seconds since last update, shown when stale. */
  ageS?: number;
  /** Why the value is lost, e.g. "link lost". */
  reason?: string;
  size?: 'compact' | 'large';
}

/**
 * Figma: Telemetry value 9:379. Non-nominal gets a 2 px status edge + glyph.
 * Stale dims and shows age; Lost shows an em dash and the reason — never the
 * last value as if live.
 */
export function TelemetryValue({
  label,
  value,
  unit,
  target,
  state = 'live',
  ageS,
  reason = 'link lost',
  size = 'compact',
}: TelemetryValueProps) {
  const large = size === 'large';
  const glyph = state === 'caution' || state === 'warning' || state === 'stale' ? state : null;
  return (
    <div className={cx(styles.tv, styles[state])} style={{ width: large ? 180 : 140 }}>
      <div className={styles.row}>
        {glyph && <StatusGlyph level={glyph} size={12} label={state} />}
        <span
          className={cx(
            styles.muted,
            large ? 'ugcs-type-label-instrument' : 'ugcs-type-label-micro',
          )}
        >
          {label}
        </span>
        {state === 'stale' && (
          <span className={cx(styles.subtle, 'ugcs-type-label-micro')}>· {ageS ?? 0} s old</span>
        )}
        {state === 'lost' && (
          <span className={cx(styles.reason, 'ugcs-type-label-micro')}>· {reason}</span>
        )}
      </div>
      <div className={styles.valueRow}>
        <span
          className={cx(
            styles.primary,
            styles.value,
            large ? 'ugcs-type-display-m' : 'ugcs-type-readout-l',
          )}
        >
          {state === 'lost' ? '—' : value}
        </span>
        {unit && <span className={cx(styles.subtle, 'ugcs-type-body-dense')}>{unit}</span>}
        {target && state !== 'lost' && (
          <span
            className={cx(styles.target, 'ugcs-type-readout-xs')}
            aria-label={`target ${target}`}
          >
            ▸ {target}
          </span>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Key-value list */

/** Figma: Key-value row 9:380. Inspector and detail lists. */
export function KeyValueList({ rows }: { rows: [key: string, value: ReactNode][] }) {
  return (
    <dl style={{ margin: 0 }}>
      {rows.map(([k, v]) => (
        <div key={k} className={styles.kv}>
          <dt className="ugcs-type-body-dense">{k}</dt>
          <dd className="ugcs-type-readout-s">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/* --------------------------------------------------------------------- Table */

export interface Column<R> {
  key: string;
  header: string;
  width?: number | string;
  numeric?: boolean;
  /** Rendered in commanded magenta when the row is modified. */
  modifiable?: boolean;
  /** Cell type style; defaults to mono readout for numeric, body dense otherwise. */
  type?: string;
  tone?: 'primary' | 'muted' | 'subtle';
  render: (row: R) => ReactNode;
}

export interface TableProps<R> {
  columns: Column<R>[];
  rows: R[];
  rowKey: (row: R) => string;
  selected?: string | undefined;
  onSelect?: (key: string) => void;
  isModified?: (row: R) => boolean;
  isDisabled?: (row: R) => boolean;
  sort?: { key: string; dir: 'asc' | 'desc' } | undefined;
  onSort?: (key: string) => void;
  'aria-label': string;
}

/**
 * Figma: Table 9:450 / Table/Header cell 9:393 / Table/Row 9:449. Dense rows;
 * numbers right-aligned in mono; Modified = pending write in magenta.
 */
export function Table<R>({
  columns,
  rows,
  rowKey,
  selected,
  onSelect,
  isModified,
  isDisabled,
  sort,
  onSort,
  ...aria
}: TableProps<R>) {
  return (
    <table className={styles.table} {...aria}>
      <colgroup>
        {columns.map((c) => (
          <col key={c.key} style={{ width: c.width }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {columns.map((c) => {
            const dir = sort?.key === c.key ? sort.dir : undefined;
            return (
              <th
                key={c.key}
                className={cx(c.numeric && styles.num, 'ugcs-type-label-default')}
                aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
              >
                {onSort ? (
                  <button type="button" className={styles.sortButton} onClick={() => onSort(c.key)}>
                    {c.header}
                    {dir && (
                      <Icon
                        name={dir === 'asc' ? 'chevron-up' : 'chevron-down'}
                        size="sm"
                        className={styles.sortIcon}
                      />
                    )}
                  </button>
                ) : (
                  c.header
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const key = rowKey(r);
          const modified = isModified?.(r);
          return (
            <tr
              key={key}
              aria-selected={selected === key}
              aria-disabled={isDisabled?.(r) || undefined}
              className={cx(modified && styles.modified)}
              onClick={() => onSelect?.(key)}
            >
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cx(
                    c.numeric && styles.num,
                    c.modifiable && styles.modifiable,
                    c.tone && styles[c.tone],
                    c.type ?? (c.numeric ? 'ugcs-type-readout-s' : 'ugcs-type-body-dense'),
                  )}
                >
                  {c.render(r)}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* --------------------------------------------------------------- Progress bar */

export interface ProgressBarProps {
  label: string;
  /** 0–1; omit for indeterminate. */
  value?: number | undefined;
  status?: 'default' | 'caution' | 'critical';
  width?: number;
}

/**
 * Figma: Progress bar 9:542. Indeterminate sweeps a 72 px segment at 1.2 s;
 * reduced motion shows a static striped track.
 */
export function ProgressBar({ label, value, status = 'default', width = 240 }: ProgressBarProps) {
  const indeterminate = value === undefined;
  const pct = Math.round((value ?? 0) * 100);
  return (
    <div
      className={cx(styles.progress, styles[status], indeterminate && styles.indeterminate)}
      style={{ width, '--track-width': `${width}px` } as CSSProperties}
      role="progressbar"
      aria-label={label}
      aria-valuenow={indeterminate ? undefined : pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={styles.progressLabel}>
        <span className={cx(styles.muted, 'ugcs-type-body-dense')}>{label}</span>
        {!indeterminate && (
          <span className={cx(styles.primary, 'ugcs-type-readout-xs')}>{pct}%</span>
        )}
      </div>
      <div className={styles.track}>
        <div className={styles.fill} style={indeterminate ? undefined : { width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- Spinner */

/** Figma: Spinner 9:543. Only when duration is unknown and short. */
export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <svg className={styles.spinner} viewBox="0 0 16 16" role="img" aria-label={label}>
      <circle cx={8} cy={8} r={7} fill="none" stroke="var(--ugcs-border-strong)" strokeWidth={2} />
      <path d="M8 1a7 7 0 0 1 7 7" fill="none" stroke="var(--ugcs-accent-solid)" strokeWidth={2} />
    </svg>
  );
}

/* ---------------------------------------------------------------- State panel */

export type StatePanelType = 'empty' | 'loading' | 'unavailable' | 'disconnected' | 'error';

export interface StatePanelProps {
  type: StatePanelType;
  icon: IconName;
  title: string;
  body: string;
  /** One action at most. */
  action?: { label: string; onClick: () => void; primary?: boolean };
}

/**
 * Figma: State panel 9:611 (D-66). Calm, specific, one action; never a
 * marketing illustration.
 */
export function StatePanel({ type, icon, title, body, action }: StatePanelProps) {
  return (
    <div
      className={cx(styles.statePanel, styles[type])}
      role={type === 'error' ? 'alert' : 'status'}
    >
      <span className={styles.stateIcon}>
        {type === 'loading' ? <Spinner /> : <Icon name={icon} size="lg" />}
      </span>
      <span className={cx(styles.primary, 'ugcs-type-body-emphasis')}>{title}</span>
      <p className={cx(styles.muted, 'ugcs-type-body-dense')}>{body}</p>
      {action && (
        <Button variant={action.primary ? 'primary' : 'secondary'} onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ Mission item row */

export interface MissionItemRowProps {
  number: number;
  type: string;
  detail: string;
  selected?: boolean;
  warning?: string | undefined;
  onSelect?: () => void;
  onMore?: () => void;
}

/**
 * Figma: Plan/Mission item row 50:2978 (MIS-02). Selected = open in the editor
 * (MIS-03); Warning = validation issue (MIS-06).
 */
export function MissionItemRow({
  number,
  type,
  detail,
  selected,
  warning,
  onSelect,
  onMore,
}: MissionItemRowProps) {
  return (
    <div
      role="option"
      aria-selected={!!selected}
      className={styles.missionRow}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => e.key === 'Enter' && onSelect?.()}
    >
      <span className={cx(styles.missionNumber, 'ugcs-type-readout-s')}>{number}</span>
      <span className={styles.missionText}>
        <span className="ugcs-type-body-emphasis">{type}</span>
        <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{detail}</span>
      </span>
      {warning ? (
        <Icon
          name="triangle-alert"
          label={warning}
          className={styles.rowWarn}
          style={{ width: 14, height: 14 }}
        />
      ) : (
        <Icon name="map-pin" className={styles.rowIcon} style={{ width: 14, height: 14 }} />
      )}
      <span
        role="button"
        tabIndex={-1}
        aria-label={`More actions for item ${number}`}
        className={styles.rowIcon}
        onClick={(e) => {
          e.stopPropagation();
          onMore?.();
        }}
      >
        <Icon name="more" style={{ width: 14, height: 14 }} />
      </span>
    </div>
  );
}
