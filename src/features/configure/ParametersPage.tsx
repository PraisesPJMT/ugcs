import { useState } from 'react';
import { VitalsTile } from '@/ui/instruments';
import {
  Button,
  Dropdown,
  HoldButton,
  IconButton,
  InlineMessage,
  KeyValueList,
  NumericField,
  SearchField,
  SegmentedControl,
  Table,
  Tooltip,
  type Column,
} from '@/ui/primitives';
import { Pane, SectionList } from '@/ui/shell';
import { cx } from '@/ui/cx';
import type { Param, VehicleSetup } from '@/services/types';
import {
  enumHint,
  filterParams,
  formatNumber,
  formatValue,
  paramGroups,
  pendingChanges,
  rangeLabel,
  type Draft,
  type ParamFilter,
} from './model';
import styles from './Configure.module.css';

const FILE_IO = 'Parameter files (.param) are not available yet';

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Parameter editor (CFG-02, Figma 54:404): groups, search, the table with
 * pending values in magenta, the pending-changes queue (CFG-03) and the
 * selected parameter. Writing while armed needs hold-to-confirm.
 */
export function ParametersPage({
  vehicleName,
  params,
  draft,
  setup,
  armed,
  refreshedAt,
  now,
  initialGroup,
  onChange,
  onRevert,
  onDiscard,
  onWrite,
  onRefresh,
}: {
  vehicleName: string;
  params: Param[];
  draft: Draft;
  setup: VehicleSetup;
  armed: boolean;
  refreshedAt: number;
  now: number;
  initialGroup: string;
  onChange: (name: string, value: number) => void;
  onRevert: (name: string) => void;
  onDiscard: () => void;
  onWrite: () => Promise<void>;
  onRefresh: () => void;
}) {
  const [filter, setFilter] = useState<ParamFilter>({
    group: initialGroup,
    query: '',
    view: 'all',
    sort: 'asc',
  });
  const [picked, setPicked] = useState<string | undefined>();
  const [writing, setWriting] = useState(false);
  const groups = paramGroups(params);
  const rows = filterParams(params, draft, filter);
  const groupTotal =
    filter.group === 'all'
      ? params.length
      : filter.group === 'modified'
        ? Object.keys(draft).length
        : (groups.find((g) => g.value === filter.group)?.count ?? 0);
  const selected = params.find((p) => p.name === (picked ?? rows[0]?.name));
  const changes = pendingChanges(params, draft);
  const group = groups.find((g) => g.value === filter.group);
  const modifiedHere = rows.filter((p) => p.name in draft).length;

  const columns: Column<Param>[] = [
    {
      key: 'name',
      header: 'Parameter',
      width: 200,
      type: 'ugcs-type-readout-s',
      render: (p) => p.name,
    },
    {
      key: 'value',
      header: 'Value',
      width: 110,
      numeric: true,
      modifiable: true,
      render: (p) => formatNumber(p, draft[p.name] ?? p.value),
    },
    { key: 'unit', header: 'Unit', width: 60, tone: 'subtle', render: (p) => p.unit ?? '' },
    {
      key: 'default',
      header: 'Default',
      width: 80,
      numeric: true,
      tone: 'subtle',
      render: (p) => formatNumber(p, p.default),
    },
    {
      key: 'description',
      header: 'Description',
      modifiable: true,
      render: (p) => {
        const opt = p.options?.find((o) => o.value === (draft[p.name] ?? p.value));
        return opt ? `${p.description} · ${opt.label}` : p.description;
      },
    },
  ];

  const write = () => {
    setWriting(true);
    void onWrite().finally(() => setWriting(false));
  };
  const n = changes.length;

  return (
    <div className={styles.paramsLayout}>
      <SectionList
        title="Configure"
        width={260}
        value={filter.group}
        onChange={(g) => {
          setFilter((f) => ({ ...f, group: g }));
          setPicked(undefined);
        }}
        sections={[
          { value: 'all', label: 'All parameters', meta: setup.paramCount.toLocaleString('en-GB') },
          { value: 'modified', label: 'Modified', meta: String(n) },
          ...groups.map((g) => ({ value: g.value, label: g.label, meta: String(g.count) })),
        ]}
      />

      <div className={styles.paramsMain}>
        <div className={styles.paramStats}>
          <VitalsTile
            icon="sliders"
            label="Parameters"
            meta={`${setup.firmware.version} · ${groups.length} groups`}
            value={setup.paramCount.toLocaleString('en-GB')}
          />
          <VitalsTile
            icon="circle-check"
            label="Modified"
            meta={n ? 'not written' : 'none'}
            value={String(n)}
            target={n > 0}
          />
          {group && (
            <VitalsTile
              icon="battery"
              label={`Group · ${group.label.split(' · ')[0]}`}
              meta={`${group.value}*`}
              value={String(group.count)}
            />
          )}
          <VitalsTile
            icon="refresh"
            label="Last refresh"
            meta="from vehicle"
            value={ago(now - refreshedAt)}
            unit="ago"
          />
        </div>

        <div className={styles.toolbar}>
          <div className={styles.search}>
            <SearchField
              label="Search parameters"
              placeholder="Search parameters"
              value={filter.query}
              onChange={(query) => setFilter((f) => ({ ...f, query }))}
            />
          </div>
          <SegmentedControl
            aria-label="Show"
            value={filter.view}
            onChange={(view) => setFilter((f) => ({ ...f, view }))}
            options={[
              { value: 'all', label: 'All' },
              { value: 'modified', label: 'Modified' },
            ]}
          />
          <span className={styles.grow} />
          <Tooltip label={FILE_IO}>
            <Button variant="ghost" icon="upload" disabled>
              Load file…
            </Button>
          </Tooltip>
          <Tooltip label={FILE_IO}>
            <Button variant="ghost" icon="download" disabled>
              Save file…
            </Button>
          </Tooltip>
          <Button variant="ghost" icon="refresh" className={styles.accentGhost} onClick={onRefresh}>
            Refresh
          </Button>
        </div>

        <div className={styles.paramTable}>
          <Table
            aria-label="Parameters"
            columns={columns}
            rows={rows}
            rowKey={(p) => p.name}
            selected={selected?.name}
            onSelect={setPicked}
            isModified={(p) => p.name in draft}
            sort={{ key: 'name', dir: filter.sort }}
            onSort={() => setFilter((f) => ({ ...f, sort: f.sort === 'asc' ? 'desc' : 'asc' }))}
          />
        </div>
        <p className={cx(styles.muted, styles.tableFooter, 'ugcs-type-readout-xs')}>
          {[
            `${rows.length} of ${groupTotal} shown`,
            `${modifiedHere} modified`,
            selected && enumHint(selected),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>

      <div className={styles.paramSide}>
        <Pane
          title="Pending changes"
          meta={n ? `${n} not written` : 'none'}
          className={styles.sidePane}
        >
          <div className={styles.paneBody}>
            {changes.map((c) => (
              <div key={c.name} className={styles.change}>
                <div className={styles.changeHead}>
                  <span className={cx(styles.grow, 'ugcs-type-readout-s')}>{c.name}</span>
                  <IconButton
                    icon="rotate-ccw"
                    size="sm"
                    label={`Revert ${c.name}`}
                    onClick={() => onRevert(c.name)}
                  />
                </div>
                <span className={cx(styles.muted, styles.changeValues, 'ugcs-type-readout-s')}>
                  {c.from}
                  {'  →  '}
                  {c.to}
                </span>
                <span className={cx(styles.subtle, 'ugcs-type-body-dense')}>{c.note}</span>
              </div>
            ))}
            {!n && (
              <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>
                No pending changes. Edit a value to queue it here.
              </p>
            )}
            {n > 0 && armed && (
              <InlineMessage level="caution">
                {`${vehicleName} is armed. Writing parameters in flight needs hold-to-confirm. Calibration is blocked until disarmed.`}
              </InlineMessage>
            )}
            {n > 0 &&
              (armed ? (
                <HoldButton onConfirm={write} disabled={writing}>
                  {`Hold to write ${n} parameters`}
                </HoldButton>
              ) : (
                <Button variant="primary" onClick={write} disabled={writing}>
                  {writing ? 'Writing…' : `Write ${n} parameters`}
                </Button>
              ))}
            <div className={styles.pairButtons}>
              <Button disabled={!n || writing} onClick={onDiscard}>
                Discard all
              </Button>
              <Tooltip label={FILE_IO}>
                <Button variant="ghost" disabled>
                  Export as file
                </Button>
              </Tooltip>
            </div>
          </div>
        </Pane>

        {selected && (
          <Pane title={selected.name} meta="Selected" className={styles.sidePane}>
            <div className={styles.paneBody}>
              <ParamValue
                key={selected.name}
                p={selected}
                value={draft[selected.name] ?? selected.value}
                onChange={(x) => onChange(selected.name, x)}
              />
              <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>
                {selected.description}. Applies to {setup.firmware.name} {setup.firmware.version}.{' '}
                {selected.rebootRequired ? 'Reboot required.' : 'Reboot not required.'}
              </p>
              <KeyValueList
                rows={[
                  ['Default', formatValue(selected, selected.default)],
                  ['Range', rangeLabel(selected)],
                  ['Firmware', `${setup.firmware.name} ${setup.firmware.version}`],
                ]}
              />
            </div>
          </Pane>
        )}
      </div>
    </div>
  );
}

function ParamValue({
  p,
  value,
  onChange,
}: {
  p: Param;
  value: number;
  onChange: (v: number) => void;
}) {
  if (p.options) {
    return (
      <Dropdown
        label="Value"
        value={String(value)}
        options={p.options.map((o) => ({
          value: String(o.value),
          label: `${o.value} · ${o.label}`,
        }))}
        onChange={(x) => onChange(Number(x))}
      />
    );
  }
  return (
    <NumericField
      label="Value"
      value={value}
      unit={p.unit ?? ''}
      precision={p.precision ?? 0}
      step={p.precision ? 10 ** -p.precision : 1}
      {...(p.min !== undefined ? { min: p.min } : {})}
      {...(p.max !== undefined ? { max: p.max } : {})}
      onChange={onChange}
    />
  );
}
