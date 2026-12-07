import { useEffect, useState } from 'react';
import {
  Button,
  CommandStatus,
  Dialog,
  InlineMessage,
  Keys,
  NumericField,
  SearchField,
  StatusBadge,
  TextField,
  Tooltip,
} from '@/ui/primitives';
import { Icon, type IconName } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { navigate } from '@/app/router';
import { shortcutGroups } from '@/features/shortcuts/shortcuts';
import { pluginsBackend } from '@/services/plugins';
import { DEFAULT_SETTINGS, type AppSettings } from '@/services/settings';
import type { PluginInfo } from '@/services/types';
import { useSettingsStore } from '@/state/settings';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { Item, LinkButton, List, Page, Row, Switches } from './kit';
import { useSystemInfo } from './useSystemInfo';
import styles from './Settings.module.css';

const useSection = <K extends keyof AppSettings>(k: K) => {
  const value = useSettingsStore((s) => s.settings[k]);
  const update = useSettingsStore((s) => s.update);
  return [value, (patch: Partial<AppSettings[K]>) => update(k, patch)] as const;
};

/* ------------------------------------------------------------------ SET-08 */

/** Input & shortcuts (SET-08, Figma 67:3271). */
export function InputPage() {
  const [i, set] = useSection('input');
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const info = useSystemInfo();
  const [q, setQ] = useState('');
  const rows = shortcutGroups(vehicle).flatMap((g) =>
    g.rows.map((r) => ({ ...r, where: g.title })),
  );
  const shown = rows.filter(
    (r) => !q.trim() || r.label.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const NOT_YET = 'Rebinding shortcuts is not available yet';
  return (
    <Page title="Input & shortcuts">
      <Row
        title="Keyboard shortcuts"
        description="Shortcuts used across UGCS. Arm, disarm and emergency actions cannot have single-key shortcuts; they need a hold."
      >
        <div className={styles.inline}>
          <div className={styles.search}>
            <SearchField
              label="Search shortcuts"
              placeholder="Search shortcuts"
              value={q}
              onChange={setQ}
            />
          </div>
          <span className={styles.grow} />
          {['Reset to defaults', 'Export…', 'Import…'].map((t) => (
            <Tooltip key={t} label={NOT_YET}>
              <Button variant="ghost" disabled>
                {t}
              </Button>
            </Tooltip>
          ))}
        </div>
        <div className={styles.table} role="table" aria-label="Keyboard shortcuts">
          <div
            className={cx(styles.tableHead, styles.keysRow, 'ugcs-type-label-default')}
            role="row"
          >
            <span role="columnheader">Action</span>
            <span role="columnheader">Shortcut</span>
            <span role="columnheader">Where</span>
          </div>
          {shown.map((r) => (
            <div
              key={`${r.where}-${r.label}`}
              className={cx(styles.tableRow, styles.keysRow)}
              role="row"
            >
              <span role="cell" className="ugcs-type-body-dense">
                {r.label}
              </span>
              <span role="cell">
                <Keys keys={r.keys} />
              </span>
              <span role="cell" className={cx(styles.muted, 'ugcs-type-body-dense')}>
                {r.where}
              </span>
            </div>
          ))}
          <div className={cx(styles.tableRow, styles.keysRow, styles.muted)} role="row">
            <span role="cell" className="ugcs-type-body-dense">
              Arm (hold to confirm)
            </span>
            <span role="cell" className={cx(styles.inline, 'ugcs-type-body-dense')}>
              <Icon name="lock" /> Not assignable
            </span>
            <span role="cell" className="ugcs-type-body-dense">
              Operate
            </span>
          </div>
        </div>
      </Row>
      <Row
        title="Game controllers"
        description="App-wide options. Button and axis mapping is per vehicle."
      >
        <Switches
          items={[
            {
              label: 'Require a deadman button for manual control',
              on: true,
              onChange: () => undefined,
              disabled: true,
            },
            {
              label: 'Show controller state in the status bar',
              on: i.controllerStatus,
              onChange: (controllerStatus) => set({ controllerStatus }),
            },
            {
              label: 'Vibrate on caution and warning alerts',
              on: i.vibrate,
              onChange: (vibrate) => set({ vibrate }),
            },
          ]}
        />
        <div className={styles.inline}>
          <Icon name="plug" />
          <span className={cx(styles.grow, 'ugcs-type-body-dense')}>
            {info?.controller ?? 'No controller connected'}
          </span>
          <Tooltip label="Controller mapping is not available yet">
            <LinkButton disabled>Per-vehicle mapping in Configure</LinkButton>
          </Tooltip>
        </div>
      </Row>
    </Page>
  );
}

/* ------------------------------------------------------------------ SET-09 */

/** Privacy & updates (SET-09, Figma 67:3690). */
export function PrivacyPage() {
  const [p, set] = useSection('privacy');
  const sources = useSettingsStore((s) => s.settings.maps.sources);
  const info = useSystemInfo();
  const [plugins, setPlugins] = useState<PluginInfo[]>([]);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    void pluginsBackend().list().then(setPlugins);
  }, []);
  const host = (url: string) => /^https?:\/\/([^/]+)/.exec(url)?.[1] ?? url;
  return (
    <Page title="Privacy & updates">
      <Row title="What leaves this computer">
        <InlineMessage level="info">
          UGCS sends nothing off this computer except the requests listed on this page. There is no
          usage analytics.
        </InlineMessage>
      </Row>
      <Row
        title="Updates"
        description="Off by default. When on, UGCS checks once a day and never installs without asking."
      >
        <Switches
          items={[
            { label: 'Check for updates', on: p.updates, onChange: (updates) => set({ updates }) },
          ]}
        />
        <div className={styles.inline}>
          <Button icon="refresh" disabled={!p.updates} onClick={() => setChecked(true)}>
            Check now
          </Button>
          <Tooltip label="Installing from a file is not available yet">
            <Button icon="upload" disabled>
              Install update from file…
            </Button>
          </Tooltip>
          {checked && p.updates && (
            <CommandStatus state="timedOut">
              No update server is configured in this build
            </CommandStatus>
          )}
        </div>
        {info && (
          <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>
            Version {info.version} (build {info.build}) · {info.runtime} · {info.platform}
          </span>
        )}
      </Row>
      <Row
        title="Crash reports"
        description="Off by default. Reports contain the stack trace and version only, never telemetry, logs or locations."
      >
        <Switches
          items={[
            {
              label: 'Send crash reports',
              on: p.crashReports,
              onChange: (crashReports) => set({ crashReports }),
            },
          ]}
        />
      </Row>
      <Row
        title="External endpoints"
        description="Every network address UGCS contacts, apart from your vehicle links."
      >
        <List label="External endpoints">
          {sources.map((s) => (
            <Item
              key={s.id}
              icon={<Icon name={s.id === 'osm' ? 'map' : 'image'} />}
              title={host(s.url)}
              detail={`Map tiles (${s.name}) · Settings › Maps`}
            >
              <LinkButton onClick={() => navigate('/settings/maps')}>Manage</LinkButton>
            </Item>
          ))}
          {plugins.map((pl) => {
            const net = pl.granted.find((g) => g.kind === 'Network');
            return (
              <Item
                key={pl.id}
                icon={<Icon name={pl.icon as IconName} />}
                title={`${pl.name} plugin`}
                detail={net ? net.description : 'No network access requested'}
              >
                {net ? (
                  <LinkButton onClick={() => navigate('/plugins')}>Manage</LinkButton>
                ) : (
                  <StatusBadge level="nominal">None</StatusBadge>
                )}
              </Item>
            );
          })}
        </List>
      </Row>
    </Page>
  );
}

