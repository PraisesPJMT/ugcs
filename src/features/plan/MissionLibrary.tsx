import { useEffect, useMemo, useState } from 'react';
import { Spine, SpineItem, VitalsTile } from '@/ui/instruments';
import {
  Button,
  Dropdown,
  KeyValueList,
  MoreMenu,
  SearchField,
  SegmentedControl,
  StatusBadge,
  Table,
  Tooltip,
  type Column,
} from '@/ui/primitives';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { downloadText, pickTextFile } from '@/services/files';
import { fromWaypoints, toWaypoints } from '@/services/missionFiles';
import { missionBackend } from '@/services/missions';
import { requestSelect } from '@/features/dialogs/actions';
import type { LibraryEntry, VehicleCategory } from '@/services/types';
import { useMissionStore } from '@/state/mission';
import { useVehiclesStore } from '@/state/vehicles';
import { libraryStats, modifiedLabel, filterLibrary, type LibraryFilter } from './library';
import styles from './Library.module.css';

const CATEGORY_LABEL: Partial<Record<VehicleCategory, string>> = {
  multirotor: 'Multirotor',
  'fixed-wing': 'Fixed-wing',
  vtol: 'VTOL',
  'ugv-wheeled': 'Ground vehicle',
  'ugv-tracked': 'Ground vehicle',
  rov: 'ROV',
};

const NOT_YET = 'Creating missions from scratch arrives with the mission editor templates';

type RowAction = 'open' | 'upload' | 'export';

/**
 * Imports a .waypoints file into the selected vehicle's plan draft (the
 * vehicle copy stays as uploaded, so Plan shows every item as changed).
 * Returns a problem to show, or null once Plan has opened.
 */
async function importMission(onOpenInPlan: () => void): Promise<string | null> {
  const file = await pickTextFile('.waypoints,.txt');
  if (!file) return null;
  const { selectedId } = useVehiclesStore.getState();
  const draft = selectedId ? useMissionStore.getState().drafts[selectedId] : undefined;
  if (!draft) return 'Select a vehicle that runs missions before importing.';
  try {
    const m = fromWaypoints(file.text);
    if (!m.items.length) return `${file.name} has no mission items UGCS can show.`;
    useMissionStore.getState().setDraft({
      ...draft,
      name: file.name.replace(/\.[^.]+$/, ''),
      items: m.items,
      home: m.home ?? draft.home,
    });
    onOpenInPlan();
    return null;
  } catch (e) {
    return `Import failed: ${e instanceof Error ? e.message : String(e)}`;
  }
}

function StatusCell({ s }: { s: LibraryEntry['status'] }) {
  switch (s.kind) {
    case 'on-vehicle':
      return <StatusBadge level="nominal">{`On ${s.vehicle}`}</StatusBadge>;
    case 'modified':
      return <StatusBadge level="caution">Modified</StatusBadge>;
    case 'saved':
      return <StatusBadge level="info">Saved</StatusBadge>;
    case 'template':
      return <StatusBadge level="info">Template</StatusBadge>;
  }
}

const km = (m: number | null) => (m === null ? '—' : `${(m / 1000).toFixed(1)} km`);
const min = (s: number | null) => (s === null ? '—' : `${Math.round(s / 60)} min`);

/**
 * Mission library (MIS-08, Figma 110:4794): saved missions, templates and the
 * missions loaded on the fleet, with a detail panel for the selected row.
 */
