import type { ReactNode } from 'react';
import { VitalsTile } from '@/ui/instruments';
import { Button, Dropdown, InlineMessage, NumericField } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import type { Param } from '@/services/types';
import {
  FENCE_TYPES,
  FS_OPT_GCS_CONTINUE,
  FS_OPT_RC_CONTINUE,
  friendly,
  hasBit,
  isPending,
  valueOf,
  withBit,
  type Draft,
} from './model';
import styles from './Configure.module.css';

function Setting({
  title,
  body,
  pending,
  children,
}: {
  title: string;
  body: string;
  pending: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cx(styles.setting, pending && styles.settingPending)} aria-label={title}>
      <div className={styles.settingText}>
        <div className={styles.settingTitle}>
          <h3 className={cx(styles.flush, 'ugcs-type-body-emphasis')}>{title}</h3>
          {pending && (
            <span className={cx(styles.pending, 'ugcs-type-readout-xs')}>pending write</span>
          )}
        </div>
        <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>{body}</p>
      </div>
      <div className={styles.settingFields}>{children}</div>
    </section>
  );
}

/**
 * Safety & failsafe (CFG-07 v2, Figma 105:3082): battery, RC, GCS, geofence
 * and RTL behaviour. Edits queue as pending writes; read-only while armed.
 */
