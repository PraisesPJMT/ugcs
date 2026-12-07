import type { ConfigSection, Param, SetupStepState, VehicleSetup } from '@/services/types';
import { clockNow } from '@/services/clock';

/* ------------------------------------------------------------- Values */

export type Draft = Record<string, number>;

/** Value the GCS will hold after writing: the draft if pending, else the vehicle's. */
export function valueOf(params: Param[], draft: Draft, name: string): number | undefined {
  return name in draft ? draft[name] : params.find((p) => p.name === name)?.value;
}

export const isPending = (draft: Draft, ...names: string[]) => names.some((n) => n in draft);

export function formatNumber(p: Param, v: number): string {
  return v.toFixed(p.precision ?? 0);
}

/** "2 · RTL" for enums, "21.0" otherwise. */
export function formatValue(p: Param, v: number): string {
  const opt = p.options?.find((o) => o.value === v);
  return opt ? `${v} · ${opt.label}` : formatNumber(p, v);
}

/* ------------------------------------------------------------ Sections */

export const SECTION_TITLE: Record<ConfigSection, string> = {
  overview: 'Overview',
  parameters: 'Parameters',
  calibration: 'Calibration',
  power: 'Power',
  safety: 'Safety & failsafe',
  modes: 'Modes & switches',
  inputs: 'Input devices',
  peripherals: 'Peripherals',
  propulsion: 'Propulsion',
  firmware: 'Firmware',
};

/** Sections with a designed page; the rest are listed but not available yet. */
export const BUILT: ConfigSection[] = ['overview', 'parameters', 'calibration', 'safety'];

export function configSection(sub: string | undefined): ConfigSection {
  return sub && sub in SECTION_TITLE && BUILT.includes(sub as ConfigSection)
    ? (sub as ConfigSection)
    : 'overview';
}

/* ---------------------------------------------------------- Setup spine */

export interface SetupStep {
  number: string;
  title: string;
  detail: string;
  state: SetupStepState;
  section: ConfigSection;
  facts?: { label: string; value: string }[];
}

const MOTORS: Record<number, number> = { 1: 4, 2: 6, 3: 8 };

function optionLabel(params: Param[], draft: Draft, name: string): string {
  const p = params.find((x) => x.name === name);
  const v = valueOf(params, draft, name);
  return p?.options?.find((o) => o.value === v)?.label ?? String(v ?? '—');
}

/** The four failsafes the setup checks: battery, RC, GCS, geofence. */
function failsafesSet(params: Param[], draft: Draft) {
  const on = (n: string) => (valueOf(params, draft, n) ?? 0) !== 0;
  return {
    battery: on('BATT_FS_LOW_ACT'),
    rc: on('FS_THR_ENABLE'),
    gcs: on('FS_GCS_ENABLE'),
    fence: on('FENCE_ENABLE'),
  };
}

const short = (label: string) => (label === 'Disabled' || label === 'None' ? 'off' : label);

export function setupSteps(params: Param[], draft: Draft, s: VehicleSetup): SetupStep[] {
  const frameClass = valueOf(params, draft, 'FRAME_CLASS') ?? 1;
  const fs = failsafesSet(params, draft);
  const set = Object.values(fs).filter(Boolean).length;
  const modes = params.filter((p) => /^FLTMODE\d$/.test(p.name)).length;
  const days = Math.round((clockNow() - s.accelCalibratedAt) / 86_400_000);
  return [
    {
      number: '01',
      title: 'Frame & class',
      detail: `${optionLabel(params, draft, 'FRAME_CLASS')} ${optionLabel(params, draft, 'FRAME_TYPE')} · ${MOTORS[frameClass] ?? '?'} motors`,
      state: 'done',
      section: 'parameters',
    },
    {
      number: '02',
      title: 'Accelerometer',
      detail: `6-point · ${days} d ago`,
      state: 'done',
      section: 'calibration',
    },
    {
      number: '03',
      title: 'Compass',
      detail: s.compassCalibrated
        ? `calibrated · interference ${s.compassInterferencePct} %`
        : `Needs calibration · interference ${s.compassInterferencePct} %`,
      state: s.compassCalibrated ? 'done' : 'attention',
      section: 'calibration',
    },
    { number: '04', title: 'Radio', detail: s.radio, state: 'done', section: 'parameters' },
    {
      number: '05',
      title: 'Flight modes',
      detail: `${modes} modes on CH${valueOf(params, draft, 'FLTMODE_CH') ?? 5}`,
      state: 'done',
      section: 'parameters',
    },
    {
      number: '06',
      title: 'Failsafes',
      detail: `${set} of 4 set${fs.gcs ? '' : ' · GCS failsafe off'}`,
      state: set === 4 ? 'done' : 'todo',
      section: 'safety',
      facts: [
        { label: 'BATT', value: short(optionLabel(params, draft, 'BATT_FS_LOW_ACT')) },
        { label: 'RC', value: short(optionLabel(params, draft, 'FS_THR_ENABLE')) },
        { label: 'GCS', value: short(optionLabel(params, draft, 'FS_GCS_ENABLE')) },
      ],
    },
    {
      number: '07',
      title: 'Power',
      detail: `${s.monitors.length} monitors · ${/(\d+\.\d) V/.exec(s.monitors[0] ?? '')?.[1] ?? '—'} V`,
      state: 'done',
      section: 'parameters',
    },
    {
      number: '08',
      title: 'Peripherals',
      detail: s.peripherals,
      state: 'done',
      section: 'parameters',
    },
    {
      number: '09',
      title: 'Motor test',
      detail: 'optional · props off',
      state: 'optional',
      section: 'parameters',
    },
  ];
}

