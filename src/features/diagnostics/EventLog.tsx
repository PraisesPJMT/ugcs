import { useState } from 'react';
import { Spine, SpineItem } from '@/ui/instruments';
import {
  Button,
  KeyValueList,
  SearchField,
  SegmentedControl,
  StatusBadge,
  Table,
  type Column,
} from '@/ui/primitives';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import type { LogEvent } from '@/services/types';
import { LEVEL, filterLog, hms, type LogFilter } from './model';
import styles from './Diagnostics.module.css';

/**
 * Event log (DIA-06, Figma 107:3501): everything UGCS and the vehicle
 * reported this session, newest first, with the selected event's detail and,
 * for commands, the trail from sending to the vehicle confirming it.
 */
export function EventLog({
  events,
  vehicle,
  onExport,
}: {
  events: LogEvent[];
  /** "Survey-01 · SYS 1" */
  vehicle: string;
  onExport: (shown: LogEvent[]) => void;
}) {
  const [filter, setFilter] = useState<LogFilter>({ query: '', kind: 'all' });
  const [picked, setPicked] = useState<string | undefined>();
  const rows = filterLog(events, filter);
  // Default to the latest command, as Figma does, else the newest event.
  const selected =
    rows.find((e) => e.id === picked) ?? rows.find((e) => e.level === 'command') ?? rows[0];

  const columns: Column<LogEvent>[] = [
    {
      key: 'time',
      header: 'TIME',
      width: 112,
      type: 'ugcs-type-readout-s',
      render: (e) => hms(e.time),
    },
    {
      key: 'level',
      header: 'LEVEL',
      width: 122,
      render: (e) => <StatusBadge level={LEVEL[e.level].level}>{LEVEL[e.level].text}</StatusBadge>,
    },
    { key: 'source', header: 'SOURCE', width: 162, render: (e) => e.source },
    { key: 'event', header: 'EVENT', render: (e) => e.text },
    {
      key: 'open',
      header: '',
      width: 48,
      render: () => <Icon name="chevron-right" className={styles.muted} />,
    },
  ];

  return (
    <>
      <div className={styles.page}>
        <header className={styles.pageHead}>
          <div className={styles.pageText}>
            <h2 className={cx(styles.flush, 'ugcs-type-title-panel')}>Event log</h2>
            <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>
              Everything UGCS and the vehicle reported this session, newest first. Commands you sent
              are included.
            </p>
          </div>
          <Button size="sm" icon="download" disabled={!rows.length} onClick={() => onExport(rows)}>
            Export CSV
          </Button>
        </header>
        <div className={styles.filters}>
          <div className={styles.search}>
            <SearchField
              label="Search events"
              placeholder="Search events"
              shortcut="Ctrl K"
              value={filter.query}
              onChange={(query) => setFilter((f) => ({ ...f, query }))}
            />
          </div>
          <span className={styles.grow} />
          <SegmentedControl
            aria-label="Show"
            value={filter.kind}
            onChange={(kind) => setFilter((f) => ({ ...f, kind }))}
            options={[
              { value: 'all', label: 'All' },
              { value: 'commands', label: 'Commands' },
              { value: 'alerts', label: 'Alerts' },
            ]}
          />
        </div>
        <div className={styles.table}>
          <Table
            aria-label="Events"
            columns={columns}
            rows={rows}
            rowKey={(e) => e.id}
            selected={selected?.id}
            onSelect={setPicked}
          />
        </div>
      </div>
      {selected && (
        <aside className={styles.detail} aria-label="Event details">
          <header className={styles.detailHead}>
            <div className={styles.detailTitle}>
              <span className={cx(styles.muted, 'ugcs-type-title-pane-header')}>Event</span>
              <span className={styles.grow} />
              <StatusBadge level={LEVEL[selected.level].level}>
                {LEVEL[selected.level].text}
              </StatusBadge>
            </div>
            <h2 className={cx(styles.flush, 'ugcs-type-title-section')}>
              {selected.text.split(' · ')[0]}
            </h2>
          </header>
          <div className={styles.detailBody}>
            <KeyValueList
              rows={[
                ['Time', hms(selected.time, true)],
                ...(selected.operator ? [['Operator', selected.operator] as [string, string]] : []),
                ['Vehicle', vehicle],
                ...(selected.command ? [['Command', selected.command] as [string, string]] : []),
                ...(selected.target ? [['Target', selected.target] as [string, string]] : []),
                ...(selected.result ? [['Result', selected.result] as [string, string]] : []),
                ...(!selected.command ? [['Source', selected.source] as [string, string]] : []),
              ]}
            />
            {selected.trail && (
              <>
                <span className="ugcs-type-title-pane-header">Command trail</span>
                <Spine label="Command trail">
                  {selected.trail.map((s, k, all) => (
                    <SpineItem
                      key={s.offset}
                      number={s.offset}
                      title={s.title}
                      detail={s.detail}
                      state={s.current ? 'active' : 'done'}
                      first={k === 0}
                      last={k === all.length - 1}
                    />
                  ))}
                </Spine>
              </>
            )}
          </div>
        </aside>
      )}
    </>
  );
}
