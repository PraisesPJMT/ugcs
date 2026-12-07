import { useEffect, useState } from 'react';
import { Spine, SpineItem } from '@/ui/instruments';
import { Button, Dialog, HoldButton, KeyValueList, ProgressBar } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import { navigate } from '@/app/router';
import { changedSeqs } from '@/features/plan/model';
import { configBackend } from '@/services/config';
import { missionBackend } from '@/services/missions';
import { windowControls } from '@/services/window';
import type { Telemetry, VehicleInfo } from '@/services/types';
import { useConfigStore } from '@/state/config';
import { useInteractionStore } from '@/state/interaction';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { cancelSwitch, confirmSwitch } from './actions';
import styles from './Dialogs.module.css';

const hhmm = (t: number) => new Date(t).toISOString().slice(11, 16);

/* ------------------------------------------------------------------ DLG-05 */

/** Leaving Plan with unsaved edits (DLG-05): discard, keep as draft or save. */
function UnsavedPlanDialog() {
  const leavingTo = useInteractionStore((s) => s.leavingTo);
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const draft = useMissionStore((s) => (vehicle ? s.drafts[vehicle.id] : undefined));
  const saved = useMissionStore((s) => (vehicle ? s.saved[vehicle.id] : undefined));
  if (!leavingTo || !draft || !saved) return null;
  const changed = changedSeqs({ ...draft, uploaded: saved.items });
  const close = () => useInteractionStore.getState().set({ leavingTo: null });
  const leave = () => {
    close();
    navigate(leavingTo, { force: true });
  };
  return (
    <Dialog
      open
      title="Unsaved changes"
      icon="triangle-alert"
      code="DLG-05"
      width={420}
      closeButton={false}
      onClose={close}
      footer={
        <>
          <Button
            variant="ghost"
            className={styles.accent}
            onClick={() => {
              useMissionStore.getState().setDraft(saved);
              leave();
            }}
          >
            Discard
          </Button>
          <Button onClick={leave}>Keep draft</Button>
          <Button
            variant="primary"
            onClick={() =>
              void missionBackend()
                .saveDraft(draft)
                .then((d) => {
                  useMissionStore.getState().setDraft(d);
                  leave();
                })
            }
          >
            Save
          </Button>
        </>
      }
    >
      <p className={styles.flush}>
        “{draft.name}” has{' '}
        {changed.length === 1 ? '1 change that is' : `${changed.length || 'some'} changes that are`}{' '}
        not saved. Leaving Plan keeps them as a draft on this computer.
      </p>
      <KeyValueList
        rows={[
          ['Changed', changed.length ? `Items ${changed.join(', ')}` : 'Mission settings'],
          ['Draft saved', hhmm(saved.savedAt)],
        ]}
      />
    </Dialog>
  );
}

/* ------------------------------------------------------------------ DLG-07 */

function summary(t: Telemetry | undefined, seq?: string) {
  if (!t) return 'no link';
  return [t.modeShort, seq, `${Math.round(t.battery?.pct ?? 0)} %`].filter(Boolean).join(' · ');
}