export function setupProgress(steps: SetupStep[]) {
  const complete = steps.filter((s) => s.state === 'done' || s.state === 'optional').length;
  return { complete, total: steps.length, toDo: steps.length - complete };
}

/** The step the operator works on next: the first configuration to-do. */
export const currentStep = (steps: SetupStep[]) => steps.find((s) => s.state === 'todo');

/* ------------------------------------------------------------ Failsafes */

export interface FailsafeRow {
  key: string;
  value: string;
  pending: boolean;
}

/** Overview failsafe summary (CFG-01 · Failsafes). */
export function failsafeRows(
  params: Param[],
  draft: Draft,
  fenceVertices: number | null,
): FailsafeRow[] {
  const v = (n: string) => valueOf(params, draft, n) ?? 0;
  const act = (n: string) => optionLabel(params, draft, n);
  const volts = (n: string) => `${v(n).toFixed(1)} V`;
  return [
    {
      key: 'Battery low',
      value: v('BATT_FS_LOW_ACT') ? `${volts('BATT_LOW_VOLT')} → ${act('BATT_FS_LOW_ACT')}` : 'off',
      pending: isPending(draft, 'BATT_LOW_VOLT', 'BATT_FS_LOW_ACT'),
    },
    {
      key: 'Battery critical',
      value:
        v('BATT_FS_CRT_ACT') && v('BATT_CRT_VOLT')
          ? `${volts('BATT_CRT_VOLT')} → ${act('BATT_FS_CRT_ACT')}`
          : 'off',
      pending: isPending(draft, 'BATT_CRT_VOLT', 'BATT_FS_CRT_ACT'),
    },
    {
      key: 'RC loss',
      value: v('FS_THR_ENABLE')
        ? `${v('RC_FS_TIMEOUT').toFixed(1)} s → ${act('FS_THR_ENABLE')}`
        : 'off',
      pending: isPending(draft, 'FS_THR_ENABLE', 'RC_FS_TIMEOUT'),
    },
    {
      key: 'GCS loss',
      value: v('FS_GCS_ENABLE')
        ? `${v('FS_GCS_TIMEOUT').toFixed(1)} s → ${act('FS_GCS_ENABLE')}`
        : 'off',
      pending: isPending(draft, 'FS_GCS_ENABLE', 'FS_GCS_TIMEOUT'),
    },
    {
      key: 'Geofence',
      value: v('FENCE_ENABLE')
        ? ['on', fenceVertices ? `${fenceVertices} vertices` : null, act('FENCE_ACTION')]
            .filter(Boolean)
            .join(' · ')
        : 'off',
      pending: isPending(draft, 'FENCE_ENABLE', 'FENCE_ACTION', 'FENCE_TYPE'),
    },
  ];
}

export const gcsFailsafeOff = (params: Param[], draft: Draft) =>
  (valueOf(params, draft, 'FS_GCS_ENABLE') ?? 0) === 0;

/* --------------------------------------------------- Safety page fields */

/** Labels used in the safety page where the parameter's own label is terse. */
const FRIENDLY: Record<string, string> = {
  RTL: 'Return to launch',
  'RTL or Land': 'Return to launch',
};
export const friendly = (label: string) => FRIENDLY[label] ?? label;

