import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon, type IconName } from '../icons';
import { Button } from './Button';
import { HoldButton } from './HoldButton';
import { StatusGlyph, type StatusLevel } from './StatusGlyph';
import styles from './Feedback.module.css';

/* ------------------------------------------------------------------ Alert bar */

export type AlertBarLevel = 'caution' | 'warning' | 'critical';

export interface AlertBarProps {
  level: AlertBarLevel;
  message: string;
  /** Additional active alerts beyond this one. */
  moreCount?: number;
  onAcknowledge?: () => void;
  /** Never navigates automatically (D-61); the operator chooses. */
  onGoToOperate?: () => void;
  /** Critical only: flash the edge (≤ 2 Hz, reduced-motion aware). */
  flash?: boolean;
  /** Right-aligned context, e.g. "Since 08:41:20" or "Action: RTL". */
  meta?: string | undefined;
  /** Recovery actions replacing Acknowledge (link lost: Reconnect, Link settings). */
  actions?: { label: string; onClick: () => void }[] | undefined;
}

/**
 * Figma: Alert bar 8:235. Persistent bar for L3–L5 alerts under the title bar in
 * every window; cannot be collapsed or detached.
 */
export function AlertBar({
  level,
  message,
  moreCount,
  onAcknowledge,
  onGoToOperate,
  flash,
  meta,
  actions,
}: AlertBarProps) {
  const critical = level === 'critical';
  return (
    <div
      className={cx(styles.alertBar, styles[level], critical && flash && styles.flash)}
      role={critical ? 'alert' : 'status'}
      aria-live={critical ? 'assertive' : 'polite'}
    >
      {critical ? <Icon name="octagon-alert" /> : <StatusGlyph level={level} />}
      <span className={cx(styles.alertLevel, styles[level], 'ugcs-type-label-instrument')}>
        {level}
      </span>
      <span className={cx(styles.alertMessage, 'ugcs-type-body-emphasis')}>{message}</span>
      {!!moreCount && (
        <span className={cx(styles.alertCount, 'ugcs-type-body-dense')}>+{moreCount} more</span>
      )}
      {meta && <span className={cx(styles.alertCount, 'ugcs-type-body-dense')}>{meta}</span>}
      {actions?.map((a) => (
        <Button
          key={a.label}
          variant="ghost"
          className={cx(critical && styles.onCritical)}
          onClick={a.onClick}
        >
          {a.label}
        </Button>
      ))}
      {!actions && onAcknowledge && (
        <Button
          variant="ghost"
          className={cx(critical && styles.onCritical)}
          onClick={onAcknowledge}
        >
          Acknowledge
        </Button>
      )}
      {!actions && onGoToOperate && (
        <Button
          variant="ghost"
          className={cx(critical && styles.onCritical)}
          onClick={onGoToOperate}
        >
          Go to Operate
        </Button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- Toast */

export type ToastLevel = 'info' | 'advisory' | 'nominal';

export interface ToastProps {
  level: ToastLevel;
  title: string;
  body?: string;
  onDismiss: () => void;
  /** Auto-dismiss after this many ms (Figma: 6 s). 0 disables. */
  timeoutMs?: number;
}

/** Figma: Toast 8:266. L1–L2 and confirmations; bottom-right; max 3 stacked. */
export function Toast({ level, title, body, onDismiss, timeoutMs = 6000 }: ToastProps) {
  useEffect(() => {
    if (!timeoutMs) return;
    const t = window.setTimeout(onDismiss, timeoutMs);
    return () => window.clearTimeout(t);
  }, [timeoutMs, onDismiss]);
  return (
    <div className={styles.toast} role="status">
      <StatusGlyph level={level} />
      <div className={styles.textCol}>
        <span className={cx(styles.title, 'ugcs-type-body-emphasis')}>{title}</span>
        {body && <span className={cx(styles.muted, 'ugcs-type-body-dense')}>{body}</span>}
      </div>
      <button type="button" className={styles.close} aria-label="Dismiss" onClick={onDismiss}>
        <Icon name="x" size="sm" style={{ width: 14, height: 14 }} />
      </button>
    </div>
  );
}

export function ToastStack({
  children,
  className,
}: {
  children: ReactNode;
  /** Positions the stack in its host (Operate: top-right of the map, Figma 76:14956). */
  className?: string | undefined;
}) {
  return (
    <div className={cx(styles.toastStack, className)} aria-live="polite">
      {children}
    </div>
  );
}

/* ------------------------------------------------------------ Alert list item */

export interface AlertListItemProps {
  level: 'advisory' | 'caution' | 'warning' | 'critical';
  title: string;
  source: string;
  time: string;
  acknowledged?: boolean;
}

/** Figma: Alert list item 8:335. Acknowledged rows dim but keep their glyph. */
export function AlertListItem({ level, title, source, time, acknowledged }: AlertListItemProps) {
  return (
    <div className={cx(styles.alertItem, acknowledged && styles.acknowledged)}>
      <StatusGlyph level={level} label={level} />
      <div className={styles.textCol}>
        <span
          className={cx(
            styles.title,
            acknowledged ? 'ugcs-type-body-default' : 'ugcs-type-body-emphasis',
          )}
        >
          {title}
        </span>
        <span className={cx(styles.subtle, 'ugcs-type-body-dense')}>{source}</span>
      </div>
      <span className={cx(styles.time, 'ugcs-type-readout-xs')}>
        {acknowledged ? `${time} · ack` : time}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------- Inline message */

export interface InlineMessageProps {
  level: 'info' | 'caution' | 'warning' | 'critical';
  children: ReactNode;
}

/** Figma: Inline message 8:360. Status edge + glyph + text. */
export function InlineMessage({ level, children }: InlineMessageProps) {
  return (
    <div
      className={cx(styles.inline, styles[level], 'ugcs-type-body-default')}
      role={level === 'info' ? 'note' : 'alert'}
    >
      <StatusGlyph level={level} />
      <span>{children}</span>
    </div>
  );
}

/* ------------------------------------------------------------- Command status */

export type CommandState = 'sending' | 'accepted' | 'rejected' | 'timedOut';
const COMMAND_GLYPH: Record<CommandState, StatusLevel> = {
  sending: 'unknown',
  accepted: 'nominal',
  rejected: 'critical',
  timedOut: 'warning',
};

/** Figma: Command status 8:382. Override the text per use ("Mode AUTO accepted"). */
export function CommandStatus({ state, children }: { state: CommandState; children: string }) {
  return (
    <span className={cx(styles.command, styles[state], 'ugcs-type-body-dense')} role="status">
      <StatusGlyph level={COMMAND_GLYPH[state]} size={12} />
      {children}
    </span>
  );
}

/* -------------------------------------------------------------- Inline confirm */

export interface InlineConfirmProps {
  title: string;
  consequence: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Figma: Popover/Inline confirm 8:387. Significant risk class: consequence text
 * and Confirm / Cancel. Enter confirms, Esc cancels.
 */
export function InlineConfirm({
  title,
  consequence,
  confirmLabel,
  onConfirm,
  onCancel,
}: InlineConfirmProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      className={styles.popover}
      role="alertdialog"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
        if (e.key === 'Enter' && e.target === ref.current) onConfirm();
      }}
    >
      <span className={cx(styles.title, 'ugcs-type-body-emphasis')}>{title}</span>
      <span className={cx(styles.muted, 'ugcs-type-body-dense')}>{consequence}</span>
      <div className={styles.actions}>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="destructive" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- Dialog */

export interface DialogCheck {
  level: 'nominal' | 'caution' | 'warning' | 'critical';
  text: string;
}

export interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Standard: primary action button. */
  confirmLabel?: string;
  onConfirm?: () => void;
  /** Critical: hold-to-confirm and readiness checks. */
  critical?: { holdLabel: string; checks?: DialogCheck[] };
  /** Secondary button text (default "Cancel"); its click calls `onCancel` or `onClose`. */
  cancelLabel?: string;
  onCancel?: () => void;
  /** Confirm shown but unavailable (e.g. "Uploading…" while a transfer runs). */
  confirmDisabled?: boolean;
  /** Width in px (default 440). */
  width?: number;
  /** Render inline instead of as a modal (kitchen sink, docs). */
  inline?: boolean;
  /** Leading header icon, tinted by `tone` (dialog sheet 109:6786). */
  icon?: IconName | undefined;
  /** Screen code shown at the right of the header ("DLG-05"). */
  code?: string | undefined;
  /** 3 px top rule and icon in status colour. */
  tone?: 'caution' | 'warning' | 'critical' | undefined;
  /** Replaces the default footer buttons. */
  footer?: ReactNode;
  /** Header close button (default on). Esc always closes. */
  closeButton?: boolean;
}

const TONE_RULE = {
  caution: styles.ruleCaution,
  warning: styles.ruleWarning,
  critical: styles.ruleCritical,
};

/**
 * Figma: Dialog 8:464. Standard confirm for significant actions; Critical uses
 * hold-to-confirm and lists readiness checks. No scrim (D-71).
 */
export function Dialog({
  open,
  title,
  onClose,
  children,
  confirmLabel,
  onConfirm,
  critical,
  cancelLabel = 'Cancel',
  onCancel,
  confirmDisabled,
  width,
  inline,
  icon,
  code,
  tone,
  footer,
  closeButton = true,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d || inline) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, inline]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      open={inline ? true : undefined}
      className={cx(styles.dialog, critical && styles.critical, tone && TONE_RULE[tone])}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      style={{
        ...(inline ? { position: 'static', margin: 0 } : {}),
        ...(width ? { width } : {}),
      }}
    >
      <header className={styles.dialogHeader}>
        {critical && <StatusGlyph level="critical" />}
        {icon && <Icon name={icon} className={cx(styles.dialogIcon, tone && styles[tone])} />}
        <h2 id={titleId} className="ugcs-type-title-section">
          {title}
        </h2>
        {code && <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{code}</span>}
        {closeButton && (
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        )}
      </header>
      <div className={styles.dialogBody}>
        <div className={cx(styles.muted, 'ugcs-type-body-default')}>{children}</div>
        {critical?.checks && (
          <ul className={styles.checks}>
            {critical.checks.map((c) => (
              <li key={c.text} className="ugcs-type-body-dense">
                <StatusGlyph level={c.level} size={14} label={c.level} />
                {c.text}
              </li>
            ))}
          </ul>
        )}
      </div>
      <footer className={cx(styles.dialogFooter, footer !== undefined && styles.dialogFooterRule)}>
        {footer ?? (
          <>
            <Button onClick={onCancel ?? onClose}>{cancelLabel}</Button>
            {critical ? (
              <HoldButton onConfirm={() => onConfirm?.()}>{critical.holdLabel}</HoldButton>
            ) : (
              confirmLabel && (
                <Button variant="primary" disabled={confirmDisabled} onClick={onConfirm}>
                  {confirmLabel}
                </Button>
              )
            )}
          </>
        )}
      </footer>
    </dialog>
  );
}