/** Switching vehicle while the current one is armed (DLG-07). */
function SwitchVehicleDialog() {
  const switchTo = useInteractionStore((s) => s.switchTo);
  const vehicles = useVehiclesStore((s) => s.vehicles);
  const from = useVehiclesStore(selectSelectedVehicle);
  const fleet = useTelemetryStore((s) => s.byVehicle);
  const missions = useMissionStore((s) => s.byVehicle);
  const to = vehicles.find((v) => v.id === switchTo);
  if (!from || !to) return null;
  const seq = (v: VehicleInfo) => {
    const m = missions[v.id];
    return m ? `${m.currentSeq}/${m.items.length}` : undefined;
  };
  const tf = fleet[from.id];
  return (
    <Dialog
      open
      title="Switch vehicle while armed?"
      icon={`vehicle/${from.category}`}
      code="DLG-07"
      tone="caution"
      width={440}
      closeButton={false}
      onClose={cancelSwitch}
      footer={
        <>
          <Button variant="ghost" className={styles.accent} onClick={cancelSwitch}>
            Cancel
          </Button>
          <Button variant="primary" onClick={confirmSwitch}>{`Switch to ${to.name}`}</Button>
        </>
      }
    >
      <p className={styles.flush}>
        {from.name} stays armed in {tf?.modeShort ?? 'its mode'}
        {missions[from.id] ? ' and keeps running its mission' : ''}. Its alerts still reach you; its
        controls move to the background.
      </p>
      <div className={styles.switchCards}>
        <div className={styles.switchCard}>
          <span className={cx(styles.muted, 'ugcs-type-label-micro')}>FROM</span>
          <span className="ugcs-type-body-emphasis">{from.name}</span>
          <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{summary(tf, seq(from))}</span>
        </div>
        <div className={cx(styles.switchCard, styles.switchTo)}>
          <span className={cx(styles.muted, 'ugcs-type-label-micro')}>TO</span>
          <span className="ugcs-type-body-emphasis">{to.name}</span>
          <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>
            {summary(fleet[to.id], seq(to))}
          </span>
        </div>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ DLG-08 */

/** Closing UGCS while vehicles are armed (DLG-08): hold to quit. */
function QuitDialog() {
  const open = useInteractionStore((s) => s.quitRequested);
  const vehicles = useVehiclesStore((s) => s.vehicles);
  const fleet = useTelemetryStore((s) => s.byVehicle);
  const params = useConfigStore((s) => s.params);
  if (!open) return null;
  const armed = vehicles.filter((v) => fleet[v.id]?.armed);
  const gcs = (v: VehicleInfo) => {
    const p = params[v.id];
    const fs = p?.find((x) => x.name === 'FS_GCS_ENABLE');
    const timeout = p?.find((x) => x.name === 'FS_GCS_TIMEOUT')?.value;
    if (!fs) return null;
    const label = fs.options?.find((o) => o.value === fs.value)?.label ?? String(fs.value);
    return {
      on: fs.value !== 0,
      text: fs.value ? `GCS failsafe → ${label}` : 'GCS failsafe off',
      timeout,
    };
  };
  const triggers = armed.map((v) => ({ v, g: gcs(v) })).filter((x) => x.g?.on);
  const close = () => useInteractionStore.getState().set({ quitRequested: false });
  return (
    <Dialog
      open
      title={`Quit while ${armed.length} vehicle${armed.length === 1 ? ' is' : 's are'} armed?`}
      icon="power"
      code="DLG-08"
      tone="critical"
      width={520}
      closeButton={false}
      onClose={close}
      footer={
        <>
          <Button onClick={close}>Stay</Button>
          <HoldButton onConfirm={() => void windowControls.close()}>Hold to quit</HoldButton>
        </>
      }
    >
      <p className={styles.flush}>
        Closing UGCS stops telemetry, video and failsafe monitoring from this station. Vehicles
        continue on their own failsafes
        {triggers.length
          ? `; GCS-loss failsafe triggers on ${triggers.map((t) => `${t.v.name} in ${t.g?.timeout ?? '?'} s`).join(', ')}.`
          : '.'}
      </p>
      <KeyValueList
        rows={armed.map((v) => {
          const t = fleet[v.id];
          const g = gcs(v);
          const extra = g ? g.text : v.capabilities.includes('tether') ? 'tether' : null;
          return [v.name, [t?.modeShort, extra].filter(Boolean).join(' · ')] as [string, string];
        })}
      />
    </Dialog>
  );
}

/* ------------------------------------------------------------------ DLG-09 */

/** Simulated reconnect after a reboot: heartbeat back after this long, then parameters. */
const HEARTBEAT_AFTER_S = 3;
const PARAMS_S = 1.5;

/** Rebooting a vehicle (DLG-09): sent, waiting for the heartbeat, reconnect and verify. */
function RebootDialog() {
  const vehicleId = useInteractionStore((s) => s.rebooting);
  const vehicle = useVehiclesStore((s) => s.vehicles.find((v) => v.id === vehicleId));
  const setup = useConfigStore((s) => (vehicleId ? s.setup[vehicleId] : undefined));
  const [elapsed, setElapsed] = useState(0);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!vehicleId) return undefined;
    let live = true;
    const start = performance.now();
    void configBackend()
      .reboot(vehicleId)
      .then(() => live && setSent(true));
    const timer = window.setInterval(() => setElapsed((performance.now() - start) / 1000), 100);
    return () => {
      live = false;
      window.clearInterval(timer);
      setSent(false);
      setElapsed(0);
    };
  }, [vehicleId]);

  const close = () => useInteractionStore.getState().set({ rebooting: null });
  const reading = Math.max(0, Math.min(1, (elapsed - HEARTBEAT_AFTER_S) / PARAMS_S));
  const done = sent && reading >= 1;
  // Back online and verified: the dialog closes itself.
  useEffect(() => {
    if (done) useInteractionStore.getState().set({ rebooting: null });
  }, [done]);
  if (!vehicleId || !vehicle) return null;
  const step = !sent ? 0 : elapsed < HEARTBEAT_AFTER_S ? 1 : 2;
  const steps = [
    { title: 'Reboot sent', detail: sent ? 'PREFLIGHT_REBOOT · accepted' : 'sending…' },
    {
      title: 'Waiting for heartbeat',
      detail:
        step === 1
          ? `${Math.floor(elapsed)} s · usually 20–30 s`
          : step > 1
            ? 'heartbeat received'
            : 'after the reboot',
    },
    {
      title: 'Reconnect & verify',
      detail: `params re-read · ${(setup?.paramCount ?? 0).toLocaleString('en-GB')}`,
    },
  ];
  return (
    <Dialog
      open
      title={`Reboot ${vehicle.name}`}
      icon="refresh"
      code="DLG-09"
      tone="caution"
      width={460}
      closeButton={false}
      onClose={close}
      footer={
        <>
          <Button variant="ghost" className={styles.accent} onClick={close}>
            Run in background
          </Button>
          <Button onClick={close}>Cancel wait</Button>
        </>
      }
    >
      <p className={styles.flush}>
        Needed to apply compass offsets. The vehicle is disarmed. UGCS reconnects automatically.
      </p>
      <Spine label="Reboot steps">
        {steps.map((s, k) => (
          <SpineItem
            key={s.title}
            number={String(k + 1)}
            title={s.title}
            detail={s.detail}
            state={k < step ? 'done' : k === step ? 'active' : 'next'}
            first={k === 0}
            last={k === steps.length - 1}
          />
        ))}
      </Spine>
      <ProgressBar label="Downloading parameters" value={step === 2 ? reading : undefined} />
    </Dialog>
  );
}

/** Confirmations over the main window (dialog sheet 109:6786). */
export function GlobalDialogs() {
  return (
    <>
      <UnsavedPlanDialog />
      <SwitchVehicleDialog />
      <QuitDialog />
      <RebootDialog />
    </>
  );
}
