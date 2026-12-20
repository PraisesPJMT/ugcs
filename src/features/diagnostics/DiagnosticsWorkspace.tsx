import { useEffect, useState } from 'react';
import { SectionList } from '@/ui/shell';
import { navigate } from '@/app/router';
import { diagnosticsBackend } from '@/services/diagnostics';
import { downloadText } from '@/services/files';
import type { DiagnosticsSnapshot, LogEvent } from '@/services/types';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { DiagOverview } from './DiagOverview';
import { EventLog } from './EventLog';
import { diagnosticsSection, logCsv } from './model';
import styles from './Diagnostics.module.css';

/** Snapshot refresh while updates run. */
const POLL_MS = 2000;

const SECTIONS = [
  { value: 'overview', label: 'Overview' },
  { value: 'telemetry', label: 'Telemetry inspector' },
  { value: 'messages', label: 'Messages' },
  { value: 'links', label: 'Link statistics' },
  { value: 'video', label: 'Video diagnostics' },
  { value: 'events', label: 'Event log' },
  { value: 'logs', label: 'Logs' },
  { value: 'plotter', label: 'Telemetry plotter' },
] as const;
type Section = (typeof SECTIONS)[number]['value'];
const BUILT: readonly Section[] = ['overview', 'events'];

/** Diagnostics workspace (DIA-01, DIA-06). */
export function DiagnosticsWorkspace({ sub }: { sub: string | undefined }) {
  const section = diagnosticsSection(sub);
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const record = useVehiclesStore((s) => s.records.find((r) => r.vehicleId === vehicle?.id));
  const id = vehicle?.id;
  const [snap, setSnap] = useState<DiagnosticsSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const [log, setLog] = useState<LogEvent[]>([]);

  // Health snapshot, refreshed until paused.
  useEffect(() => {
    if (!id || paused) return undefined;
    const b = diagnosticsBackend();
    const read = () => void b.getSnapshot(id).then(setSnap);
    read();
    const timer = window.setInterval(read, POLL_MS);
    return () => window.clearInterval(timer);
  }, [id, paused]);

  // Session log plus events as they happen.
  useEffect(() => {
    if (!id) return undefined;
    const b = diagnosticsBackend();
    let off: (() => void) | undefined;
    let live = true;
    void b.listLog(id).then((l) => live && setLog(l));
    void b
      .onLogEvent((e) => {
        if (e.vehicleId === id) setLog((l) => (l.some((x) => x.id === e.id) ? l : [e, ...l]));
      })
      .then((u) => {
        if (live) off = u;
        else u();
      });
    return () => {
      live = false;
      off?.();
    };
  }, [id]);

  // File names carry the time of the export (taken when the button is pressed).
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

  return (
    <div className={styles.workspace}>
      <SectionList
        title="Diagnostics"
        value={section}
        onChange={(v) => navigate(v === 'overview' ? '/diagnostics' : `/diagnostics/${v}`)}
        sections={SECTIONS.map((s) => ({
          ...s,
          ...(BUILT.includes(s.value)
            ? {}
            : { disabled: true, reason: `${s.label} is not available yet` }),
        }))}
      />
      {section === 'events' ? (
        <EventLog
          events={log}
          vehicle={vehicle ? `${vehicle.name} · SYS ${record?.sysId ?? '—'}` : '—'}
          onExport={(rows) => downloadText(`ugcs-events-${stamp()}.csv`, logCsv(rows), 'text/csv')}
        />
      ) : (
        snap && (
          <DiagOverview
            snap={snap}
            paused={paused}
            onPause={() => setPaused((p) => !p)}
            onSnapshot={() =>
              downloadText(
                `ugcs-diagnostics-${stamp()}.json`,
                JSON.stringify(snap, null, 2),
                'application/json',
              )
            }
          />
        )
      )}
    </div>
  );
}
