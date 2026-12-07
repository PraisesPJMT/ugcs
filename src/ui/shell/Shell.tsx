import type { ReactNode } from 'react';
import { windowControls } from '@/services/window';
import { cx } from '../cx';
import { Icon, type IconName, type VehicleIconName } from '../icons';
import { Button } from '../primitives/Button';
import { IconButton } from '../primitives/IconButton';
import { ArmedIndicator, ModeBadge, type ArmedState, type ModeState } from '../primitives/Status';
import { StatusGlyph, type StatusLevel } from '../primitives/StatusGlyph';
import { Tooltip } from '../primitives/Tooltip';
import styles from './Shell.module.css';

/* ------------------------------------------------------------------ Logo slot */

/** Figma: Logo slot 10:490. Operator may replace with an image (D-35). */
export function LogoSlot({ src, alt = 'UGCS' }: { src?: string | undefined; alt?: string }) {
  return (
    <span className={cx(styles.logo, !src && styles.logoMark)}>
      {src ? <img src={src} alt={alt} /> : <span aria-label={alt}>UG</span>}
    </span>
  );
}

/* ----------------------------------------------------------- Vehicle selector */

export interface VehicleSelectorProps {
  name: string;
  meta: string;
  category: VehicleIconName;
  status: StatusLevel;
  connected: boolean;
  open?: boolean;
  onToggle?: () => void;
}

/**
 * Figma: Vehicle selector 10:551. Active vehicle switcher (D-17/D-65); opens
 * the fleet roster. Switching while armed needs critical confirmation (D-62).
 */
export function VehicleSelector({
  name,
  meta,
  category,
  status,
  connected,
  open,
  onToggle,
}: VehicleSelectorProps) {
  return (
    <button
      type="button"
      className={cx(styles.vehicleSelector, !connected && styles.disconnected)}
      aria-haspopup="listbox"
      aria-expanded={!!open}
      aria-label={`Active vehicle ${name}, ${meta}${connected ? '' : ', disconnected'}`}
      onClick={onToggle}
    >
      <Icon name={`vehicle/${category}`} />
      <span className={styles.vehicleName}>{name}</span>
      <span className={cx(styles.vehicleMeta, 'ugcs-type-body-dense')}>{meta}</span>
      <StatusGlyph level={connected ? status : 'unknown'} size={12} />
      <Icon
        name={open ? 'chevron-up' : 'chevron-down'}
        className={styles.chevron}
        style={{ width: 14, height: 14 }}
      />
    </button>
  );
}

/* ------------------------------------------------------------------ Title bar */

export interface TitleBarProps {
  logoSrc?: string;
  vehicle?: ReactNode;
  tabs?: ReactNode;
  link?: ReactNode;
  mode?: ReactNode;
  armed?: ReactNode;
  alertCount?: number;
  onAlertCentre?: () => void;
  /** Close request (the main window asks first while vehicles are armed). */
  onClose?: () => void;
}

/**
 * Figma: Title bar 10:638. logo · vehicle selector · workspace tabs · link ·
 * mode · armed · alert centre · window controls. The empty area drags the window.
 */
export function TitleBar({
  logoSrc,
  vehicle,
  tabs,
  link,
  mode,
  armed,
  alertCount = 0,
  onAlertCentre,
  onClose,
}: TitleBarProps) {
  return (
    <header className={styles.titleBar} data-tauri-drag-region>
      <LogoSlot src={logoSrc} />
      {vehicle}
      {tabs && (
        <>
          <span className={styles.separator} />
          <div className={styles.tabsSlot}>{tabs}</div>
        </>
      )}
      <span className={styles.spacer} data-tauri-drag-region />
      {link}
      {mode}
      {armed}
      <IconButton
        icon="bell"
        label={alertCount ? `Alert centre, ${alertCount} active` : 'Alert centre'}
        shortcut="Ctrl ."
        onClick={onAlertCentre}
      />
      <span className={styles.separator} />
      <WindowControls {...(onClose ? { onClose } : {})} />
    </header>
  );
}

