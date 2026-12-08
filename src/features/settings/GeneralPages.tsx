import { useState } from 'react';
import {
  Button,
  Dialog,
  Dropdown,
  InlineMessage,
  NumericField,
  SegmentedControl,
  Slider,
  StatusBadge,
  TextField,
  Toggle,
} from '@/ui/primitives';
import { cx } from '@/ui/cx';
import { playAlertTone } from '@/services/audio';
import { pickLogoImage } from '@/services/files';
import { useLogo } from '@/services/logo';
import { diagnosticsBackend } from '@/services/diagnostics';
import type { AppSettings } from '@/services/settings';
import { useSettingsStore } from '@/state/settings';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import { Choice, LinkButton, Page, Row, Switches } from './kit';
import { COORD_EXAMPLE, applyPreset, setQuantity, unitsExample } from './model';
import styles from './Settings.module.css';

const useSection = <K extends keyof AppSettings>(k: K) => {
  const value = useSettingsStore((s) => s.settings[k]);
  const update = useSettingsStore((s) => s.update);
  return [value, (patch: Partial<AppSettings[K]>) => update(k, patch)] as const;
};

/* ------------------------------------------------------------------ SET-01 */

function ThemeCard({
  theme,
  on,
  onPick,
}: {
  theme: 'light' | 'dark';
  on: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      className={cx(styles.themeCard, on && styles.themeOn)}
      aria-pressed={on}
      aria-label={`${theme === 'light' ? 'Light' : 'Dark'} theme`}
      onClick={onPick}
    >
      {/* Preview scoped to its own theme: tokens only. */}
      <span className={styles.themePreview} data-theme={theme}>
        <span className={styles.previewBar} />
        <span className={styles.previewPane} />
        <span className={styles.previewAccent} />
      </span>
      <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
        {theme === 'light' ? 'Light' : 'Dark'}
      </span>
    </button>
  );
}

/** General & appearance (SET-01, Figma 55:404). */
export function GeneralPage() {
  const [g, set] = useSection('general');
  const logo = useLogo();
  const [logoMsg, setLogoMsg] = useState<{ level: 'info' | 'warning'; text: string } | null>(null);
  return (
    <Page title="General & appearance">
      <Row title="Theme" description="Dark is recommended for field operations and low light.">
        <SegmentedControl
          aria-label="Theme"
          value={g.theme}
          onChange={(theme) => set({ theme })}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
            { value: 'system', label: 'Match system' },
          ]}
        />
        <div className={styles.themes}>
          <ThemeCard
            theme="light"
            on={g.theme === 'light'}
            onPick={() => set({ theme: 'light' })}
          />
          <ThemeCard theme="dark" on={g.theme === 'dark'} onPick={() => set({ theme: 'dark' })} />
        </div>
      </Row>
      <Row
        title="Density"
        description="Compact fits more telemetry; comfortable suits touch screens."
      >
        <SegmentedControl
          aria-label="Density"
          value={g.density}
          onChange={(density) => set({ density })}
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'comfortable', label: 'Comfortable' },
            { value: 'auto', label: 'Auto' },
          ]}
        />
      </Row>
      <Row title="Language">
        <div className={styles.field}>
          <Dropdown
            label="Interface language"
            value={g.language}
            onChange={(language) => set({ language })}
            options={[
              { value: 'en-GB', label: 'English (United Kingdom)' },
              { value: 'en-US', label: 'English (United States)' },
            ]}
          />
        </div>
      </Row>
      <Row
        title="Logo"
        description="Shown in the title bar and splash. SVG, PNG, JPG or WebP; square works best. Test on light and dark."
      >
        <div className={styles.logoRow}>
          {(['light', 'dark'] as const).map((theme) => (
            <span key={theme} className={styles.logoTile} data-theme={theme}>
              {logo ? (
                <img className={styles.logoImage} src={logo} alt={`Logo on ${theme}`} />
              ) : (
                <span className={cx(styles.logoMark, 'ugcs-type-label-default')}>UG</span>
              )}
            </span>
          ))}
          <div className={styles.stack}>
            <Button
              onClick={() =>
                void pickLogoImage().then((r) => {
                  if (!r) return;
                  if ('error' in r) return setLogoMsg({ level: 'warning', text: r.error });
                  setLogoMsg(r.note ? { level: 'info', text: r.note } : null);
                  set({ logo: r.dataUrl });
                })
              }
            >
              Replace logo…
            </Button>
            <LinkButton
              disabled={!g.logo}
              onClick={() => {
                setLogoMsg(null);
                set({ logo: null });
              }}
            >
              Reset to default logo
            </LinkButton>
          </div>
        </div>
        {logoMsg && <InlineMessage level={logoMsg.level}>{logoMsg.text}</InlineMessage>}
      </Row>
      <Row title="Start-up">
        <Switches
          items={[
            {
              label: 'Restore last window layout',
              on: g.restoreLayout,
              onChange: (restoreLayout) => set({ restoreLayout }),
            },
            {
              label: 'Open Payload window on the second display',
              on: g.payloadOnSecondDisplay,
              onChange: (payloadOnSecondDisplay) => set({ payloadOnSecondDisplay }),
            },
            {
              label: 'Connect saved links automatically',
              on: g.connectSavedLinks,
              onChange: (connectSavedLinks) => set({ connectSavedLinks }),
            },
            {
              label: 'Show Welcome when no vehicle is connected',
              on: g.showWelcome,
              onChange: (showWelcome) => set({ showWelcome }),
            },
          ]}
        />
      </Row>
      <Row title="Operator" description="Recorded in logs and mission files.">
        <div className={styles.field}>
          <TextField
            label="Operator name"
            size="sm"
            value={g.operator}
            onChange={(e) => set({ operator: e.target.value })}
          />
        </div>
      </Row>
    </Page>
  );
}

