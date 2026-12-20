import { useEffect, useRef, useState } from 'react';
import { Spine, SpineItem } from '@/ui/instruments';
import { Button, IconButton, ProgressBar, StatusBadge } from '@/ui/primitives';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { configBackend } from '@/services/config';
import type { CalibrationProgress, VehicleCategory, VehicleSetup } from '@/services/types';
import { useConfigStore } from '@/state/config';
import { useInteractionStore } from '@/state/interaction';
import styles from './Configure.module.css';

const ROTATE = 2;

interface Step {
  title: string;
  instruction: string;
  detail: (c: CalibrationProgress | undefined, done: boolean) => string;
  next: string;
}

const pct = (x: number | undefined) => `${Math.round((x ?? 0) * 100)} %`;

const STEPS: Step[] = [
  {
    title: 'Props off & level',
    instruction: 'Remove the propellers and set the vehicle level',
    detail: (_c, done) => (done ? 'confirmed' : 'confirm to continue'),
    next: 'Next',
  },
  {
    title: 'Move away from metal',
    instruction: 'Move the vehicle away from metal, cars and power cables',
    detail: (_c, done) => (done ? 'confirmed' : 'check surroundings'),
    next: 'Next',
  },
  {
    title: 'Rotate · all axes',
    instruction: 'Rotate the vehicle through every orientation',
    detail: (c) => (c ? `C1 ${pct(c.progress[0])} · C2 ${pct(c.progress[1])}` : 'waiting'),
    next: 'Next',
  },
  {
    title: 'Check fitness',
    instruction: 'Check how well the samples fit',
    detail: (c) => c?.fit ?? 'auto',
    next: 'Next',
  },
  {
    title: 'Write offsets',
    instruction: 'Write the new offsets to the vehicle',
    detail: (_c, done) => (done ? 'written' : 'needs confirmation'),
    next: 'Write offsets',
  },
  {
    title: 'Reboot',
    instruction: 'Reboot the autopilot to apply the offsets',
    detail: (_c, done) => (done ? 'done' : 'required'),
    next: 'Reboot',
  },
];

/** 46 orientations on the sphere (Fibonacci lattice), projected with a tilt. */
const SAMPLES = Array.from({ length: 46 }, (_, k) => {
  const y = 1 - (2 * (k + 0.5)) / 46;
  const r = Math.sqrt(1 - y * y);
  const a = k * 2.399963;
  const x = Math.cos(a) * r;
  const z = Math.sin(a) * r;
  const tilt = 0.35;
  return {
    x: 150 + 110 * x,
    y: 120 - 110 * (y * Math.cos(tilt) - z * Math.sin(tilt)),
    order: (a % 6.283) / 6.283,
  };
});

function Sphere({ progress }: { progress: number }) {
  return (
    <svg
      className={styles.sphere}
      viewBox="0 0 300 240"
      width={300}
      height={240}
      role="img"
      aria-label={`Coverage ${Math.round(progress * 100)} %`}
    >
      <circle className={styles.sphereLine} cx={150} cy={120} r={110} />
      <ellipse className={styles.sphereLine} cx={150} cy={120} rx={110} ry={36} />
      <ellipse className={styles.sphereLine} cx={150} cy={120} rx={36} ry={110} />
      {SAMPLES.map((s, k) => (
        <circle
          key={k}
          className={s.order < progress ? styles.sampleDone : styles.sampleMissing}
          cx={s.x}
          cy={s.y}
          r={3}
        />
      ))}
    </svg>
  );
}

/**
 * Compass calibration wizard (CFG-05 v2, Figma 105:2866). Blocked while armed;
 * resumes at the rotate step when sampling is already running.
 */
