import { useState, type ReactNode } from 'react';
import { cx } from '@/ui/cx';
import { Icon, UI_ICONS, VEHICLE_ICONS, type UiIconName, type VehicleIconName } from '@/ui/icons';
import {
  AlertBar,
  AlertListItem,
  ArmedIndicator,
  Button,
  CapabilityState,
  Checkbox,
  CommandStatus,
  ConnectionIndicator,
  Dialog,
  Dropdown,
  HoldButton,
  IconButton,
  InlineConfirm,
  InlineMessage,
  KeyValueList,
  Menu,
  MissionItemRow,
  ModeBadge,
  NumericField,
  ProgressBar,
  Radio,
  SearchField,
  SegmentedControl,
  SlideToConfirm,
  Slider,
  Spinner,
  StatePanel,
  StatusBadge,
  StatusGlyph,
  Table,
  Tabs,
  TelemetryValue,
  TextField,
  Toast,
  Toggle,
  type ButtonVariant,
  type ControlSize,
  type StatusLevel,
} from '@/ui/primitives';
import {
  ContextStrip,
  EmergencyControl,
  NavigationRail,
  Pane,
  StatusBar,
  TitleBar,
  VehicleControlBar,
  VehicleSelector,
} from '@/ui/shell';
import { applyDensity, type Density } from '@/ui/tokens/theme';
import styles from './KitchenSink.module.css';

/**
 * /#/kitchen-sink — every component in Light and Dark side by side (Stage 2).
 * Each column scopes its theme with data-theme, so both render at once.
 */
export function KitchenSink() {
  const [density, setDensity] = useState<Density>('compact');
  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <h1 className="ugcs-type-title-panel">UGCS components</h1>
        <SegmentedControl
          aria-label="Density"
          value={density}
          onChange={(d) => {
            setDensity(d);
            applyDensity(d);
          }}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'comfortable', label: 'Comfortable' },
          ]}
        />
      </div>
      <div className={styles.columns}>
        <div className={styles.column} data-theme="light">
          <h2 className={cx(styles.columnTitle, 'ugcs-type-label-instrument')}>Light</h2>
          <Gallery />
        </div>
        <div className={styles.column} data-theme="dark">
          <h2 className={cx(styles.columnTitle, 'ugcs-type-label-instrument')}>Dark (graphite)</h2>
          <Gallery />
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className="ugcs-type-title-section">{title}</h2>
      {children}
    </section>
  );
}

function Sub({ children }: { children: ReactNode }) {
  return <h3 className={cx(styles.sub, 'ugcs-type-label-instrument')}>{children}</h3>;
}

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'ghost', 'destructive'];
const SIZES: ControlSize[] = ['sm', 'md', 'lg'];
const LEVELS: StatusLevel[] = [
  'nominal',
  'info',
  'advisory',
  'caution',
  'warning',
  'critical',
  'unknown',
  'stale',
];
const MODES = [
  { value: 'manual', label: 'Manual', shortcut: 'M' },
  { value: 'stabilize', label: 'Stabilize', shortcut: 'S' },
  { value: 'loiter', label: 'Loiter', shortcut: 'L' },
  { value: 'auto', label: 'Auto (mission)', shortcut: 'A' },
  { value: 'guided', label: 'Guided', shortcut: 'G' },
  { value: 'acro', label: 'Acro', disabled: true, divider: true },
];

interface Param {
  name: string;
  value: string;
  unit: string;
  def: string;
  desc: string;
  modified?: boolean;
}
const PARAMS: Param[] = [
  { name: 'BATT_LOW_VOLT', value: '21.0', unit: 'V', def: '21.0', desc: 'Low battery voltage' },
  {
    name: 'BATT_CRT_VOLT',
    value: '20.2',
    unit: 'V',
    def: '19.8',
    desc: 'Critical battery voltage',
    modified: true,
  },
  { name: 'RTL_ALT', value: '3000', unit: 'cm', def: '1500', desc: 'RTL altitude' },
];