/* ------------------------------------------------------------------ SET-02 */

type Units = AppSettings['units'];

const QUANTITIES: {
  key: keyof Units;
  label: string;
  options: { value: string; label: string }[];
}[] = [
  {
    key: 'distance',
    label: 'Distance',
    options: [
      { value: 'm-km', label: 'Metres · km' },
      { value: 'ft-mi', label: 'Feet · miles' },
      { value: 'm-nm', label: 'Metres · NM' },
    ],
  },
  {
    key: 'altitude',
    label: 'Altitude',
    options: [
      { value: 'm', label: 'Metres' },
      { value: 'ft', label: 'Feet' },
    ],
  },
  {
    key: 'depth',
    label: 'Depth',
    options: [
      { value: 'm', label: 'Metres' },
      { value: 'ft', label: 'Feet' },
    ],
  },
  {
    key: 'speed',
    label: 'Speed',
    options: [
      { value: 'mps', label: 'Metres per second' },
      { value: 'kmh', label: 'Kilometres per hour' },
      { value: 'mph', label: 'Miles per hour' },
      { value: 'kn', label: 'Knots' },
    ],
  },
  {
    key: 'vspeed',
    label: 'Vertical speed',
    options: [
      { value: 'mps', label: 'Metres per second' },
      { value: 'ftmin', label: 'Feet per minute' },
    ],
  },
  {
    key: 'temperature',
    label: 'Temperature',
    options: [
      { value: 'c', label: 'Celsius' },
      { value: 'f', label: 'Fahrenheit' },
    ],
  },
  {
    key: 'pressure',
    label: 'Pressure',
    options: [
      { value: 'hpa', label: 'Hectopascal' },
      { value: 'inhg', label: 'Inches of mercury' },
    ],
  },
  {
    key: 'volume',
    label: 'Volume',
    options: [
      { value: 'l', label: 'Litres' },
      { value: 'gal', label: 'US gallons' },
    ],
  },
  {
    key: 'fuel',
    label: 'Fuel',
    options: [
      { value: 'l', label: 'Litres' },
      { value: 'gal', label: 'US gallons' },
    ],
  },
];

