import { useState } from 'react';
import {
  Button,
  CommandStatus,
  Dialog,
  Dropdown,
  InlineMessage,
  NumericField,
  ProgressBar,
  SegmentedControl,
  StatusBadge,
  TextField,
  Tooltip,
} from '@/ui/primitives';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { navigate } from '@/app/router';
import { CONNECTION_DEFAULTS, type AppSettings } from '@/services/settings';
import { useLayoutStore } from '@/state/layout';
import { useSettingsStore } from '@/state/settings';
import { Choice, Item, LinkButton, List, Page, Row, Switches } from './kit';
import { useSystemInfo } from './useSystemInfo';
import styles from './Settings.module.css';
import { clockNow } from '@/services/clock';

const NOT_YET = 'Choosing files and folders is not available yet';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const useSection = <K extends keyof AppSettings>(k: K) => {
  const value = useSettingsStore((s) => s.settings[k]);
  const update = useSettingsStore((s) => s.update);
  return [value, (patch: Partial<AppSettings[K]>) => update(k, patch)] as const;
};

function lastUsed(t: number): string {
  const d = new Date(t);
  if (clockNow() - t < 86_400_000) {
    return `today ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  }
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/* ------------------------------------------------------------------ SET-04 */

/** Windows & layouts (SET-04, Figma 65:2290). */
export function WindowsPage() {
  const [w, set] = useSection('windows');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  return (
    <Page title="Windows & layouts">
      <Row
        title="Payload window on start"
        description="The Payload window shows video, camera and gimbal controls."
      >
        <Choice
          name="Payload window on start"
          value={w.payloadOnStart}
          onChange={(payloadOnStart) => set({ payloadOnStart })}
          options={[
            { value: 'auto', label: 'Automatic: open on the second display when one is connected' },
            { value: 'always', label: 'Always open' },
            { value: 'never', label: 'Never open; use the Payload workspace instead' },
          ]}
        />
      </Row>
      <Row
        title="One display"
        description="What happens to the Payload window when only one display is connected."
      >
        <Choice
          name="One display"
          value={w.oneDisplay}
          onChange={(oneDisplay) => set({ oneDisplay })}
          options={[
            { value: 'tab', label: 'Open as a workspace tab in the main window' },
            { value: 'split', label: 'Split the main window (map left, video right)' },
          ]}
        />
      </Row>
      <Row
        title="Saved layouts"
        description="UGCS remembers window positions for each display set-up and restores them when that set-up is detected."
      >
        <List label="Saved layouts">
          {w.layouts.map((l) => (
            <Item
              key={l.id}
              title={
                renaming === l.id ? (
                  <TextField
                    aria-label={`Name for ${l.name}`}
                    size="sm"
                    defaultValue={l.name}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setRenaming(null);
                      if (e.key !== 'Enter') return;
                      const name = e.currentTarget.value.trim();
                      if (name)
                        set({
                          layouts: w.layouts.map((x) => (x.id === l.id ? { ...x, name } : x)),
                        });
                      setRenaming(null);
                    }}
                    onBlur={() => setRenaming(null)}
                  />
                ) : (
                  l.name
                )
              }
              detail={`${l.displays} · last used ${lastUsed(l.lastUsed)}`}
            >
              {l.id === w.currentLayout && <StatusBadge level="nominal">Current</StatusBadge>}
              <LinkButton onClick={() => setRenaming(l.id)}>Rename</LinkButton>
              <LinkButton disabled={l.id === w.currentLayout} onClick={() => setDeleting(l.id)}>
                Delete
              </LinkButton>
            </Item>
          ))}
        </List>
      </Row>
      <Row title="Map views">
        <Switches
          items={[
            {
              label: 'Keep Operate and Plan maps on the same view',
              on: w.syncMaps,
              onChange: (syncMaps) => set({ syncMaps }),
            },
          ]}
        />
      </Row>
      <Row
        title="Reset"
        description="Returns every window and pane to its default place. Asks for confirmation."
      >
        <Button variant="destructive" icon="rotate-ccw" onClick={() => setResetting(true)}>
          Reset all layouts…
        </Button>
        <InlineMessage level="info">
          On Linux with Wayland, restoring window positions is best-effort. Sizes are always
          restored.
        </InlineMessage>
      </Row>
      <Dialog
        open={resetting}
        title="Reset all layouts?"
        width={480}
        onClose={() => setResetting(false)}
        confirmLabel="Reset layouts"
        onConfirm={() => {
          setResetting(false);
          void useLayoutStore.getState().reset();
        }}
      >
        Panel sizes, splitters and window positions go back to their defaults for every workspace.
      </Dialog>
      <Dialog
        open={deleting !== null}
        title="Delete this saved layout?"
        width={480}
        onClose={() => setDeleting(null)}
        confirmLabel="Delete layout"
        onConfirm={() => {
          set({ layouts: w.layouts.filter((x) => x.id !== deleting) });
          setDeleting(null);
        }}
      >
        UGCS will use the default layout the next time this display set-up is connected.
      </Dialog>
    </Page>
  );
}

/* ------------------------------------------------------------------ SET-05 */

/** Connection defaults (SET-05, Figma 66:2323). */
export function ConnectionPage() {
  const [c, set] = useSection('connection');
  const num = (
    key: keyof AppSettings['connection'],
    label: string,
    unit: string,
    min: number,
    max: number,
    precision = 0,
    helper?: string,
  ) => (
    <NumericField
      label={label}
      unit={unit}
      value={c[key]}
      min={min}
      max={max}
      step={precision ? 0.5 : 1}
      precision={precision}
      {...(helper ? { helper } : {})}
      onChange={(v) => set({ [key]: v })}
    />
  );
  return (
    <Page title="Connection defaults">
      <Row title="Where links live">
        <InlineMessage level="info">
          Links themselves are managed in Vehicles › Links. These defaults apply to new links and to
          every link that does not override them.
        </InlineMessage>
      </Row>
      <Row
        title="Ground station identity"
        description="MAVLink system and component ID that UGCS uses. Change only if another GCS on the network uses 255."
      >
        <div className={styles.grid2}>
          {num('sysId', 'GCS system ID', '', 1, 255, 0, 'Range 1 – 255')}
          {num(
            'compId',
            'GCS component ID',
            '',
            1,
            255,
            0,
            'Default 190 (MAV_COMP_ID_MISSIONPLANNER)',
          )}
        </div>
      </Row>
      <Row title="Heartbeat" description="How often UGCS announces itself to vehicles.">
        <div className={styles.grid2}>
          {num('heartbeatHz', 'Heartbeat rate', 'Hz', 0.5, 5, 1, 'Range 0.5 – 5 Hz')}
        </div>
      </Row>
      <Row
        title="Reconnect back-off"
        description="After a link drops, UGCS retries with growing gaps up to the maximum."
      >
        <div className={styles.grid2}>
          {num('retryS', 'First retry after', 's', 0.5, 10, 1)}
          {num('maxGapS', 'Maximum gap', 's', 5, 120)}
        </div>
      </Row>
      <Row
        title="Telemetry rates"
        description="Requested stream rates. The autopilot may send less if the link is slow."
      >
        <div className={styles.grid2}>
          {num('attitudeHz', 'Attitude', 'Hz', 1, 50)}
          {num('positionHz', 'Position', 'Hz', 1, 20)}
          {num('statusHz', 'Status and power', 'Hz', 1, 10)}
          {num('paramTimeoutS', 'Parameter timeout', 's', 0.5, 10, 1)}
        </div>
      </Row>
      <Row title="Reset section">
        <Button icon="rotate-ccw" onClick={() => set(CONNECTION_DEFAULTS)}>
          Reset connection defaults
        </Button>
      </Row>
    </Page>
  );
}

/* ------------------------------------------------------------------ SET-06 */

/** Maps & offline data (SET-06, Figma 66:2754). */
export function MapsPage() {
  const [m, set] = useSection('maps');
  const [retrying, setRetrying] = useState<string | null>(null);
  const usedPct = m.cacheUsedGb / m.cacheLimitGb;
  return (
    <Page title="Maps & offline data">
      <Row
        title="Map sources"
        description="The default source is free OpenStreetMap data. Add XYZ, vector-tile or style URLs. Each source shows its licence."
      >
        <List label="Map sources">
          {m.sources.map((s) => (
            <Item
              key={s.id}
              icon={
                <Icon name={s.kind === 'vector' ? 'layers' : s.id === 'osm' ? 'map' : 'image'} />
              }
              title={s.name}
              detail={[
                s.kind === 'vector' ? 'Vector style URL' : 'Raster XYZ',
                s.id === 'osm' ? s.licence : s.url.replace(/^https?:\/\//, 'https://'),
                s.unreachableSince
                  ? `unreachable since ${lastUsed(s.unreachableSince).replace('today ', '')}`
                  : s.bulk
                    ? 'bulk download allowed'
                    : 'no bulk download',
              ].join(' · ')}
            >
              {s.unreachableSince ? (
                <>
                  <StatusBadge level="caution">Unreachable</StatusBadge>
                  <LinkButton
                    disabled={retrying === s.id}
                    onClick={() => {
                      setRetrying(s.id);
                      // The simulator has no network: the source stays unreachable.
                      window.setTimeout(() => setRetrying(null), 800);
                    }}
                  >
                    {retrying === s.id ? 'Retrying…' : 'Retry'}
                  </LinkButton>
                </>
              ) : m.defaultSource === s.id ? (
                <StatusBadge level="nominal">Default</StatusBadge>
              ) : (
                <LinkButton onClick={() => set({ defaultSource: s.id })}>Set default</LinkButton>
              )}
            </Item>
          ))}
        </List>
        <div className={styles.inline}>
          <Tooltip label="Adding sources is not available yet">
            <Button icon="plus" disabled>
              Add source…
            </Button>
          </Tooltip>
          <Tooltip label="Area download is not available yet">
            <Button variant="ghost" icon="download" disabled>
              Download area…
            </Button>
          </Tooltip>
        </div>
        <InlineMessage level="info">
          Download area is offered only for sources whose licence allows bulk download.
        </InlineMessage>
      </Row>
      <Row
        title="Offline packages"
        description="MBTiles and PMTiles files used when there is no internet."
      >
        <List label="Offline packages">
          {m.packages.map((p) => (
            <Item key={p.id} title={p.file} detail={p.importing === null ? p.detail : undefined}>
              {p.importing !== null ? (
                <ProgressBar label={p.detail} value={p.importing} width={480} />
              ) : (
                <>
                  <LinkButton onClick={() => navigate('/operate')}>Show on map</LinkButton>
                  <LinkButton
                    onClick={() => set({ packages: m.packages.filter((x) => x.id !== p.id) })}
                  >
                    Remove
                  </LinkButton>
                </>
              )}
            </Item>
          ))}
        </List>
        <Tooltip label={NOT_YET}>
          <Button icon="upload" disabled>
            Import package…
          </Button>
        </Tooltip>
      </Row>
      <Row title="Tile cache" description="Tiles you have viewed are kept for offline use.">
        <div className={styles.cacheBar} aria-hidden>
          <span style={{ width: `${Math.min(1, usedPct) * 100}%` }} />
        </div>
        <div className={styles.inline}>
          <span className={cx(styles.grow, 'ugcs-type-readout-s')}>
            {m.cacheUsedGb.toFixed(1)} GB of {m.cacheLimitGb.toFixed(1)} GB used
          </span>
          <div className={styles.field}>
            <NumericField
              label="Limit"
              unit="GB"
              value={m.cacheLimitGb}
              min={0.5}
              max={64}
              step={0.5}
              precision={1}
              onChange={(cacheLimitGb) => set({ cacheLimitGb })}
            />
          </div>
          <LinkButton disabled={m.cacheUsedGb === 0} onClick={() => set({ cacheUsedGb: 0 })}>
            Clear cache
          </LinkButton>
        </div>
      </Row>
      <Row
        title="Elevation data"
        description="Used for terrain-following, the elevation profile and AGL estimates."
      >
        <List label="Elevation sources">
          {m.elevation.map((e) => (
            <Item key={e.id} title={e.name} detail={e.detail}>
              {m.defaultElevation === e.id ? (
                <StatusBadge level="nominal">Default</StatusBadge>
              ) : (
                <LinkButton onClick={() => set({ defaultElevation: e.id })}>Set default</LinkButton>
              )}
              <LinkButton
                disabled={m.defaultElevation === e.id}
                onClick={() => set({ elevation: m.elevation.filter((x) => x.id !== e.id) })}
              >
                Remove
              </LinkButton>
            </Item>
          ))}
        </List>
        <Tooltip label={NOT_YET}>
          <Button icon="plus" disabled>
            Add elevation source…
          </Button>
        </Tooltip>
      </Row>
    </Page>
  );
}

/* ------------------------------------------------------------------ SET-07 */

/** Video (SET-07, Figma 66:3252). */
export function VideoPage() {
  const [v, set] = useSection('video');
  const info = useSystemInfo();
  const [tested, setTested] = useState<'running' | 'done' | null>(null);
  const missing = info?.codecs.filter((c) => !c.available) ?? [];
  return (
    <Page title="Video">
      <Row
        title="Default layout"
        description="Used when the Payload window opens. Each vehicle remembers its own last layout."
      >
        <SegmentedControl
          aria-label="Default video layout"
          value={v.layout}
          onChange={(layout) => set({ layout })}
          options={[
            { value: 'single', label: 'Single' },
            { value: 'split', label: 'Split' },
            { value: 'quad', label: 'Quad' },
          ]}
        />
      </Row>
      <Row
        title="Overlays"
        description="Shown on top of video by default. You can toggle them per feed."
      >
        <Switches
          items={[
            { label: 'Reticle', on: v.reticle, onChange: (reticle) => set({ reticle }) },
            {
              label: 'Telemetry HUD (altitude, speed, heading)',
              on: v.hud,
              onChange: (hud) => set({ hud }),
            },
            {
              label: 'Recording indicator (always shown while recording)',
              on: true,
              onChange: () => undefined,
              disabled: true,
            },
            { label: 'Rule-of-thirds grid', on: v.grid, onChange: (grid) => set({ grid }) },
          ]}
        />
      </Row>
      <Row
        title="Recording"
        description="Video is saved as received. UGCS does not re-encode, so quality and size match the stream."
      >
        <div className={styles.inline}>
          <div className={styles.grow}>
            <TextField label="Folder" size="sm" value={v.folder} readOnly />
          </div>
          <Tooltip label={NOT_YET}>
            <Button icon="download" disabled>
              Choose…
            </Button>
          </Tooltip>
        </div>
        <div className={styles.field}>
          <Dropdown
            label="Container"
            value={v.container}
            onChange={(container) => set({ container })}
            options={[
              { value: 'mkv', label: 'Matroska (.mkv)' },
              { value: 'mp4', label: 'MPEG-4 (.mp4)' },
              { value: 'ts', label: 'MPEG transport stream (.ts)' },
            ]}
          />
        </div>
      </Row>
      <Row
        title="Decoding"
        description="Hardware decoding lowers CPU load and latency when available."
      >
        <Choice
          name="Decoding"
          value={v.decoding}
          onChange={(decoding) => set({ decoding })}
          options={[
            { value: 'auto', label: 'Hardware when available, otherwise software' },
            { value: 'software', label: 'Software only' },
          ]}
        />
        <SegmentedControl
          aria-label="Latency"
          value={v.latency}
          onChange={(latency) => set({ latency })}
          options={[
            { value: 'lowest', label: 'Lowest latency' },
            { value: 'balanced', label: 'Balanced' },
            { value: 'smooth', label: 'Smooth' },
          ]}
        />
      </Row>
      <Row title="Codec support on this computer">
        <List label="Codecs">
          {info?.codecs.map((c) => (
            <Item key={c.id} title={c.name} detail={c.detail}>
              <StatusBadge level={c.available ? 'nominal' : 'caution'}>
                {c.available ? 'Available' : 'Unavailable'}
              </StatusBadge>
            </Item>
          ))}
        </List>
        {missing.map((c) => (
          <InlineMessage key={c.id} level="caution">
            {`${c.name.split(' ')[0]} feeds will show a decoder error on this computer. Ask the camera to send H.264, or install a supported decoder.`}
          </InlineMessage>
        ))}
        <div className={styles.inline}>
          <Button
            icon="play"
            disabled={tested === 'running'}
            onClick={() => {
              setTested('running');
              window.setTimeout(() => setTested('done'), 700);
            }}
          >
            Test decoder
          </Button>
          {tested === 'running' && (
            <CommandStatus state="sending">Decoding test clips…</CommandStatus>
          )}
          {tested === 'done' && info && (
            <CommandStatus state={missing.length ? 'rejected' : 'accepted'}>
              {`${info.codecs.length - missing.length} of ${info.codecs.length} codecs decoded`}
            </CommandStatus>
          )}
        </div>
      </Row>
    </Page>
  );
}
