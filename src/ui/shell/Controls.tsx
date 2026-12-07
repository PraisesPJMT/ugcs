import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon } from '../icons';
import type { IconName } from '../icons';
import { Button } from '../primitives/Button';
import { CommandStatus, type CommandState } from '../primitives/Feedback';
import { HoldButton } from '../primitives/HoldButton';
import { IconButton } from '../primitives/IconButton';
import { SlideToConfirm } from '../primitives/SlideToConfirm';
import { ArmedIndicator, ModeBadge, type ArmedState, type ModeState } from '../primitives/Status';
import styles from './Controls.module.css';

/* --------------------------------------------------------- Emergency control */

export interface EmergencyControlProps {
  /** Vehicle name shown in the confirm, e.g. "Survey-01". */
  vehicle: string;
  /** Disabled with "No link" when disconnected. */
  linked: boolean;
  onEmergencyStop: () => void;
}

/**
 * Figma: Shell/Emergency control 41:1182 (GLB-10). Persistent guarded trigger at
 * the right end of the status bar; click or Ctrl/⌘+Shift+E opens the
 * slide-to-confirm emergency command, and keeping the keys held slides it (GLB-14). The caller omits it entirely when
 * cmd.emergencyStop is absent.
 */
export function EmergencyControl({ vehicle, linked, onEmergencyStop }: EmergencyControlProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyE' && linked) {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [linked]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [open]);

  return (
    <div ref={wrap} className={styles.emergencyWrap}>
      <button
        type="button"
        className={styles.emergency}
        disabled={!linked}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+Shift+E"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="octagon-alert" style={{ width: 14, height: 14 }} />
        <span className={cx(styles.emText, 'ugcs-type-label-instrument')}>
          {linked ? 'Emergency stop' : 'Emergency · No link'}
        </span>
        <Icon name="chevron-up" size="sm" />
      </button>
      {open && (
        <div
          className={styles.emergencyPopover}
          role="dialog"
          aria-label={`Emergency stop ${vehicle}`}
        >
          <span className={cx(styles.emergencyTitle, 'ugcs-type-body-emphasis')}>
            Emergency stop {vehicle}
          </span>
          <SlideToConfirm
            label="Slide to EMERGENCY STOP"
            sentLabel="Emergency stop sent"
            hotkey="Ctrl+Shift+E"
            onConfirm={onEmergencyStop}
          />
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------- Vehicle control bar */

export interface VehicleCommand {
  id: string;
  /** Critical commands use hold-to-confirm; label must name the action. */
  label: string;
  critical?: boolean;
  disabled?: boolean;
  /** Leading icon for non-critical commands (Hold → pause, Goto → crosshair). */
  icon?: IconName | undefined;
  /** Keyboard shortcut; critical commands hold while it is held (GLB-14). */
  hotkey?: string | undefined;
  onRun: () => void;
}

export interface VehicleControlBarProps {
  mode: string;
  modeState: ModeState;
  onModeMenu?: () => void;
  armed: ArmedState;
  /** Arm/disarm command; omitted when cmd.arm is absent. */
  armCommand?: VehicleCommand | undefined;
  /** Phase command · Land/Surface/Stop · Return · Hold · Goto — already filtered by capability. */
  commands: VehicleCommand[];
  status?: { state: CommandState; text: string } | undefined;
  onOverflow?: () => void;
  extra?: ReactNode;
}

/**
 * Figma: Shell/Vehicle control bar 41:1183 (OPS-08). Fixed order across presets:
 * Mode · Arm · phase command · Land/Surface/Stop · Return · Hold · Goto ·
 * command status · overflow. Buttons absent from `commands` are not rendered.
 */
export function VehicleControlBar({
  mode,
  modeState,
  onModeMenu,
  armed,
  armCommand,
  commands,
  status,
  onOverflow,
  extra,
}: VehicleControlBarProps) {
  const renderCommand = (c: VehicleCommand) =>
    c.critical ? (
      <HoldButton key={c.id} disabled={c.disabled} onConfirm={c.onRun} hotkey={c.hotkey}>
        {c.label}
      </HoldButton>
    ) : (
      <Button
        key={c.id}
        disabled={c.disabled}
        onClick={c.onRun}
        {...(c.icon ? { icon: c.icon } : {})}
      >
        {c.label}
      </Button>
    );
  return (
    <div className={styles.controlBar} role="toolbar" aria-label="Vehicle commands">
      <div className={styles.group}>
        <span className={cx(styles.groupLabel, 'ugcs-type-label-instrument')}>Mode</span>
        <ModeBadge mode={mode} state={modeState} />
        {onModeMenu && (
          <IconButton
            icon="chevron-down"
            label="Change mode"
            variant="secondary"
            onClick={onModeMenu}
          />
        )}
      </div>
      <span className={styles.sep} />
      <div className={styles.group}>
        <ArmedIndicator state={armed} />
        {armCommand && renderCommand(armCommand)}
      </div>
      {commands.length > 0 && (
        <>
          <span className={styles.sep} />
          <div className={styles.group}>{commands.map(renderCommand)}</div>
        </>
      )}
      {extra}
      <span className={styles.spacer} />
      {status && <CommandStatus state={status.state}>{status.text}</CommandStatus>}
      {onOverflow && <IconButton icon="more" label="More commands" onClick={onOverflow} />}
    </div>
  );
}
