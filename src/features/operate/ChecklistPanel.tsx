import { useState } from 'react';
import { Spine, SpineItem } from '@/ui/instruments';
import { Button, HoldButton, ProgressBar, StatusBadge, TextField } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { Checklist, Mission, Telemetry, VehicleInfo } from '@/services/types';
import { checklistRows, passedCount, readyToArm } from './checklist';
import styles from './Operate.module.css';

export interface ChecklistPanelProps {
  vehicle: VehicleInfo;
  checklist: Checklist;
  mission: Mission | undefined;
  telemetry: Telemetry;
  onMarkDone: () => void;
  onSkip: (reason: string) => void;
  onSelect: (id: string) => void;
  onArm: () => void;
}

/**
 * Pre-operation checklist (OPS-14 v2, Figma 102:15901): replaces the mission
 * spine while disarmed. Hold to arm unlocks when every required check passes
 * or is skipped with a reason.
 */
export function ChecklistPanel({
  vehicle,
  checklist: c,
  mission,
  telemetry,
  onMarkDone,
  onSkip,
  onSelect,
  onArm,
}: ChecklistPanelProps) {
  const [skipping, setSkipping] = useState(false);
  const [reason, setReason] = useState('');
  const { rows, more } = checklistRows(c, telemetry.time);
  const passed = passedCount(c);
  const ready = readyToArm(c);
  const active = c.items.find((i) => i.id === c.activeId);
  const lost = telemetry.link.state === 'lost';
  const canMark = !!active && active.mode === 'manual' && active.state === 'pending';

  return (
    <aside className={styles.spinePanel} aria-label={c.name}>
      <header className={cx(styles.spineHeader, styles.checklistHeader)}>
        <div className={styles.spineTitle}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>{c.name}</span>
          <StatusBadge level={ready ? 'nominal' : 'caution'}>
            {ready ? 'Ready' : 'Not ready'}
          </StatusBadge>
        </div>
        <span className="ugcs-type-title-section">
          {vehicle.name}
          {mission ? ` · ${mission.name}` : ''}
        </span>
        <div className={styles.spineProgress}>
          <span className="ugcs-type-display-m">{passed}</span>
          <span className={cx(styles.muted, 'ugcs-type-readout-s')}>/ {c.items.length} checks</span>
          <span className={styles.grow} />
          <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{c.profileLabel}</span>
        </div>
        <ProgressBar
          label="Checks passed"
          value={c.items.length ? passed / c.items.length : 0}
          status={ready ? 'default' : 'caution'}
        />
      </header>
      <div className={cx(styles.spineList, styles.checklistList)}>
        <Spine label={`${c.name} items`}>
          {rows.map((r, i) => (
            <SpineItem
              key={r.key}
              state={r.state}
              tone={r.tone}
              number={r.number}
              title={r.title}
              detail={r.detail}
              facts={r.facts}
              first={i === 0}
              last={i === rows.length - 1 && !more}
              onSelect={() => onSelect(r.key)}
            />
          ))}
        </Spine>
        {more && <div className={cx(styles.more, 'ugcs-type-body-dense')}>{more}</div>}
      </div>
      <footer className={styles.checklistActions}>
        {skipping ? (
          <form
            className={styles.skipForm}
            onSubmit={(e) => {
              e.preventDefault();
              onSkip(reason);
              setSkipping(false);
              setReason('');
            }}
          >
            <TextField
              label={`Skip “${active?.title ?? ''}” because`}
              value={reason}
              autoFocus
              placeholder="Reason for the flight log"
              onChange={(e) => setReason(e.target.value)}
            />
            <div className={styles.checklistRow}>
              <Button type="submit" variant="primary" disabled={!reason.trim()}>
                Skip check
              </Button>
              <Button variant="ghost" onClick={() => setSkipping(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className={styles.checklistRow}>
            <Button variant="primary" icon="check" disabled={!canMark} onClick={onMarkDone}>
              Mark done
            </Button>
            <Button variant="ghost" disabled={!active} onClick={() => setSkipping(true)}>
              Skip…
            </Button>
          </div>
        )}
        <HoldButton disabled={!ready || lost} onConfirm={onArm}>
          Hold to arm
        </HoldButton>
        <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
          Arming unlocks when every required check passes or is skipped with a reason. Skips go to
          the flight log.
        </span>
      </footer>
    </aside>
  );
}