export function CalibrationDialog({
  vehicleId,
  category,
  setup,
  armed,
  onClose,
}: {
  vehicleId: string;
  category: VehicleCategory;
  setup: VehicleSetup;
  armed: boolean;
  onClose: () => void;
}) {
  const cal = useConfigStore((s) => s.calibration[vehicleId]);
  const [step, setStep] = useState(0);
  // Sampling already under way (wizard reopened mid-run): resume at the rotate step.
  if (step < ROTATE && cal?.state === 'sampling') setStep(ROTATE);
  const [busy, setBusy] = useState(false);
  const b = configBackend();

  // Modal like the Dialog primitive: focus is trapped; Esc cancels sampling and closes.
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const cancel = () => {
    void b.cancelCalibration(vehicleId);
    onClose();
  };

  const ready =
    !armed &&
    !busy &&
    (step !== ROTATE || cal?.state === 'complete') &&
    (step !== ROTATE + 1 || cal?.fit === 'good');
  const current: Step = STEPS[Math.min(step, STEPS.length - 1)] ?? (STEPS[0] as Step);
  const progress = cal?.progress ?? [0, 0];
  const coverage = Math.min(...progress);

  const next = async () => {
    if (step === 1) void b.startCalibration(vehicleId);
    if (step === 4) {
      setBusy(true);
      const s = await b.acceptCalibration(vehicleId);
      useConfigStore.getState().setSetup(vehicleId, s);
      setBusy(false);
    }
    if (step === 5) {
      // The reboot itself runs in DLG-09 (sent → heartbeat → reconnect & verify).
      useConfigStore.getState().clearCalibration(vehicleId);
      useInteractionStore.getState().set({ rebooting: vehicleId });
      onClose();
      return;
    }
    setStep((s) => s + 1);
  };

  return (
    <dialog
      ref={ref}
      className={styles.calibration}
      aria-label="Calibration · Compass"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <header className={styles.calHead}>
        <div className={styles.calTitle}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>
            Calibration · Compass
          </span>
          <span className={styles.grow} />
          <StatusBadge level="info">{`Step ${step + 1} of ${STEPS.length}`}</StatusBadge>
          <IconButton icon="x" size="sm" label="Close calibration" onClick={cancel} />
        </div>
        <h2 className={cx(styles.flush, 'ugcs-type-title-section')}>{current.instruction}</h2>
      </header>
      <div className={styles.calBody}>
        <div className={styles.calSteps}>
          <Spine label="Calibration steps">
            {STEPS.map((s, k) => (
              <SpineItem
                key={s.title}
                number={String(k + 1)}
                title={s.title}
                detail={s.detail(cal, k < step)}
                state={k < step ? 'done' : k === step ? 'active' : 'next'}
                facts={
                  k === step && k === ROTATE
                    ? [
                        { label: 'C1', value: pct(progress[0]) },
                        { label: 'C2', value: pct(progress[1]) },
                        { label: 'FIT', value: cal?.fit ?? '—' },
                      ]
                    : undefined
                }
                first={k === 0}
                last={k === STEPS.length - 1}
              />
            ))}
          </Spine>
        </div>
        <div className={styles.calLive}>
          <div className={styles.sphereWrap}>
            <Sphere progress={coverage} />
            <span className={styles.sphereIcon} aria-hidden>
              <Icon name={`vehicle/${category}`} size="lg" />
            </span>
          </div>
          <div className={styles.calProgress}>
            {['Compass 1 · external', 'Compass 2 · internal'].map((name, k) => (
              <div key={name} className={styles.calCompass}>
                <div className={styles.calCompassHead}>
                  <span className={cx(styles.muted, 'ugcs-type-body-dense')}>{name}</span>
                  <span className={styles.grow} />
                  <span className="ugcs-type-readout-s">{pct(progress[k])}</span>
                </div>
                <ProgressBar label="Calibration progress" value={progress[k] ?? 0} />
              </div>
            ))}
          </div>
          <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>
            Cyan dots are samples collected; magenta dots are orientations still missing. Rotate
            slowly: nose down, nose up, then each side.
            {setup.compassCalibrated ? ' The last calibration was accepted.' : ''}
          </p>
        </div>
      </div>
      <footer className={styles.calFoot}>
        <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
          {armed ? 'Calibration is blocked while armed.' : 'Keep the vehicle still between steps.'}
        </span>
        <span className={styles.grow} />
        <Button variant="ghost" className={styles.accentGhost} onClick={cancel}>
          Cancel
        </Button>
        <Button
          icon="rotate-ccw"
          disabled={armed || step !== ROTATE}
          onClick={() => void b.startCalibration(vehicleId)}
        >
          Restart step
        </Button>
        <Button
          variant={ready ? 'primary' : 'secondary'}
          icon="chevron-right"
          disabled={!ready}
          onClick={() => void next()}
        >
          {current.next}
        </Button>
      </footer>
    </dialog>
  );
}