function Gallery() {
  const [checked, setChecked] = useState<boolean | 'mixed'>(true);
  const [radio, setRadio] = useState('dd');
  const [toggle, setToggle] = useState(true);
  const [seg, setSeg] = useState('map');
  const [slider, setSlider] = useState(65);
  const [tab, setTab] = useState('camera');
  const [wsTab, setWsTab] = useState('operate');
  const [mode, setMode] = useState('loiter');
  const [alt, setAlt] = useState(60);
  const [query, setQuery] = useState('');
  const [rail, setRail] = useState('operate');
  const [selectedRow, setSelectedRow] = useState('RTL_ALT');
  const [selectedItem, setSelectedItem] = useState(7);

  return (
    <>
      <Section title="Icons">
        <div className={styles.row}>
          {(Object.keys(UI_ICONS) as UiIconName[]).map((n) => (
            <Icon key={n} name={n} label={n} />
          ))}
        </div>
        <div className={styles.row}>
          {(Object.keys(VEHICLE_ICONS) as VehicleIconName[]).map((n) => (
            <Icon key={n} name={`vehicle/${n}`} label={n} size="lg" />
          ))}
        </div>
      </Section>

      <Section title="Type">
        <div className={styles.stack}>
          {[
            'display-xl',
            'display-l',
            'display-m',
            'readout-l',
            'readout-m',
            'readout-s',
            'readout-xs',
            'title-panel',
            'title-section',
            'title-pane-header',
            'body-emphasis',
            'body-default',
            'body-dense',
            'label-default',
            'label-micro',
            'label-instrument',
          ].map((t) => (
            <span key={t} className={`ugcs-type-${t}`}>
              {t} · 58.2 m 0123456789
            </span>
          ))}
        </div>
      </Section>

      <Section title="Colour">
        <div className={styles.row}>
          {[
            'surface-canvas',
            'surface-primary',
            'surface-subtle',
            'surface-inverse',
            'accent-solid',
            'accent-subtle',
            'nav-target',
            'status-nominal-fill',
            'status-caution-fill',
            'status-warning-fill',
            'status-critical-fill',
            'instrument-sky',
            'instrument-ground',
            'map-land',
            'map-water',
          ].map((c) => (
            <div key={c} className={styles.swatch}>
              <div className={styles.chip} style={{ background: `var(--ugcs-${c})` }} />
              <span className="ugcs-type-readout-xs">{c}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Buttons">
        {VARIANTS.map((v) => (
          <div key={v} className={styles.row}>
            {SIZES.map((s) => (
              <Button key={s} variant={v} size={s}>
                Button
              </Button>
            ))}
            <Button variant={v} icon="plus">
              With icon
            </Button>
            <Button variant={v} disabled>
              Disabled
            </Button>
          </div>
        ))}
        <Sub>Icon button</Sub>
        {(['ghost', 'secondary'] as const).map((v) => (
          <div key={v} className={styles.row}>
            {SIZES.map((s) => (
              <IconButton
                key={s}
                icon="settings"
                label={`Settings ${v} ${s}`}
                variant={v}
                size={s}
              />
            ))}
            <IconButton icon="settings" label="Selected" variant={v} selected />
            <IconButton icon="settings" label="Disabled" variant={v} disabled />
          </div>
        ))}
        <Sub>Critical command (hold 1.5 s)</Sub>
        <div className={styles.row}>
          <HoldButton onConfirm={() => undefined}>Hold to RTL Survey-01</HoldButton>
          <HoldButton onConfirm={() => undefined} disabled>
            Hold to RTL Survey-01
          </HoldButton>
        </div>
        <Sub>Slide to confirm</Sub>
        <SlideToConfirm
          label="Slide to EMERGENCY STOP"
          sentLabel="Emergency stop sent"
          onConfirm={() => undefined}
        />
      </Section>

      <Section title="Inputs">
        <div className={styles.row} style={{ alignItems: 'flex-start' }}>
          <div style={{ width: 240 }}>
            <TextField label="Label" defaultValue="Survey-01" helper="Helper text" size="sm" />
          </div>
          <div style={{ width: 240 }}>
            <TextField label="Label" defaultValue="Survey-01" helper="Helper text" />
          </div>
          <div style={{ width: 240 }}>
            <TextField
              label="Label"
              defaultValue="Survey-01"
              helper="Helper text"
              size="lg"
              unit="m"
            />
          </div>
        </div>
        <div className={styles.row} style={{ alignItems: 'flex-start' }}>
          <div style={{ width: 240 }}>
            <TextField label="Error" defaultValue="Survey-01" error="Name already used" />
          </div>
          <div style={{ width: 240 }}>
            <TextField label="Disabled" defaultValue="Survey-01" disabled />
          </div>
          <div style={{ width: 240 }}>
            <TextField label="Read-only" defaultValue="Survey-01" readOnly />
          </div>
        </div>
        <div className={styles.row} style={{ alignItems: 'flex-start' }}>
          <div style={{ width: 240 }}>
            <NumericField
              label="Altitude"
              value={alt}
              onChange={setAlt}
              unit="m"
              min={0}
              max={120}
              helper="Range 0 – 120 m"
            />
          </div>
          <div style={{ width: 240 }}>
            <Dropdown label="Flight mode" value={mode} options={MODES} onChange={setMode} />
          </div>
          <div style={{ width: 280, alignSelf: 'flex-end' }}>
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="Search parameters"
              shortcut="Ctrl K"
            />
          </div>
        </div>
        <Sub>Menu</Sub>
        <div style={{ width: 230 }}>
          <Menu items={MODES} selected={mode} onSelect={setMode} aria-label="Flight mode" />
        </div>
      </Section>

      <Section title="Selection">
        <div className={styles.row}>
          <Checkbox label="Show trail" checked={checked} onChange={setChecked} />
          <Checkbox label="Mixed" checked="mixed" onChange={() => undefined} />
          <Checkbox label="Off" checked={false} onChange={() => undefined} />
          <Checkbox label="Disabled" checked onChange={() => undefined} disabled />
        </div>
        <div className={styles.row} role="radiogroup" aria-label="Coordinate format">
          <Radio
            label="Decimal degrees"
            name={`r-${checked}`}
            value="dd"
            checked={radio === 'dd'}
            onChange={setRadio}
          />
          <Radio
            label="DMS"
            name={`r-${checked}`}
            value="dms"
            checked={radio === 'dms'}
            onChange={setRadio}
          />
          <Radio
            label="Disabled"
            name={`r-${checked}`}
            value="x"
            checked={false}
            onChange={setRadio}
            disabled
          />
        </div>
        <div className={styles.row}>
          <Toggle label="Record on arm" on={toggle} onChange={setToggle} />
          <Toggle label="Disabled" on={false} onChange={() => undefined} disabled />
          <Toggle label="Disabled on" on onChange={() => undefined} disabled />
        </div>
        <SegmentedControl
          aria-label="Layout"
          value={seg}
          onChange={setSeg}
          options={[
            { value: 'map', label: 'Map' },
            { value: 'split', label: 'Split' },
            { value: 'video', label: 'Video' },
          ]}
        />
        <Slider aria-label="Gimbal speed" value={slider} onChange={setSlider} unit="%" />
        <Slider
          aria-label="Disabled slider"
          value={65}
          onChange={() => undefined}
          unit="%"
          disabled
        />
        <Tabs
          aria-label="Payload"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'camera', label: 'Camera & Gimbal' },
            { value: 'payloads', label: 'Payloads' },
            { value: 'sensors', label: 'Sensors' },
            { value: 'media', label: 'Media', disabled: true },
          ]}
        />
        <Tabs
          aria-label="Workspaces"
          variant="workspace"
          value={wsTab}
          onChange={setWsTab}
          onClose={() => undefined}
          tabs={[
            { value: 'operate', label: 'Operate', icon: 'gauge' },
            { value: 'mission', label: 'Mission 04', icon: 'route', closable: true },
            { value: 'params', label: 'Parameters', icon: 'sliders', closable: true },
          ]}
        />
      </Section>

      <Section title="Status">
        <div className={styles.row}>
          {LEVELS.map((l) => (
            <StatusGlyph key={l} level={l} label={l} />
          ))}
        </div>
        <div className={styles.row}>
          {(
            ['nominal', 'info', 'advisory', 'caution', 'warning', 'critical', 'unknown'] as const
          ).map((l) => (
            <StatusBadge key={l} level={l}>
              {l[0]?.toUpperCase() + l.slice(1)}
            </StatusBadge>
          ))}
        </div>
        <div className={styles.row}>
          {(['nominal', 'caution', 'warning', 'critical'] as const).map((l) => (
            <StatusBadge key={l} level={l} filled>
              {l[0]?.toUpperCase() + l.slice(1)}
            </StatusBadge>
          ))}
        </div>
        <div className={styles.row}>
          {(['engaged', 'commanded', 'pending', 'unknown'] as const).map((s) => (
            <ModeBadge key={s} mode="AUTO · Mission" state={s} />
          ))}
        </div>
        <div className={styles.row}>
          {(['disarmed', 'arming', 'armed', 'unknown'] as const).map((s) => (
            <ArmedIndicator key={s} state={s} />
          ))}
        </div>
        <div className={styles.row}>
          <ConnectionIndicator state="connected" link="UDP 14550" latencyMs={42} />
          <ConnectionIndicator state="degraded" link="UDP 14550" latencyMs={380} />
          <ConnectionIndicator state="lost" link="UDP 14550" lostForS={6} />
          <ConnectionIndicator state="disconnected" link="UDP 14550" />
        </div>
        <div className={styles.row}>
          {(
            [
              'detecting',
              'available',
              'degraded',
              'stale',
              'lost',
              'missing',
              'unsupported',
            ] as const
          ).map((s) => (
            <CapabilityState key={s} state={s} />
          ))}
        </div>
      </Section>

      <Section title="Feedback">
        <div className={styles.stack}>
          <AlertBar
            level="caution"
            message="Battery 2 cell imbalance 0.21 V"
            moreCount={2}
            onAcknowledge={() => undefined}
            onGoToOperate={() => undefined}
          />
          <AlertBar
            level="warning"
            message="Link degraded · 380 ms"
            onAcknowledge={() => undefined}
            onGoToOperate={() => undefined}
          />
          <AlertBar
            level="critical"
            message="Battery failsafe triggered"
            moreCount={2}
            onAcknowledge={() => undefined}
            onGoToOperate={() => undefined}
          />
        </div>
        <div className={styles.row} style={{ alignItems: 'flex-start' }}>
          <Toast
            level="info"
            title="Mission uploaded"
            body="14 waypoints sent to Survey-01."
            onDismiss={() => undefined}
            timeoutMs={0}
          />
          <Toast
            level="nominal"
            title="Mission uploaded"
            body="14 waypoints sent to Survey-01."
            onDismiss={() => undefined}
            timeoutMs={0}
          />
        </div>
        <div className={styles.surface} style={{ width: 420 }}>
          <AlertListItem
            level="critical"
            title="Battery failsafe triggered"
            source="Survey-01 · Battery"
            time="08:41:06"
          />
          <AlertListItem
            level="warning"
            title="Link degraded"
            source="Survey-01 · Link"
            time="08:40:12"
          />
          <AlertListItem
            level="caution"
            title="Battery 2 cell imbalance"
            source="Survey-01 · Battery"
            time="08:39:52"
            acknowledged
          />
          <AlertListItem
            level="advisory"
            title="Wind above planned limit"
            source="Survey-01 · Weather"
            time="08:39:10"
            acknowledged
          />
        </div>
        <div className={styles.stack} style={{ width: 420 }}>
          <InlineMessage level="info">
            Parameters are read-only while the vehicle is armed.
          </InlineMessage>
          <InlineMessage level="caution">
            Geofence altitude is below the mission ceiling.
          </InlineMessage>
          <InlineMessage level="warning">Home position not set.</InlineMessage>
          <InlineMessage level="critical">Mission upload failed.</InlineMessage>
        </div>
        <div className={styles.row}>
          <CommandStatus state="sending">Sending…</CommandStatus>
          <CommandStatus state="accepted">Accepted</CommandStatus>
          <CommandStatus state="rejected">Rejected</CommandStatus>
          <CommandStatus state="timedOut">No response</CommandStatus>
        </div>
        <InlineConfirm
          title="Clear mission on Survey-01?"
          consequence="The 14 waypoints stored on the vehicle will be removed. This cannot be undone."
          confirmLabel="Clear mission"
          onConfirm={() => undefined}
          onCancel={() => undefined}
        />
        <div className={styles.row} style={{ alignItems: 'flex-start' }}>
          <Dialog
            inline
            open
            title="Upload mission to Survey-01?"
            onClose={() => undefined}
            confirmLabel="Upload"
            onConfirm={() => undefined}
          >
            14 waypoints, 2.4 km, estimated 11 min. The current mission on the vehicle will be
            replaced.
          </Dialog>
          <Dialog
            inline
            open
            title="Arm Survey-01?"
            onClose={() => undefined}
            onConfirm={() => undefined}
            critical={{
              holdLabel: 'Hold to ARM Survey-01',
              checks: [
                { level: 'nominal', text: 'Pre-operation checklist complete' },
                { level: 'nominal', text: 'GNSS: RTK fixed, 18 satellites' },
                { level: 'caution', text: 'Battery 2 cell imbalance 0.21 V' },
              ],
            }}
          >
            Motors will start. Check that the area around the vehicle is clear.
          </Dialog>
        </div>
      </Section>

      <Section title="Data display">
        <div className={styles.row} style={{ gap: 0 }}>
          {(['live', 'target', 'caution', 'warning', 'stale', 'lost'] as const).map((s) => (
            <TelemetryValue
              key={s}
              label="Altitude AGL"
              value="58.2"
              unit="m"
              state={s}
              target={s === 'target' ? '60.0' : undefined}
              ageS={6}
            />
          ))}
        </div>
        <div className={styles.row} style={{ gap: 0 }}>
          {(['live', 'target', 'stale', 'lost'] as const).map((s) => (
            <TelemetryValue
              key={s}
              size="large"
              label="Altitude AGL"
              value="58.2"
              unit="m"
              state={s}
              target={s === 'target' ? '60.0' : undefined}
              ageS={6}
            />
          ))}
        </div>
        <div className={styles.surface} style={{ width: 280 }}>
          <KeyValueList
            rows={[
              ['Firmware', 'ArduCopter 4.5.7'],
              ['Frame', 'Quad X'],
              ['Serial', '00A3-91F2'],
            ]}
          />
        </div>
        <div className={styles.surface} style={{ width: 640 }}>
          <Table
            aria-label="Parameters"
            rows={PARAMS}
            rowKey={(p) => p.name}
            selected={selectedRow}
            onSelect={setSelectedRow}
            isModified={(p) => !!p.modified}
            sort={{ key: 'name', dir: 'asc' }}
            onSort={() => undefined}
            columns={[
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
                render: (p) => p.value,
              },
              { key: 'unit', header: 'Unit', width: 60, tone: 'subtle', render: (p) => p.unit },
              {
                key: 'def',
                header: 'Default',
                width: 80,
                numeric: true,
                tone: 'subtle',
                render: (p) => p.def,
              },
              {
                key: 'desc',
                header: 'Description',
                tone: 'muted',
                modifiable: true,
                render: (p) => (p.modified ? 'Modified, not written' : p.desc),
              },
            ]}
          />
        </div>
        <div className={styles.row}>
          <ProgressBar label="Uploading mission" value={0.64} />
          <ProgressBar label="Uploading mission" value={0.64} status="caution" />
          <ProgressBar label="Uploading mission" value={0.64} status="critical" />
          <ProgressBar label="Downloading parameters" />
          <Spinner />
        </div>
        <div className={styles.row} style={{ alignItems: 'flex-start' }}>
          <div className={styles.surface} style={{ width: 340 }}>
            <StatePanel
              type="empty"
              icon="route"
              title="No mission loaded"
              body="Plan a mission or import a .plan, waypoint or GeoJSON file."
              action={{ label: 'Plan mission', onClick: () => undefined, primary: true }}
            />
          </div>
          <div className={styles.surface} style={{ width: 340 }}>
            <StatePanel
              type="disconnected"
              icon="wifi"
              title="Survey-01 is disconnected"
              body="Last data 2 min ago. Values below are from that time."
              action={{ label: 'Reconnect', onClick: () => undefined }}
            />
          </div>
          <div className={styles.surface} style={{ width: 340 }}>
            <StatePanel
              type="error"
              icon="octagon-alert"
              title='Plugin "Sprayer" stopped'
              body="The plugin raised an error and was isolated. The vehicle is unaffected."
              action={{ label: 'View log', onClick: () => undefined }}
            />
          </div>
          <div className={styles.surface} style={{ width: 340 }}>
            <StatePanel
              type="loading"
              icon="refresh"
              title="Reading parameters"
              body="1,204 of 1,862 received from Survey-01."
            />
          </div>
        </div>
        <div
          className={styles.surface}
          style={{ width: 340 }}
          role="listbox"
          aria-label="Mission items"
        >
          <MissionItemRow
            number={6}
            type="Waypoint"
            detail="60 m rel · 98 m from 5"
            selected={selectedItem === 6}
            onSelect={() => setSelectedItem(6)}
          />
          <MissionItemRow
            number={7}
            type="Waypoint"
            detail="60 m rel · 112 m from 6"
            selected={selectedItem === 7}
            onSelect={() => setSelectedItem(7)}
          />
          <MissionItemRow
            number={8}
            type="Camera trigger"
            detail="Every 20 m"
            warning="Camera not detected"
            selected={selectedItem === 8}
            onSelect={() => setSelectedItem(8)}
          />
        </div>
      </Section>

      <Section title="Shell">
        <p className={styles.sub}>Bars are laid out for the full window; scroll sideways.</p>
        <div className={styles.bleed}>
          <TitleBar
            vehicle={
              <VehicleSelector
                name="Survey-01"
                meta="Multirotor · ArduPilot"
                category="multirotor"
                status="nominal"
                connected
              />
            }
            tabs={
              <Tabs
                aria-label="Workspaces"
                variant="workspace"
                value={wsTab}
                onChange={setWsTab}
                tabs={[
                  { value: 'operate', label: 'Operate', icon: 'gauge' },
                  { value: 'mission', label: 'Mission 04', icon: 'route', closable: true },
                ]}
                onClose={() => undefined}
              />
            }
            link={<ConnectionIndicator state="connected" link="UDP 14550" latencyMs={42} />}
            mode={<ModeBadge mode="AUTO · Mission" state="engaged" />}
            armed={<ArmedIndicator state="armed" />}
          />
        </div>
        <VehicleSelector
          name="Survey-01"
          meta="Multirotor · ArduPilot"
          category="multirotor"
          status="nominal"
          connected={false}
        />
        <ContextStrip
          category="multirotor"
          vehicle="Survey-01"
          mode="AUTO · Mission"
          modeState="engaged"
          armed="armed"
          summary="Alt 58.2 m · GS 12.4 m/s · Batt 72% · Link 42 ms"
          onBackToOperate={() => undefined}
        />
        <div
          className={styles.row}
          style={{ alignItems: 'stretch', flexWrap: 'nowrap', height: 380 }}
        >
          <NavigationRail
            value={rail}
            onChange={setRail}
            items={[
              { value: 'operate', label: 'Operate', icon: 'gauge', shortcut: 'Ctrl 1' },
              { value: 'plan', label: 'Plan', icon: 'route', shortcut: 'Ctrl 2' },
              { value: 'vehicles', label: 'Vehicles', icon: 'plug', shortcut: 'Ctrl 3' },
              { value: 'configure', label: 'Configure', icon: 'sliders', shortcut: 'Ctrl 4' },
              {
                value: 'diagnostics',
                label: 'Diagnostics',
                icon: 'stethoscope',
                shortcut: 'Ctrl 6',
              },
              { value: 'plugins', label: 'Plugins', icon: 'puzzle', shortcut: 'Ctrl 7' },
            ]}
            footer={[
              { value: 'settings', label: 'Settings', icon: 'settings', shortcut: 'Ctrl ,' },
            ]}
          />
          <NavigationRail
            expanded
            value={rail}
            onChange={setRail}
            items={[
              { value: 'operate', label: 'Operate', icon: 'gauge' },
              { value: 'plan', label: 'Plan', icon: 'route' },
              { value: 'vehicles', label: 'Vehicles', icon: 'plug', disabled: true },
            ]}
            footer={[{ value: 'settings', label: 'Settings', icon: 'settings' }]}
          />
          <Pane
            title="Telemetry"
            meta="10 Hz"
            focused
            onDetach={() => undefined}
            onMore={() => undefined}
            className={styles.wide}
          >
            <KeyValueList
              rows={[
                ['Altitude', '58.2 m'],
                ['Ground speed', '12.4 m/s'],
              ]}
            />
          </Pane>
        </div>
        <div className={styles.bleed}>
          <VehicleControlBar
            mode="AUTO · Mission"
            modeState="engaged"
            onModeMenu={() => undefined}
            armed="armed"
            armCommand={{
              id: 'disarm',
              label: 'Hold to disarm',
              critical: true,
              onRun: () => undefined,
            }}
            commands={[
              { id: 'takeoff', label: 'Hold to take off', critical: true, onRun: () => undefined },
              { id: 'land', label: 'Hold to land', critical: true, onRun: () => undefined },
              { id: 'rtl', label: 'Hold to return', critical: true, onRun: () => undefined },
              { id: 'hold', label: 'Hold position', onRun: () => undefined },
              { id: 'goto', label: 'Go to…', onRun: () => undefined },
            ]}
            status={{ state: 'accepted', text: 'Accepted' }}
            onOverflow={() => undefined}
          />
        </div>
        <div className={styles.bleed} style={{ display: 'flex' }}>
          <StatusBar
            left={[
              { key: 'link', label: 'Link', value: '98% · 42 ms' },
              { key: 'mode', label: 'Mode', value: 'AUTO' },
              { key: 'armed', label: 'Armed', value: 'Yes' },
              { key: 'power', label: 'Power', value: '72% · 22.8 V', state: 'caution' },
              { key: 'gnss', label: 'GNSS', value: 'RTK · 18' },
              { key: 'wp', label: 'WP', value: '7 / 14', state: 'warning' },
            ]}
            right={[
              { key: 'alerts', label: 'Alerts', value: '1 critical', state: 'critical' },
              { key: 'utc', label: 'UTC', value: '08:41:06' },
            ]}
          />
          <EmergencyControl vehicle="Survey-01" linked onEmergencyStop={() => undefined} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <EmergencyControl vehicle="Survey-01" linked={false} onEmergencyStop={() => undefined} />
        </div>
      </Section>
    </>
  );
}