/** Units & formats (SET-02, Figma 65:1416). */
export function UnitsPage() {
  const u = useSettingsStore((s) => s.settings.units);
  const replace = (next: Units) => useSettingsStore.getState().update('units', next);
  return (
    <Page title="Units & formats">
      <Row
        title="Preset"
        description="Sets every quantity below. Changing one quantity marks the preset as Custom."
      >
        <SegmentedControl
          aria-label="Unit preset"
          value={u.preset === 'custom' ? 'metric' : u.preset}
          onChange={(p) => replace(applyPreset(u, p))}
          options={[
            { value: 'metric', label: 'Metric' },
            { value: 'imperial', label: 'Imperial' },
            { value: 'nautical', label: 'Nautical' },
          ]}
        />
        {u.preset === 'custom' && <StatusBadge level="info">Custom</StatusBadge>}
      </Row>
      <Row
        title="Quantities"
        description="Applies everywhere: instruments, map, logs and exports. Values are stored in SI."
      >
        <div className={styles.grid3}>
          {QUANTITIES.map((q) => (
            <Dropdown
              key={q.key}
              label={q.label}
              value={u[q.key]}
              options={q.options}
              onChange={(v) => replace(setQuantity(u, q.key, v as never))}
            />
          ))}
        </div>
        <p className={cx(styles.flush, 'ugcs-type-readout-xs')}>
          <span className={styles.muted}>Example </span>
          {unitsExample(u)}
        </p>
      </Row>
      <Row
        title="Coordinates"
        description="Format for map readouts, mission items and copy to clipboard."
      >
        <Choice
          name="Coordinate format"
          value={u.coordinates}
          onChange={(coordinates) => replace({ ...u, coordinates })}
          options={[
            {
              value: 'dd',
              label: (
                <>
                  Decimal degrees{' '}
                  <span className={cx(styles.example, 'ugcs-type-readout-xs')}>
                    {COORD_EXAMPLE.dd}
                  </span>
                </>
              ),
            },
            {
              value: 'dms',
              label: (
                <>
                  Degrees, minutes, seconds{' '}
                  <span className={cx(styles.example, 'ugcs-type-readout-xs')}>
                    {COORD_EXAMPLE.dms}
                  </span>
                </>
              ),
            },
            {
              value: 'mgrs',
              label: (
                <>
                  MGRS{' '}
                  <span className={cx(styles.example, 'ugcs-type-readout-xs')}>
                    {COORD_EXAMPLE.mgrs}
                  </span>
                </>
              ),
            },
          ]}
        />
      </Row>
      <Row title="Time" description="Logs are always stored in UTC.">
        <div className={styles.inline}>
          <SegmentedControl
            aria-label="Time zone"
            value={u.time}
            onChange={(time) => replace({ ...u, time })}
            options={[
              { value: 'utc', label: 'UTC' },
              { value: 'local', label: 'Local' },
              { value: 'both', label: 'Both' },
            ]}
          />
          <div className={styles.field}>
            <Dropdown
              label="Clock"
              value={u.clock}
              onChange={(clock) => replace({ ...u, clock })}
              options={[
                { value: '24', label: '24-hour' },
                { value: '12', label: '12-hour' },
              ]}
            />
          </div>
        </div>
      </Row>
      <Row title="Per-vehicle overrides">
        <InlineMessage level="info">
          A vehicle profile can override units, for example depth in feet for an ROV. Edit overrides
          in Vehicles › Profile.
        </InlineMessage>
      </Row>
    </Page>
  );
}

/* ------------------------------------------------------------------ SET-03 */

const LEVELS = ['critical', 'warning', 'caution', 'advisory'] as const;
const LEVEL_TEXT = {
  critical: 'Critical',
  warning: 'Warning',
  caution: 'Caution',
  advisory: 'Advisory',
};