export function MissionLibrary({ onOpenInPlan }: { onOpenInPlan: () => void }) {
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [filter, setFilter] = useState<LibraryFilter>({
    query: '',
    kind: 'all',
    category: 'any',
    sort: 'modified',
  });
  const [selected, setSelected] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const vehicles = useVehiclesStore((s) => s.vehicles);
  const transfers = useMissionStore((s) => s.transfers);
  const drafts = useMissionStore((s) => s.drafts);

  // Reload when a transfer finishes (status column changes).
  const finished = Object.values(transfers).filter((t) => t.state === 'done').length;
  useEffect(() => {
    void missionBackend()
      .listLibrary()
      .then((e) => {
        setEntries(e);
        setSelected((cur) => cur ?? e[0]?.id);
      });
  }, [finished, drafts]);

  const rows = useMemo(() => filterLibrary(entries, filter), [entries, filter]);
  const stats = useMemo(() => libraryStats(entries), [entries]);
  const entry = entries.find((e) => e.id === selected);
  const categories = [...new Set(entries.map((e) => e.category))];

  const vehicleOf = (e: LibraryEntry | undefined) =>
    e && (e.status.kind === 'on-vehicle' || e.status.kind === 'modified')
      ? vehicles.find((v) => v.name === (e.status as { vehicle: string }).vehicle)
      : undefined;
  const target = vehicleOf(entry);
  const transfer = target ? transfers[target.id] : undefined;

  const upload = (e: LibraryEntry) => {
    const v = vehicleOf(e);
    const d = v && drafts[v.id];
    if (v && d) void missionBackend().upload(v.id, d.items);
  };
  const onRow = (e: LibraryEntry, a: RowAction) => {
    const v = vehicleOf(e);
    if (!v) return;
    if (a === 'open') requestSelect(v.id, onOpenInPlan);
    else if (a === 'upload') upload(e);
    else {
      const d = drafts[v.id];
      if (d) downloadText(`${e.name}.waypoints`, toWaypoints(d.items, d.home, d.homeAmsl));
    }
  };

  const columns: Column<LibraryEntry>[] = [
    {
      key: 'name',
      header: 'MISSION',
      render: (e) => (
        <span className={styles.nameCell}>
          <Icon name={`vehicle/${e.category}`} />
          <span className={styles.nameText}>
            <span className="ugcs-type-body-emphasis">{e.name}</span>
            <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>
              {e.pattern} · {e.items} items
            </span>
          </span>
        </span>
      ),
    },
    {
      key: 'dist',
      header: 'DISTANCE',
      width: 122,
      type: 'ugcs-type-readout-s',
      render: (e) => km(e.distM),
    },
    {
      key: 'dur',
      header: 'DURATION',
      width: 122,
      type: 'ugcs-type-readout-s',
      render: (e) => min(e.durationS),
    },
    { key: 'status', header: 'STATUS', width: 162, render: (e) => <StatusCell s={e.status} /> },
    {
      key: 'modified',
      header: 'MODIFIED',
      width: 140,
      tone: 'muted',
      render: (e) => modifiedLabel(e.modifiedAt),
    },
    {
      key: 'more',
      header: '',
      width: 56,
      render: (e) => {
        const v = vehicleOf(e);
        const why = 'Only missions on a connected vehicle';
        return (
          <MoreMenu<RowAction>
            label={`${e.name} options`}
            items={[
              { value: 'open', label: 'Open in Plan', disabled: !v, reason: v ? undefined : why },
              {
                value: 'upload',
                label: 'Upload',
                disabled: e.status.kind !== 'modified' || !v,
                reason: e.status.kind === 'modified' ? undefined : 'Vehicle copy is in sync',
              },
              {
                value: 'export',
                label: 'Export .waypoints',
                disabled: !v || !drafts[v.id],
                reason: v ? undefined : why,
                divider: true,
              },
            ]}
            onSelect={(a) => onRow(e, a)}
          />
        );
      },
    },
  ];

  return (
    <div className={styles.library}>
      <div className={styles.main}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <h1 className={cx(styles.h1, 'ugcs-type-title-panel')}>Mission library</h1>
            <p className={cx(styles.muted, 'ugcs-type-body-dense')}>
              Saved missions, templates and the missions currently loaded on vehicles. Plans are
              stored in the local database and can be exported as .plan or .waypoints.
            </p>
            {problem && (
              <p role="alert" className={cx(styles.problem, 'ugcs-type-body-dense')}>
                {problem}
              </p>
            )}
          </div>
          <Button
            icon="download"
            title="Import a .waypoints file into the selected vehicle's plan"
            onClick={() => void importMission(onOpenInPlan).then(setProblem)}
          >
            Import…
          </Button>
          <Tooltip label={NOT_YET}>
            <Button variant="primary" icon="plus" disabled>
              New mission
            </Button>
          </Tooltip>
        </header>

        <div className={styles.stats}>
          <VitalsTile
            icon="route"
            label="Missions"
            meta={`${stats.usedThisWeek} used this week`}
            value={String(stats.missions)}
          />
          <VitalsTile
            icon="upload"
            label="On vehicles"
            meta="loaded and in sync"
            value={String(stats.onVehicles)}
          />
          <VitalsTile
            icon="refresh"
            label="Modified"
            meta="differ from vehicle copy"
            value={String(stats.modified)}
            target={stats.modified > 0}
          />
          <VitalsTile
            icon="flag"
            label="Templates"
            meta={stats.templateKinds}
            value={String(stats.templates)}
          />
        </div>

        <div className={styles.filters}>
          <div className={styles.search}>
            <SearchField
              label="Search missions"
              placeholder="Search missions"
              shortcut="Ctrl K"
              value={filter.query}
              onChange={(query) => setFilter((f) => ({ ...f, query }))}
            />
          </div>
          <SegmentedControl
            aria-label="Show"
            value={filter.kind}
            onChange={(kind) => setFilter((f) => ({ ...f, kind }))}
            options={[
              { value: 'all', label: 'All' },
              { value: 'mission', label: 'Missions' },
              { value: 'template', label: 'Templates' },
            ]}
          />
          <div className={styles.dropdown}>
            <Dropdown
              label="Category"
              value={filter.category}
              options={[
                { value: 'any', label: 'Any vehicle' },
                ...categories.map((c) => ({ value: c, label: CATEGORY_LABEL[c] ?? c })),
              ]}
              onChange={(category) => setFilter((f) => ({ ...f, category }))}
            />
          </div>
          <div className={styles.dropdown}>
            <Dropdown
              label="Sort"
              value={filter.sort}
              options={[
                { value: 'modified', label: 'Last modified' },
                { value: 'name', label: 'Name' },
                { value: 'distance', label: 'Distance' },
              ]}
              onChange={(sort) => setFilter((f) => ({ ...f, sort }))}
            />
          </div>
        </div>

        <div className={styles.table}>
          <Table
            aria-label="Missions"
            columns={columns}
            rows={rows}
            rowKey={(e) => e.id}
            selected={selected}
            onSelect={setSelected}
          />
        </div>
      </div>

      {entry && (
        <aside className={styles.detail} aria-label="Mission details">
          <div className={styles.detailHead}>
            <span className={cx(styles.muted, 'ugcs-type-label-default')}>
              {entry.kind === 'template' ? 'Template' : 'Mission'}
            </span>
            <span className={styles.grow} />
            <StatusCell s={entry.status} />
          </div>
          <h2 className={cx(styles.h2, 'ugcs-type-title-section')}>{entry.name}</h2>
          <RoutePreview points={entry.preview} />
          <KeyValueList
            rows={[
              ['Vehicle category', CATEGORY_LABEL[entry.category] ?? entry.category],
              ['Items', `${entry.items} · ${entry.pattern.toLowerCase()}`],
              ['Altitude', entry.altitude],
              ['Est. energy', entry.energyPct === null ? '—' : `${entry.energyPct} % of pack`],
              ['Geofence', entry.geofence],
            ]}
          />
          <span className={cx(styles.muted, styles.seqLabel, 'ugcs-type-label-micro')}>
            SEQUENCE
          </span>
          <div className={styles.sequence}>
            <Spine label="Sequence">
              {entry.sequence.map((s, k) => (
                <SpineItem
                  key={s.number}
                  state="next"
                  number={s.number}
                  title={s.title}
                  detail={s.detail}
                  first={k === 0}
                  last={k === entry.sequence.length - 1}
                />
              ))}
            </Spine>
          </div>
          <footer className={styles.detailActions}>
            <Tooltip label={NOT_YET}>
              <Button variant="ghost" disabled>
                Duplicate
              </Button>
            </Tooltip>
            <span className={styles.grow} />
            <Button
              icon="upload"
              disabled={
                entry.status.kind !== 'modified' || !target || transfer?.state === 'running'
              }
              onClick={() => upload(entry)}
            >
              {transfer?.state === 'running'
                ? `Uploading ${transfer.done} / ${transfer.total}`
                : 'Upload'}
            </Button>
            <Button
              variant="primary"
              icon="route"
              disabled={!target}
              title={target ? undefined : 'Only missions on a connected vehicle open in Plan'}
              onClick={() => {
                if (target) requestSelect(target.id, onOpenInPlan);
              }}
            >
              Open in Plan
            </Button>
          </footer>
        </aside>
      )}
    </div>
  );
}

/** Route outline in the detail panel (magenta = the planned route). */
function RoutePreview({ points }: { points: [number, number][] }) {
  const W = 366;
  const H = 220;
  const P = 24;
  const xy = points.map(([x, y]) => [P + x * (W - 2 * P), P + y * (H - 2 * P)] as const);
  const first = xy[0];
  return (
    <svg className={styles.preview} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Route preview">
      <polyline className={styles.route} points={xy.map((p) => p.join(',')).join(' ')} />
      {first && <circle className={styles.start} cx={first[0]} cy={first[1]} r={5} />}
    </svg>
  );
}
