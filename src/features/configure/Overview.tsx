import { VitalsTile } from '@/ui/instruments';
import { Button, CapabilityState, InlineMessage } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { Param, VehicleInfo, VehicleSetup } from '@/services/types';
import { RESERVE_PCT } from '@/features/plan/model';
import {
  failsafeRows,
  gcsFailsafeOff,
  setupProgress,
  valueOf,
  type Draft,
  type SetupStep,
} from './model';
import styles from './Configure.module.css';

const CATEGORY: Record<string, string> = {
  multirotor: 'Multirotor',
  helicopter: 'Helicopter',
  'fixed-wing': 'Fixed-wing',
  vtol: 'VTOL',
};

function Section({
  title,
  tag,
  children,
}: {
  title: string;
  tag: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.card} aria-label={title}>
      <header className={styles.cardHead}>
        <h3 className={cx(styles.flush, 'ugcs-type-title-pane-header')}>{title}</h3>
        <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{tag}</span>
      </header>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: { key: string; value: string; pending?: boolean }[] }) {
  return (
    <dl className={styles.rows}>
      {rows.map((r) => (
        <div key={r.key} className={styles.row}>
          <dt className={cx(styles.muted, 'ugcs-type-body-dense')}>{r.key}</dt>
          <dd className={cx(r.pending && styles.pending, 'ugcs-type-readout-s')}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Configure overview (CFG-01 v2, Figma 105:1578): what is configured on the
 * vehicle and what still needs attention. Pending values show in magenta.
 */
export function Overview({
  vehicle,
  params,
  draft,
  setup,
  steps,
  fenceVertices,
  onRefresh,
}: {
  vehicle: VehicleInfo;
  params: Param[];
  draft: Draft;
  setup: VehicleSetup;
  steps: SetupStep[];
  fenceVertices: number | null;
  onRefresh: () => void;
}) {
  const progress = setupProgress(steps);
  const pending = Object.keys(draft).length;
  const issues = setup.sensors.filter((s) => s.state !== 'available');
  const v = (n: string) => valueOf(params, draft, n);
  const cls = params.find((p) => p.name === 'FRAME_CLASS');
  const type = params.find((p) => p.name === 'FRAME_TYPE');
  const label = (p: Param | undefined, x: number | undefined) =>
    p?.options?.find((o) => o.value === x)?.label ?? '';
  const capacity = v('BATT_CAPACITY');

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={styles.pageText}>
          <h2 className={cx(styles.flush, 'ugcs-type-title-panel')}>Overview</h2>
          <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>
            What is configured on this vehicle, and what still needs attention. Changes are written
            only after review.
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          icon="refresh"
          className={styles.accentGhost}
          onClick={onRefresh}
        >
          Refresh from vehicle
        </Button>
      </header>

      <div className={styles.stats}>
        <VitalsTile
          icon="circle-check"
          label="Setup"
          meta={progress.toDo ? `${progress.toDo} to do` : 'complete'}
          value={String(progress.complete)}
          unit={`/ ${progress.total}`}
          bar={progress.complete / progress.total}
        />
        <VitalsTile
          icon="sliders"
          label="Pending writes"
          meta={pending ? 'not written' : 'none'}
          value={String(pending)}
          target={pending > 0}
        />
        <VitalsTile
          icon="triangle-alert"
          label="Sensor issues"
          meta={issues.map((s) => s.id).join(' · ') || 'none'}
          value={String(issues.length)}
          level={issues.length ? 'warning' : undefined}
        />
        <VitalsTile
          icon="download"
          label="Firmware"
          meta={`${setup.firmware.name} ${setup.firmware.channel}`}
          value={setup.firmware.version}
        />
      </div>

      <div className={styles.columns}>
        <div className={styles.column}>
          <Section title="Vehicle" tag="CFG-01">
            <Rows
              rows={[
                {
                  key: 'Frame',
                  value: `${label(cls, v('FRAME_CLASS'))} ${label(type, v('FRAME_TYPE'))} · ${setup.frameSizeMm} mm`,
                  pending: 'FRAME_CLASS' in draft || 'FRAME_TYPE' in draft,
                },
                {
                  key: 'Autopilot',
                  value: `${setup.autopilot} · ${setup.firmware.name} ${setup.firmware.version}`,
                },
                {
                  key: 'Vehicle class',
                  value: `${CATEGORY[vehicle.category] ?? vehicle.category} (profile)`,
                },
                {
                  key: 'Parameters',
                  value: `${setup.paramCount.toLocaleString('en-GB')}${pending ? ` · ${pending} modified` : ''}`,
                  pending: pending > 0,
                },
              ]}
            />
          </Section>
          <Section title="Sensors" tag="health">
            <ul className={styles.sensors}>
              {setup.sensors.map((s) => (
                <li key={s.id} className={styles.sensor}>
                  <span className="ugcs-type-body-default">{s.name}</span>
                  <span className={styles.grow} />
                  <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{s.detail}</span>
                  <CapabilityState state={s.state} />
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <div className={styles.column}>
          <Section title="Failsafes" tag="CFG-07">
            <Rows rows={failsafeRows(params, draft, fenceVertices)} />
            {gcsFailsafeOff(params, draft) && (
              <div className={styles.cardMessage}>
                <InlineMessage level="warning">
                  GCS failsafe is off. A lost link will not trigger RTL.
                </InlineMessage>
              </div>
            )}
          </Section>
          <Section title="Power" tag="CFG-06">
            <Rows
              rows={[
                ...setup.monitors.map((m, k) => ({ key: `Monitor ${k + 1}`, value: m })),
                {
                  key: 'Capacity',
                  value: `${setup.monitors.length} × ${capacity ?? '—'} mAh`,
                  pending: 'BATT_CAPACITY' in draft,
                },
                { key: 'Reserve', value: `${RESERVE_PCT} %` },
              ]}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}
