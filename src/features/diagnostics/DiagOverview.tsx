import type { ReactNode } from 'react';
import { VitalsTile } from '@/ui/instruments';
import { Button, CapabilityState, Table, type Column } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { DiagnosticsSnapshot, Subsystem } from '@/services/types';
import { hhmm } from './model';
import { LineChart, type SeriesTone } from './LineChart';
import styles from './Diagnostics.module.css';

/** Vibration above this is "bad" in ArduPilot's guidance; the tile bar spans 0–60 m/s². */
const VIBE_BAD = 60;

function Card({
  title,
  tag,
  legend,
  children,
}: {
  title: string;
  tag: string;
  legend: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.card} aria-label={title}>
      <header className={styles.cardHead}>
        <h3 className={cx(styles.flush, 'ugcs-type-title-pane-header')}>{title}</h3>
        <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{tag}</span>
      </header>
      <div className={styles.cardBody}>{children}</div>
      <div className={styles.legend}>{legend}</div>
    </section>
  );
}

function Key({ tone, name, value }: { tone: SeriesTone; name: string; value: string }) {
  return (
    <span className={styles.key}>
      <span className={cx(styles.swatch, styles[tone])} aria-hidden />
      <span className="ugcs-type-body-dense">{name}</span>
      <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>{value}</span>
    </span>
  );
}

/**
 * Diagnostics overview (DIA-01 v2, Figma 107:2949): health vitals, link and
 * vibration over the last ten minutes, and subsystem health.
 */
export function DiagOverview({
  snap,
  paused,
  onPause,
  onSnapshot,
}: {
  snap: DiagnosticsSnapshot;
  paused: boolean;
  onPause: () => void;
  onSnapshot: () => void;
}) {
  const v = snap.vibration;
  const columns: Column<Subsystem>[] = [
    { key: 'name', header: 'SUBSYSTEM', type: 'ugcs-type-body-dense', render: (s) => s.name },
    {
      key: 'state',
      header: 'STATE',
      width: 152,
      render: (s) => <CapabilityState state={s.state} />,
    },
    {
      key: 'rate',
      header: 'RATE',
      width: 132,
      type: 'ugcs-type-readout-s',
      render: (s) => (
        <span className={cx(s.state === 'degraded' && styles.caution)}>{s.rate ?? '—'}</span>
      ),
    },
    {
      key: 'last',
      header: 'LAST',
      width: 112,
      type: 'ugcs-type-readout-xs',
      tone: 'muted',
      render: (s) => (s.lastS === null ? '—' : `${s.lastS.toFixed(s.lastS >= 10 ? 0 : 1)} s`),
    },
    {
      key: 'detail',
      header: 'DETAIL',
      width: 372,
      type: 'ugcs-type-readout-xs',
      render: (s) => s.detail,
    },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={styles.pageText}>
          <h2 className={cx(styles.flush, 'ugcs-type-title-panel')}>Overview</h2>
          <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>
            Health of the vehicle, the links and UGCS itself.
          </p>
        </div>
        <Button size="sm" icon="download" onClick={onSnapshot}>
          Snapshot
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={paused ? 'play' : 'pause'}
          className={styles.accentGhost}
          onClick={onPause}
        >
          {paused ? 'Resume updates' : 'Pause updates'}
        </Button>
      </header>

      <div className={styles.stats}>
        <VitalsTile
          icon="gauge"
          label="Loop rate"
          meta={`target ${snap.loop.targetHz}`}
          value={String(snap.loop.hz)}
          unit="Hz"
          bar={snap.loop.hz / snap.loop.targetHz}
          level={snap.loop.hz < snap.loop.targetHz * 0.9 ? 'caution' : undefined}
        />
        <VitalsTile
          icon="activity"
          label="CPU load"
          meta="autopilot"
          value={String(snap.cpuPct)}
          unit="%"
          bar={snap.cpuPct / 100}
        />
        <VitalsTile
          icon="circle-check"
          label="EKF"
          meta={`innov. ${snap.ekf.innovation.toFixed(2)}`}
          value={snap.ekf.ok ? 'OK' : 'Check'}
          level={snap.ekf.ok ? undefined : 'warning'}
        />
        <VitalsTile
          icon="triangle-alert"
          label="Vibration Z"
          meta={`limit ${v.limit}`}
          value={String(v.z)}
          unit="m/s²"
          bar={v.z / VIBE_BAD}
          level={v.z > v.limit ? 'caution' : undefined}
        />
        <VitalsTile
          icon="wifi"
          label="Link quality"
          meta={`${snap.link.lossPct.toFixed(1)} % loss`}
          value={snap.link.qualityPct.toFixed(1)}
          unit="%"
          bar={snap.link.qualityPct / 100}
        />
        <VitalsTile
          icon="download"
          label="Log"
          meta={snap.log.writing ? 'writing' : 'idle'}
          value={snap.log.sizeMb.toFixed(1)}
          unit="MB"
        />
      </div>

      <div className={styles.charts}>
        <Card
          title="Link · last 10 min"
          tag="DIA-04"
          legend={
            <>
              <Key tone="accent" name="RSSI" value={`${snap.link.rssiDbm} dBm`.replace('-', '−')} />
              <Key tone="primary" name="Latency" value={`${Math.round(snap.link.latencyMs)} ms`} />
              {snap.spike && <Key tone="caution" name="Spike" value={hhmm(snap.spike.time)} />}
            </>
          }
        >
          <LineChart
            label="Link RSSI and latency, last 10 minutes"
            series={[
              { id: 'rssi', values: snap.series.rssi, range: [-80, -50], tone: 'accent' },
              { id: 'latency', values: snap.series.latency, range: [-200, 450], tone: 'primary' },
            ]}
          />
        </Card>
        <Card
          title="Vibration · last 10 min"
          tag="m/s²"
          legend={
            <>
              <Key tone="accent" name="X" value={String(v.x)} />
              <Key tone="primary" name="Y" value={String(v.y)} />
              <Key
                tone="caution"
                name="Z"
                value={v.z > v.limit ? `${v.z} · above ${v.limit}` : String(v.z)}
              />
            </>
          }
        >
          <LineChart
            label="Vibration X, Y and Z, last 10 minutes"
            limit={{ value: v.limit, range: [0, 50] }}
            series={[
              { id: 'z', values: snap.series.vibZ, range: [0, 50], tone: 'caution' },
              { id: 'y', values: snap.series.vibY, range: [0, 50], tone: 'primary' },
              { id: 'x', values: snap.series.vibX, range: [0, 50], tone: 'accent' },
            ]}
          />
        </Card>
      </div>

      <div className={styles.table}>
        <Table
          aria-label="Subsystems"
          columns={columns}
          rows={snap.subsystems}
          rowKey={(s) => s.id}
        />
      </div>
    </div>
  );
}