/** Alerts & audio (SET-03, Figma 65:1805). */
export function AlertsPage() {
  const [a, set] = useSection('alerts');
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const [confirmOff, setConfirmOff] = useState(false);
  const level = (
    k: (typeof LEVELS)[number],
    patch: Partial<AppSettings['alerts']['levels']['critical']>,
  ) => set({ levels: { ...a.levels, [k]: { ...a.levels[k], ...patch } } });

  return (
    <Page title="Alerts & audio">
      <Row
        title="Audio by alert level"
        description="Each level has its own sound. Critical audio stays on unless you confirm turning it off."
      >
        <div className={styles.table} role="table" aria-label="Alert audio">
          <div className={cx(styles.tableHead, 'ugcs-type-label-default')} role="row">
            <span role="columnheader">Level</span>
            <span role="columnheader">Sound</span>
            <span role="columnheader">Volume</span>
            <span role="columnheader" aria-label="Test" />
          </div>
          {LEVELS.map((k) => {
            const l = a.levels[k];
            return (
              <div key={k} className={styles.tableRow} role="row">
                <span role="cell">
                  <StatusBadge level={k} filled={k !== 'advisory'}>
                    {LEVEL_TEXT[k]}
                  </StatusBadge>
                </span>
                <span role="cell">
                  <Toggle
                    label={k === 'critical' && l.sound ? 'Always on' : l.sound ? 'On' : 'Off'}
                    aria-label={`${LEVEL_TEXT[k]} sound`}
                    on={l.sound}
                    onChange={(on) =>
                      k === 'critical' && !on ? setConfirmOff(true) : level(k, { sound: on })
                    }
                  />
                </span>
                <span role="cell" className={styles.volume}>
                  <Slider
                    aria-label={`${LEVEL_TEXT[k]} volume`}
                    value={l.volume}
                    min={0}
                    max={100}
                    unit="%"
                    disabled={!l.sound}
                    onChange={(volume) => level(k, { volume })}
                  />
                </span>
                <span role="cell">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="play"
                    className={styles.accent}
                    aria-label={`Test ${LEVEL_TEXT[k]} sound`}
                    onClick={() => playAlertTone(k, l.volume)}
                  >
                    Test
                  </Button>
                </span>
              </div>
            );
          })}
        </div>
        <InlineMessage level="caution">
          Turning off critical audio asks for confirmation and is recorded in the event log.
        </InlineMessage>
      </Row>
      <Row
        title="Link-loss threshold"
        description="Time without a heartbeat before Link lost is raised. Shorter values react faster but give more false alarms on weak links."
      >
        <div className={styles.grid2}>
          <NumericField
            label="Raise link lost after"
            unit="s"
            value={a.linkLostS}
            min={1}
            max={30}
            step={0.5}
            precision={1}
            helper="Range 1 – 30 s. Default 3 s."
            onChange={(linkLostS) => set({ linkLostS })}
          />
          <NumericField
            label="Stale data after"
            unit="×"
            value={a.staleFactor}
            min={1.5}
            max={10}
            step={0.5}
            precision={1}
            helper="× the expected update interval"
            onChange={(staleFactor) => set({ staleFactor })}
          />
        </div>
      </Row>
      <Row
        title="Critical command confirmation"
        description="How you confirm arm, disarm, land, return and emergency actions."
      >
        <Choice
          name="Confirmation"
          value={a.confirmMode}
          onChange={(confirmMode) => set({ confirmMode })}
          options={[
            { value: 'hold', label: 'Hold to confirm' },
            { value: 'slide', label: 'Slide to confirm (touch screens)' },
          ]}
        />
        <div className={styles.field}>
          <NumericField
            label="Hold duration"
            unit="s"
            value={a.holdS}
            min={0.8}
            max={3}
            step={0.1}
            precision={1}
            helper="Range 0.8 – 3.0 s"
            onChange={(holdS) => set({ holdS })}
          />
        </div>
      </Row>
      <Dialog
        open={confirmOff}
        title="Turn off critical alert sound?"
        width={480}
        onClose={() => setConfirmOff(false)}
        confirmLabel="Turn off"
        onConfirm={() => {
          setConfirmOff(false);
          level('critical', { sound: false });
          void diagnosticsBackend().record({
            id: `settings-critical-audio-${Date.now()}`,
            vehicleId: vehicle?.id ?? '',
            time: Date.now(),
            level: 'warning',
            source: 'You · Settings',
            text: 'Critical alert sound turned off',
          });
        }}
      >
        Critical alerts will show without sound until you turn it back on. This is recorded in the
        event log.
      </Dialog>
    </Page>
  );
}
