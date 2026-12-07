import { useEffect, useRef, useState } from 'react';
import { Button, IconButton, SegmentedControl } from '@/ui/primitives';
import { Spine, SpineItem, VitalsTile } from '@/ui/instruments';
import { cx } from '@/ui/cx';
import { utc } from '@/features/operate/format';
import { vehicleBackend } from '@/services/vehicles';
import type { VehicleInfo } from '@/services/types';
import { RANK, alertCentreRows, type Filter } from './rows';
import { useAlertsStore } from '@/state/alerts';
import styles from './AlertCentre.module.css';

export interface AlertCentreProps {
  vehicle: VehicleInfo;
  onClose: () => void;
}

/**
 * Alert centre (GLB-06 v2, Figma 102:16839): side sheet over the right of the
 * map. Counts, a filter and the session as a time spine.
 */
export function AlertCentre({ vehicle, onClose }: AlertCentreProps) {
  const [filter, setFilter] = useState<Filter>('active');
  const alerts = useAlertsStore((s) => s.alerts).filter((a) => a.vehicleId === vehicle.id);
  const events = useAlertsStore((s) => s.events).filter((e) => e.vehicleId === vehicle.id);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => ref.current?.focus(), []);

  const unacked = alerts.filter((a) => !a.acknowledged);
  const top = [...alerts].sort((a, b) => RANK[b.level] - RANK[a.level])[0];
  const rows = alertCentreRows(alerts, events, filter);

  const exportLog = () => {
    const lines = alertCentreRows(alerts, events, 'all').map(
      (r) => `${new Date(r.time).toISOString()}\t${r.title}\t${r.detail}`,
    );
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${vehicle.name}-session-log.tsv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      ref={ref}
      className={styles.sheet}
      aria-label="Alert centre"
      tabIndex={-1}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Alert centre</span>
          <IconButton icon="x" label="Close alert centre" size="sm" onClick={onClose} />
        </div>
        <h2 className={cx(styles.vehicle, 'ugcs-type-title-section')}>{vehicle.name}</h2>
        <div className={styles.counts}>
          <VitalsTile
            icon="triangle-alert"
            label="Active"
            value={String(alerts.length)}
            level={
              top && top.level !== 'advisory' ? top.level : alerts.length ? 'caution' : 'nominal'
            }
          />
          <VitalsTile icon="bell" label="Unacked" value={String(unacked.length)} />
          <VitalsTile icon="clock" label="Session" value={String(alerts.length + events.length)} />
        </div>
        <SegmentedControl
          aria-label="Show alerts"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'active', label: 'Active' },
            { value: 'acknowledged', label: 'Acknowledged' },
            { value: 'all', label: 'All' },
          ]}
        />
      </header>
      <div className={styles.list}>
        {rows.length ? (
          <Spine label="Session alerts and events">
            {rows.map((r, n) => (
              <SpineItem
                key={r.key}
                state={r.tone ? 'next' : 'done'}
                tone={r.tone}
                number={utc(r.time).slice(0, 5)}
                title={r.title}
                detail={r.detail}
                first={n === 0}
                last={n === rows.length - 1}
              />
            ))}
          </Spine>
        ) : (
          <p className={cx(styles.empty, 'ugcs-type-body-default')}>No acknowledged alerts.</p>
        )}
      </div>
      <footer className={styles.actions}>
        <Button
          icon="check"
          disabled={!unacked.length}
          onClick={() => unacked.forEach((a) => void vehicleBackend().acknowledgeAlert(a.id))}
        >
          Acknowledge all
        </Button>
        <Button variant="ghost" icon="download" onClick={exportLog}>
          Export log
        </Button>
      </footer>
    </aside>
  );
}