export function SafetyPage({
  vehicleName,
  params,
  draft,
  armed,
  onChange,
  onReview,
  onShowParameters,
}: {
  vehicleName: string;
  params: Param[];
  draft: Draft;
  armed: boolean;
  onChange: (name: string, value: number) => void;
  onReview: () => void;
  onShowParameters: () => void;
}) {
  const v = (n: string) => valueOf(params, draft, n) ?? 0;
  const param = (n: string) => params.find((p) => p.name === n);
  const opts = (n: string) =>
    (param(n)?.options ?? []).map((o) => ({ value: String(o.value), label: friendly(o.label) }));
  // Tiles use the parameter's own short label ("→ RTL"); fields use the friendly one.
  const label = (n: string) => param(n)?.options?.find((o) => o.value === v(n))?.label ?? '—';
  const pendingCount = Object.keys(draft).length;

  const num = (name: string, fieldLabel: string, unit: string, scale = 1, precision = 1) => {
    const p = param(name);
    return (
      <NumericField
        label={fieldLabel}
        unit={unit}
        value={v(name) / scale}
        precision={precision}
        step={precision ? 0.1 : 1}
        {...(p?.min !== undefined ? { min: p.min / scale } : {})}
        {...(p?.max !== undefined ? { max: p.max / scale } : {})}
        disabled={armed}
        onChange={(x) => onChange(name, Math.round(x * scale * 1000) / 1000)}
      />
    );
  };
  const pick = (name: string, fieldLabel: string) => (
    <Dropdown
      label={fieldLabel}
      value={String(v(name))}
      options={opts(name)}
      disabled={armed}
      onChange={(x) => onChange(name, Number(x))}
    />
  );
  const inAuto = (bit: number) => (
    <Dropdown
      label="In AUTO"
      value={hasBit(v('FS_OPTIONS'), bit) ? 'continue' : 'failsafe'}
      options={[
        { value: 'continue', label: 'Continue mission' },
        { value: 'failsafe', label: 'Use the failsafe action' },
      ]}
      disabled={armed}
      onChange={(x) => onChange('FS_OPTIONS', withBit(v('FS_OPTIONS'), bit, x === 'continue'))}
    />
  );
  // An FS_OPTIONS edit is pending for a row only if it flips that row's bit.
  const bitPending = (bit: number) =>
    'FS_OPTIONS' in draft && hasBit(v('FS_OPTIONS') ^ (param('FS_OPTIONS')?.value ?? 0), bit);
  const fenceOn = v('FENCE_ENABLE') !== 0;
  const finalAlt = v('RTL_ALT_FINAL');

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div className={styles.pageText}>
          <h2 className={cx(styles.flush, 'ugcs-type-title-panel')}>Safety & failsafe</h2>
          <p className={cx(styles.muted, styles.flush, 'ugcs-type-body-dense')}>
            What the vehicle does on its own when something goes wrong. Changes queue as pending
            writes.
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          icon="sliders"
          className={styles.accentGhost}
          onClick={onShowParameters}
        >
          Show parameters
        </Button>
        <Button size="sm" variant="primary" disabled={!pendingCount} onClick={onReview}>
          {pendingCount ? `Review ${pendingCount} changes` : 'No changes'}
        </Button>
      </header>

      <div className={cx(styles.stats, styles.stats5)}>
        <VitalsTile
          icon="battery"
          label="Battery low"
          meta={`→ ${label('BATT_FS_LOW_ACT')}`}
          value={v('BATT_FS_LOW_ACT') ? v('BATT_LOW_VOLT').toFixed(1) : 'Off'}
          unit={v('BATT_FS_LOW_ACT') ? 'V' : undefined}
          target={isPending(draft, 'BATT_LOW_VOLT', 'BATT_FS_LOW_ACT')}
        />
        <VitalsTile
          icon="battery"
          label="Battery critical"
          meta={`→ ${label('BATT_FS_CRT_ACT')}`}
          value={v('BATT_FS_CRT_ACT') && v('BATT_CRT_VOLT') ? v('BATT_CRT_VOLT').toFixed(1) : 'Off'}
          unit={v('BATT_FS_CRT_ACT') && v('BATT_CRT_VOLT') ? 'V' : undefined}
          target={isPending(draft, 'BATT_CRT_VOLT', 'BATT_FS_CRT_ACT')}
        />
        <VitalsTile
          icon="wifi"
          label="RC loss"
          meta={`→ ${label('FS_THR_ENABLE')}`}
          value={v('FS_THR_ENABLE') ? v('RC_FS_TIMEOUT').toFixed(1) : 'Off'}
          unit={v('FS_THR_ENABLE') ? 's' : undefined}
          target={isPending(draft, 'FS_THR_ENABLE', 'RC_FS_TIMEOUT')}
        />
        <VitalsTile
          icon="satellite"
          label="GCS loss"
          meta={v('FS_GCS_ENABLE') ? `→ ${label('FS_GCS_ENABLE')}` : 'no action'}
          value={v('FS_GCS_ENABLE') ? v('FS_GCS_TIMEOUT').toFixed(1) : 'Off'}
          unit={v('FS_GCS_ENABLE') ? 's' : undefined}
          level={v('FS_GCS_ENABLE') ? undefined : 'warning'}
          target={isPending(draft, 'FS_GCS_ENABLE', 'FS_GCS_TIMEOUT')}
        />
        <VitalsTile
          icon="map"
          label="Geofence"
          meta={fenceOn ? `${label('FENCE_ACTION')} at breach` : 'not enforced'}
          value={fenceOn ? 'On' : 'Off'}
          target={isPending(draft, 'FENCE_ENABLE', 'FENCE_TYPE', 'FENCE_ACTION', 'FENCE_ALT_MAX')}
        />
      </div>

      <div className={styles.settings}>
        <Setting
          title="Battery failsafe"
          body="Low triggers the first action; critical overrides it."
          pending={isPending(
            draft,
            'BATT_LOW_VOLT',
            'BATT_FS_LOW_ACT',
            'BATT_CRT_VOLT',
            'BATT_FS_CRT_ACT',
          )}
        >
          {num('BATT_LOW_VOLT', 'Low voltage', 'V')}
          {pick('BATT_FS_LOW_ACT', 'Low action')}
          {num('BATT_CRT_VOLT', 'Critical voltage', 'V')}
          {pick('BATT_FS_CRT_ACT', 'Critical action')}
        </Setting>
        <Setting
          title="RC loss"
          body="When the radio signal is lost for longer than the timeout."
          pending={
            isPending(draft, 'RC_FS_TIMEOUT', 'FS_THR_ENABLE') || bitPending(FS_OPT_RC_CONTINUE)
          }
        >
          {num('RC_FS_TIMEOUT', 'Timeout', 's')}
          {pick('FS_THR_ENABLE', 'Action')}
          {inAuto(FS_OPT_RC_CONTINUE)}
        </Setting>
        <Setting
          title="GCS loss"
          body="When UGCS stops receiving heartbeats from this vehicle."
          pending={
            isPending(draft, 'FS_GCS_ENABLE', 'FS_GCS_TIMEOUT') || bitPending(FS_OPT_GCS_CONTINUE)
          }
        >
          {pick('FS_GCS_ENABLE', 'Action')}
          {num('FS_GCS_TIMEOUT', 'Timeout', 's')}
          {inAuto(FS_OPT_GCS_CONTINUE)}
        </Setting>
        <Setting
          title="Geofence"
          body="Polygon and altitude limits from the Plan workspace."
          pending={isPending(draft, 'FENCE_ENABLE', 'FENCE_TYPE', 'FENCE_ALT_MAX', 'FENCE_ACTION')}
        >
          <Dropdown
            label="Type"
            value={fenceOn ? String(v('FENCE_TYPE')) : 'off'}
            options={[
              ...FENCE_TYPES.map((t) => ({ value: String(t.value), label: t.label })),
              { value: 'off', label: 'Off' },
            ]}
            disabled={armed}
            onChange={(x) => {
              if (x === 'off') return onChange('FENCE_ENABLE', 0);
              if (!fenceOn) onChange('FENCE_ENABLE', 1);
              onChange('FENCE_TYPE', Number(x));
            }}
          />
          {num('FENCE_ALT_MAX', 'Max altitude', 'm', 1, 0)}
          {pick('FENCE_ACTION', 'Breach action')}
        </Setting>
        <Setting
          title="Return to launch"
          body="Path the vehicle takes home."
          pending={isPending(draft, 'RTL_ALT', 'RTL_ALT_FINAL')}
        >
          {num('RTL_ALT', 'RTL altitude', 'm', 100, 0)}
          {num('RTL_ALT_FINAL', 'Final altitude', 'm', 100, 0)}
          <Dropdown
            label="After RTL"
            value={finalAlt === 0 ? 'land' : 'hover'}
            options={[
              { value: 'land', label: 'Land' },
              { value: 'hover', label: 'Hover at final altitude' },
            ]}
            disabled={armed}
            onChange={(x) => onChange('RTL_ALT_FINAL', x === 'land' ? 0 : Math.max(finalAlt, 500))}
          />
        </Setting>
      </div>

      <InlineMessage level={armed ? 'caution' : 'info'}>
        {armed
          ? `Failsafe changes are blocked while armed. Disarm ${vehicleName} to edit.`
          : `Failsafe changes are blocked while armed. ${vehicleName} is disarmed.`}
      </InlineMessage>
    </div>
  );
}