/** FENCE_TYPE presets offered on the safety page (bitmask values). */
export const FENCE_TYPES = [
  { value: 5, label: 'Polygon + max altitude' },
  { value: 4, label: 'Polygon' },
  { value: 3, label: 'Circle + max altitude' },
  { value: 1, label: 'Max altitude only' },
  { value: 7, label: 'Polygon, circle and max altitude' },
] as const;

/** FS_OPTIONS bits that let a mission continue in AUTO. */
export const FS_OPT_RC_CONTINUE = 1;
export const FS_OPT_GCS_CONTINUE = 16;

export const hasBit = (v: number, bit: number) => (v & bit) !== 0;
export const withBit = (v: number, bit: number, on: boolean) => (on ? v | bit : v & ~bit);

/* ----------------------------------------------------------- Parameters */

const GROUP_LABEL: Record<string, string> = {
  BATT_: 'Battery',
  FS_: 'Failsafe',
  RTL_: 'Return to launch',
  FENCE_: 'Geofence',
  FRAME_: 'Frame',
  FLTMODE: 'Flight modes',
  ATC_: 'Attitude control',
  PSC_: 'Position control',
  WPNAV_: 'Waypoint nav',
  COMPASS_: 'Compass',
  GPS_: 'GNSS',
  RC: 'RC input',
  MOT_: 'Motors',
  MNT1_: 'Mount',
  LOG_: 'Logging',
};

export interface ParamGroup {
  value: string;
  label: string;
  count: number;
}

export function paramGroups(params: Param[]): ParamGroup[] {
  const order = Object.keys(GROUP_LABEL);
  const groups = [...new Set(params.map((p) => p.group))].sort(
    (a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99),
  );
  return groups.map((g) => ({
    value: g,
    label: `${GROUP_LABEL[g] ?? g} · ${g}`,
    count: params.filter((p) => p.group === g).length,
  }));
}

export interface ParamFilter {
  /** "all", "modified" or a group prefix. */
  group: string;
  query: string;
  view: 'all' | 'modified';
  sort: 'asc' | 'desc';
}

export function filterParams(params: Param[], draft: Draft, f: ParamFilter): Param[] {
  const q = f.query.trim().toUpperCase();
  return params
    .filter(
      (p) => f.group === 'all' || (f.group === 'modified' ? p.name in draft : p.group === f.group),
    )
    .filter((p) => f.view === 'all' || p.name in draft)
    .filter((p) => !q || p.name.includes(q) || p.description.toUpperCase().includes(q))
    .sort((a, b) => (f.sort === 'asc' ? 1 : -1) * a.name.localeCompare(b.name));
}

export interface PendingChange {
  name: string;
  from: string;
  to: string;
  note: string;
}

export function pendingChanges(params: Param[], draft: Draft): PendingChange[] {
  return Object.entries(draft).flatMap(([name, to]) => {
    const p = params.find((x) => x.name === name);
    if (!p) return [];
    const opt = (v: number) => p.options?.find((o) => o.value === v);
    // Old value without a unit, new value with it: "3300 → 5200 mAh", "0 (off) → 20.0 V".
    const from = (v: number) => {
      const o = opt(v);
      if (o) return `${v} ${o.label}`;
      return v === 0 && p.unit ? '0 (off)' : formatNumber(p, v);
    };
    const toText = (v: number) => {
      const o = opt(v);
      if (o) return `${v} ${o.label}`;
      return `${formatNumber(p, v)}${p.unit ? ` ${p.unit}` : ''}`;
    };
    return [
      {
        name,
        from: from(p.value),
        to: toText(to),
        note: p.rebootRequired ? 'Takes effect after a reboot' : 'Takes effect immediately',
      },
    ];
  });
}

/** "enum 0 – 5", "0 – 100000 mAh" or "any". */
export function rangeLabel(p: Param): string {
  if (p.options?.length) {
    const vs = p.options.map((o) => o.value);
    return `enum ${Math.min(...vs)} – ${Math.max(...vs)}`;
  }
  if (p.bits) return 'bitmask';
  if (p.min !== undefined && p.max !== undefined)
    return `${p.min} – ${p.max}${p.unit ? ` ${p.unit}` : ''}`;
  return 'any';
}

/** Footer hint listing a parameter's enum values. */
export const enumHint = (p: Param) =>
  p.options ? `${p.name}: enum ${p.options.map((o) => `${o.value} ${o.label}`).join(' · ')}` : null;