/* ------------------------------------------------------------------ SET-10 */

/** Data & storage (SET-10, Figma 67:4036). */
export function DataPage() {
  const [d, set] = useSection('data');
  const info = useSystemInfo();
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const armed = useTelemetryStore((s) =>
    vehicle ? (s.byVehicle[vehicle.id]?.armed ?? false) : false,
  );
  const [cleaned, setCleaned] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const u = info?.storage;
  const total = u ? u.recordingsGb + u.logsGb + u.snapshotsGb + u.mapsGb + u.freeGb : 1;
  const parts = u
    ? [
        { key: 'recordings', cls: styles.useRecordings, label: 'Recordings', gb: u.recordingsGb },
        { key: 'logs', cls: styles.useLogs, label: 'Logs', gb: u.logsGb },
        { key: 'snapshots', cls: styles.useSnapshots, label: 'Snapshots', gb: u.snapshotsGb },
        { key: 'maps', cls: styles.useMaps, label: 'Map packages', gb: u.mapsGb },
      ]
    : [];
  return (
    <Page title="Data & storage">
      <Row title="Usage" description="Space used by UGCS on each location.">
        <div className={styles.usageBar} aria-hidden>
          {parts.map((p) => (
            <span key={p.key} className={p.cls} style={{ width: `${(p.gb / total) * 100}%` }} />
          ))}
        </div>
        <div className={styles.inline}>
          {parts.map((p) => (
            <span key={p.key} className={cx(styles.usageKey, 'ugcs-type-body-dense')}>
              <span className={cx(styles.usageSwatch, p.cls)} aria-hidden />
              {p.label} <span className="ugcs-type-readout-xs">{p.gb.toFixed(1)} GB</span>
            </span>
          ))}
          <span className={styles.grow} />
          {u && (
            <span className={cx(styles.muted, 'ugcs-type-readout-xs')}>
              {u.freeGb.toFixed(1)} GB free
            </span>
          )}
        </div>
      </Row>
      <Row title="Locations" description="Where each type of data is saved.">
        {info?.locations.map((l) => (
          <div key={l.id} className={styles.inline}>
            <div className={styles.grow}>
              <TextField
                label={l.label}
                size="sm"
                value={l.path}
                readOnly
                error={
                  l.writable
                    ? undefined
                    : 'Folder is not writable. Check the drive is mounted, or choose another folder.'
                }
              />
            </div>
            <Tooltip label="Choosing folders is not available yet">
              <Button disabled>Change…</Button>
            </Tooltip>
          </div>
        ))}
      </Row>
      <Row
        title="Retention"
        description="Old data is removed automatically. Anything older than the vehicle's last 3 flights is eligible."
      >
        <Switches
          items={[
            {
              label: 'Clean up automatically',
              on: d.autoCleanup,
              onChange: (autoCleanup) => set({ autoCleanup }),
            },
          ]}
        />
        <div className={styles.grid3}>
          <NumericField
            label="Keep logs for"
            unit="days"
            value={d.keepLogsDays}
            min={7}
            max={3650}
            onChange={(keepLogsDays) => set({ keepLogsDays })}
          />
          <NumericField
            label="Recordings limit"
            unit="GB"
            value={d.recordingsGb}
            min={1}
            max={4000}
            onChange={(recordingsGb) => set({ recordingsGb })}
          />
          <NumericField
            label="Snapshots limit"
            unit="GB"
            value={d.snapshotsGb}
            min={1}
            max={4000}
            onChange={(snapshotsGb) => set({ snapshotsGb })}
          />
        </div>
        <div className={styles.inline}>
          <Button icon="refresh" onClick={() => setCleaned(true)}>
            Clean up now
          </Button>
          {cleaned && (
            <CommandStatus state="accepted">{`Nothing older than ${d.keepLogsDays} days to remove`}</CommandStatus>
          )}
        </div>
      </Row>
      <Row
        title="Export"
        description="Exports logs, missions, profiles and settings into one archive."
      >
        <Tooltip label="Archive export is not available yet">
          <Button icon="download" disabled>
            Export all data…
          </Button>
        </Tooltip>
      </Row>
      <Row
        title="Delete all data"
        description="Removes logs, recordings, snapshots, missions and settings from this computer. You must type DELETE to confirm. Not available while a vehicle is armed."
      >
        <Button variant="destructive" icon="x" disabled={armed} onClick={() => setDeleting(true)}>
          Delete all data…
        </Button>
        {armed && vehicle && (
          <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
            Disarm {vehicle.name} to enable.
          </span>
        )}
      </Row>
      <Dialog
        open={deleting}
        title="Delete all UGCS data?"
        width={480}
        onClose={() => {
          setDeleting(false);
          setTyped('');
        }}
        confirmLabel="Delete all data"
        confirmDisabled={typed !== 'DELETE'}
        onConfirm={() => {
          // The simulator keeps no files; settings go back to their defaults.
          useSettingsStore.getState().replace(structuredClone(DEFAULT_SETTINGS));
          setDeleting(false);
          setTyped('');
        }}
      >
        <div className={styles.stack}>
          <span>This cannot be undone. Type DELETE to confirm.</span>
          <TextField
            aria-label="Type DELETE to confirm"
            size="sm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      </Dialog>
    </Page>
  );
}