/** Minimise · maximise · close (frameless windows draw their own). */
export function WindowControls({
  closeLabel = 'Close window',
  onClose,
}: {
  closeLabel?: string;
  onClose?: () => void;
}) {
  return (
    <div className={styles.windowControls}>
      <button
        type="button"
        className={styles.windowButton}
        aria-label="Minimise"
        onClick={() => void windowControls.minimize()}
      >
        <Icon name="minus" style={{ width: 14, height: 14 }} />
      </button>
      <button
        type="button"
        className={styles.windowButton}
        aria-label="Maximise"
        onClick={() => void windowControls.toggleMaximize()}
      >
        <Icon name="stop" size="sm" />
      </button>
      <button
        type="button"
        className={cx(styles.windowButton, styles.close)}
        aria-label={closeLabel}
        onClick={() => (onClose ? onClose() : void windowControls.close())}
      >
        <Icon name="x" style={{ width: 14, height: 14 }} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------ Navigation rail */

export interface RailItem<V extends string> {
  value: V;
  label: string;
  icon: IconName;
  shortcut?: string;
  disabled?: boolean;
}

export interface NavigationRailProps<V extends string> {
  items: RailItem<V>[];
  /** Pinned to the bottom (Settings). */
  footer?: RailItem<V>[];
  value: V;
  onChange: (value: V) => void;
  expanded?: boolean;
}

/**
 * Figma: Navigation rail 10:421 / Item 10:420 (D-58). Collapsed = icon +
 * tooltip with shortcut; Expanded = icon + label.
 */
export function NavigationRail<V extends string>({
  items,
  footer = [],
  value,
  onChange,
  expanded,
}: NavigationRailProps<V>) {
  const render = (it: RailItem<V>) => {
    const btn = (
      <button
        key={it.value}
        type="button"
        className={styles.railItem}
        aria-current={it.value === value ? 'page' : undefined}
        aria-label={expanded ? undefined : it.label}
        disabled={it.disabled}
        onClick={() => onChange(it.value)}
      >
        <Icon name={it.icon} size="lg" />
        {expanded && (
          <span className={cx(styles.railLabel, 'ugcs-type-body-emphasis')}>{it.label}</span>
        )}
      </button>
    );
    return expanded ? (
      btn
    ) : (
      <Tooltip key={it.value} label={it.label} shortcut={it.shortcut} placement="right">
        {btn}
      </Tooltip>
    );
  };
  return (
    <nav className={cx(styles.rail, expanded && styles.expanded)} aria-label="Workspaces">
      {items.map(render)}
      <span className={styles.railSpacer} />
      {footer.map(render)}
    </nav>
  );
}

/* ----------------------------------------------------------------- Status bar */

export type SegmentState = 'normal' | 'caution' | 'warning' | 'critical';

export interface StatusSegment {
  key: string;
  label: string;
  value: string;
  state?: SegmentState;
}

/** Figma: Status bar/Segment 10:568. Warning/Critical fill the whole segment. */
export function StatusBarSegment({ label, value, state = 'normal' }: Omit<StatusSegment, 'key'>) {
  return (
    <div className={cx(styles.segment, styles[state])}>
      {state === 'caution' && <StatusGlyph level="caution" size={12} />}
      <span className={cx(styles.segLabel, 'ugcs-type-label-micro')}>{label}</span>
      <span className={cx(styles.segValue, 'ugcs-type-readout-xs')}>{value}</span>
    </div>
  );
}

/**
 * Figma: Status bar 10:569. Always visible in every window; never collapsible.
 * Order: link, mode, armed, power, GNSS, home, mission | alerts, time.
 */
export function StatusBar({ left, right }: { left: StatusSegment[]; right: StatusSegment[] }) {
  return (
    <footer className={styles.statusBar} role="status" aria-label="Vehicle status">
      {left.map(({ key, ...s }) => (
        <StatusBarSegment key={key} {...s} />
      ))}
      <span className={styles.segSpacer} />
      {right.map(({ key, ...s }) => (
        <StatusBarSegment key={key} {...s} />
      ))}
    </footer>
  );
}

/* ----------------------------------------------------------------------- Pane */

export interface PaneProps {
  title: string;
  meta?: string;
  focused?: boolean;
  onDetach?: () => void;
  onMore?: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Figma: Pane 10:637. Docked module container; focused pane gets a 2 px accent
 * top edge. No shadow on docked panes.
 */
export function Pane({ title, meta, focused, onDetach, onMore, children, className }: PaneProps) {
  return (
    <section className={cx(styles.pane, focused && styles.focused, className)} aria-label={title}>
      <header className={styles.paneHeader}>
        <h3 className={cx(styles.paneTitle, 'ugcs-type-title-pane-header')}>{title}</h3>
        {meta && <span className={cx(styles.paneMeta, 'ugcs-type-body-dense')}>{meta}</span>}
        <span className={styles.spacer} />
        {onDetach && (
          <IconButton icon="detach" label={`Detach ${title}`} size="sm" onClick={onDetach} />
        )}
        {onMore && <IconButton icon="more" label={`${title} options`} size="sm" onClick={onMore} />}
      </header>
      <div className={styles.paneBody}>{children}</div>
    </section>
  );
}

/* -------------------------------------------------------------- Context strip */

export interface ContextStripProps {
  category: VehicleIconName;
  vehicle: string;
  mode: string;
  modeState: ModeState;
  armed: ArmedState;
  summary: string;
  onBackToOperate: () => void;
}

/**
 * Figma: Context strip 10:715 (D-59). Top of every non-Operate workspace while a
 * vehicle is connected; cannot be collapsed while armed.
 */
export function ContextStrip({
  category,
  vehicle,
  mode,
  modeState,
  armed,
  summary,
  onBackToOperate,
}: ContextStripProps) {
  return (
    <div className={styles.contextStrip} role="region" aria-label="Operational context">
      <Icon name={`vehicle/${category}`} />
      <span className={cx(styles.contextName, 'ugcs-type-body-emphasis')}>{vehicle}</span>
      <ModeBadge mode={mode} state={modeState} />
      <ArmedIndicator state={armed} />
      <span className={cx(styles.contextSummary, 'ugcs-type-readout-xs')}>{summary}</span>
      <span className={styles.spacer} />
      <Button onClick={onBackToOperate}>Back to Operate Ctrl+1</Button>
    </div>
  );
}
