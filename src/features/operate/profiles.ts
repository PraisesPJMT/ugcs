import type { IconName } from '@/ui/icons';
import type { Capability, CommandKind, MissionItem, VehicleProfile } from '@/services/types';

/**
 * Per-profile presentation for Operate v2 (Figma 63:10211 rotorcraft,
 * 74:11513 UGV, 77:14123 ROV, 77:15254 fixed-wing, 77:16149 VTOL). Values
 * still come from telemetry; this only decides labels, order and which
 * readings a profile leads with. Capabilities still gate every item.
 */

export type VitalId =
  | 'vtol-phase'
  | 'battery'
  | 'lift-battery'
  | 'fuel'
  | 'airspeed-sensor'
  | 'tether'
  | 'leak'
  | 'lights'
  | 'dvl'
  | 'link'
  | 'gnss'
  | 'wind';

export type FlightFieldId =
  | 'time'
  | 'dive-time'
  | 'odometer'
  | 'home'
  | 'dive-start'
  | 'throttle'
  | 'pitch-roll'
  | 'stall'
  | 'lift-motors'
  | 'water-temp'
  | 'pilot-gain'
  | 'nextwp'
  | 'climb'
  | 'dist'
  | 'battime';

export interface PhaseCommand {
  id: CommandKind;
  label: string;
  critical: boolean;
  cap: Capability;
  icon?: IconName;
}

export interface SpineWindow {
  /** Done items shown above the active one. */
  before: number;
  /** Next items shown below it. */
  after: number;
  /** Final items pinned to the end of the list (landing sequence). */
  pinLast: number;
}

export interface OperateProfile {
  vitals: VitalId[];
  /** Wind tile meta: gust (rotorcraft) or direction (fixed-wing). */
  windMeta: 'gust' | 'from';
  speedRibbon: {
    label: string;
    source: 'ground' | 'air';
    max: number;
    targetLabel: string;
    secondary: 'airspeed' | 'groundspeed' | 'direction' | 'lateral';
  };
  verticalRibbon: {
    label: string;
    source: 'alt' | 'throttle' | 'depth';
    max: number;
    targetLabel: string;
    secondary: 'vs' | 'steer';
  };
  dataTitle: string;
  flightData: FlightFieldId[];
  commands: PhaseCommand[];
  /** Facts shown under the active spine item. */
  spineFacts: ('alt' | 'spd' | 'aspd' | 'radius' | 'hold')[];
  spine: SpineWindow;
  /** Spine title overrides per item kind. */
  kindLabels?: Partial<Record<MissionItem['kind'], string>>;
  /** Payload inset (OPS-13) over the map, when the vehicle has a camera. */
  inset?: { w: number; h: number };
  /** Camera footprint on the map (aerial cameras only). */
  footprint: boolean;
}

const HOLD_POSITION: PhaseCommand = {
  id: 'hold',
  label: 'Hold position',
  critical: false,
  cap: 'cmd.hold',
  icon: 'pause',
};
const GOTO: PhaseCommand = {
  id: 'goto',
  label: 'Go to…',
  critical: false,
  cap: 'cmd.goto',
  icon: 'crosshair',
};
const RETURN: PhaseCommand = { id: 'rtl', label: 'Hold to return', critical: true, cap: 'cmd.rtl' };

const AIR_FIELDS: FlightFieldId[] = [
  'time',
  'home',
  'throttle',
  'nextwp',
  'climb',
  'dist',
  'battime',
];

export const PROFILES: Record<VehicleProfile, OperateProfile> = {
  rotorcraft: {
    vitals: ['battery', 'link', 'gnss', 'wind'],
    windMeta: 'gust',
    speedRibbon: {
      label: 'GND SPEED',
      source: 'ground',
      max: 25,
      targetLabel: 'cmd',
      secondary: 'airspeed',
    },
    verticalRibbon: {
      label: 'ALT · AGL',
      source: 'alt',
      max: 120,
      targetLabel: 'target',
      secondary: 'vs',
    },
    dataTitle: 'FLIGHT DATA',
    flightData: AIR_FIELDS,
    commands: [
      { id: 'takeoff', label: 'Hold to take off', critical: true, cap: 'cmd.takeoff' },
      { id: 'land', label: 'Hold to land', critical: true, cap: 'cmd.land' },
      RETURN,
      HOLD_POSITION,
      GOTO,
    ],
    spineFacts: ['alt', 'spd', 'hold'],
    spine: { before: 3, after: 5, pinLast: 0 },
    footprint: true,
  },
  'fixed-wing': {
    vitals: ['battery', 'airspeed-sensor', 'link', 'gnss', 'wind'],
    windMeta: 'from',
    speedRibbon: {
      label: 'AIRSPEED',
      source: 'air',
      max: 40,
      targetLabel: 'cruise',
      secondary: 'groundspeed',
    },
    verticalRibbon: {
      label: 'ALT · REL',
      source: 'alt',
      max: 200,
      targetLabel: 'target',
      secondary: 'vs',
    },
    dataTitle: 'FLIGHT DATA',
    flightData: ['time', 'home', 'stall', 'nextwp', 'climb', 'dist', 'battime'],
    commands: [
      { id: 'takeoff', label: 'Hold to launch', critical: true, cap: 'cmd.takeoff' },
      { id: 'land', label: 'Hold to land', critical: true, cap: 'cmd.land' },
      RETURN,
      { id: 'hold', label: 'Loiter here', critical: false, cap: 'cmd.hold', icon: 'pause' },
      GOTO,
    ],
    spineFacts: ['alt', 'aspd', 'radius'],
    spine: { before: 2, after: 2, pinLast: 2 },
    kindLabels: { loiter: 'Loiter turns' },
    footprint: true,
  },
  vtol: {
    vitals: ['vtol-phase', 'battery', 'lift-battery', 'link', 'wind'],
    windMeta: 'from',
    speedRibbon: {
      label: 'AIRSPEED',
      source: 'air',
      max: 40,
      targetLabel: 'cruise',
      secondary: 'groundspeed',
    },
    verticalRibbon: {
      label: 'ALT · REL',
      source: 'alt',
      max: 200,
      targetLabel: 'target',
      secondary: 'vs',
    },
    dataTitle: 'FLIGHT DATA',
    flightData: ['time', 'home', 'lift-motors', 'nextwp', 'climb', 'dist', 'battime'],
    commands: [
      { id: 'takeoff', label: 'Hold to VTOL take off', critical: true, cap: 'cmd.takeoff' },
      { id: 'land', label: 'Hold to VTOL land', critical: true, cap: 'cmd.land' },
      RETURN,
      {
        id: 'transition',
        label: 'Hold to transition',
        critical: false,
        cap: 'cmd.transition',
        icon: 'pause',
      },
      GOTO,
    ],
    spineFacts: ['alt', 'aspd', 'radius'],
    spine: { before: 2, after: 1, pinLast: 2 },
    footprint: true,
  },
  ugv: {
    vitals: ['battery', 'fuel', 'link', 'gnss'],
    windMeta: 'gust',
    speedRibbon: {
      label: 'GND SPEED',
      source: 'ground',
      max: 8,
      targetLabel: 'cmd',
      secondary: 'direction',
    },
    verticalRibbon: {
      label: 'THROTTLE',
      source: 'throttle',
      max: 100,
      targetLabel: 'cmd',
      secondary: 'steer',
    },
    dataTitle: 'DRIVE DATA',
    flightData: ['odometer', 'home', 'pitch-roll', 'nextwp', 'dist', 'battime'],
    commands: [
      { id: 'start', label: 'Hold to start', critical: true, cap: 'cmd.start' },
      { id: 'stop', label: 'Hold to stop', critical: true, cap: 'cmd.stop' },
      RETURN,
      { id: 'pause', label: 'Pause', critical: false, cap: 'cmd.hold', icon: 'pause' },
      GOTO,
    ],
    spineFacts: ['spd', 'radius', 'hold'],
    spine: { before: 3, after: 5, pinLast: 0 },
    kindLabels: { takeoff: 'Waypoint', rtl: 'Return to start' },
    inset: { w: 384, h: 216 },
    footprint: false,
  },
  surface: {
    vitals: ['battery', 'fuel', 'link', 'gnss', 'wind'],
    windMeta: 'gust',
    speedRibbon: {
      label: 'SOG',
      source: 'ground',
      max: 10,
      targetLabel: 'cmd',
      secondary: 'direction',
    },
    verticalRibbon: {
      label: 'THROTTLE',
      source: 'throttle',
      max: 100,
      targetLabel: 'cmd',
      secondary: 'steer',
    },
    dataTitle: 'NAV DATA',
    flightData: ['odometer', 'home', 'nextwp', 'dist', 'battime'],
    commands: [
      { id: 'start', label: 'Hold to start', critical: true, cap: 'cmd.start' },
      { id: 'stop', label: 'Hold to stop', critical: true, cap: 'cmd.stop' },
      RETURN,
      { id: 'pause', label: 'Pause', critical: false, cap: 'cmd.hold', icon: 'pause' },
      GOTO,
    ],
    spineFacts: ['spd', 'radius', 'hold'],
    spine: { before: 3, after: 5, pinLast: 0 },
    inset: { w: 384, h: 216 },
    footprint: false,
  },
  rov: {
    vitals: ['battery', 'tether', 'leak', 'lights', 'dvl'],
    windMeta: 'gust',
    speedRibbon: {
      label: 'FWD SPEED',
      source: 'ground',
      max: 3,
      targetLabel: 'hold',
      secondary: 'lateral',
    },
    verticalRibbon: {
      label: 'DEPTH',
      source: 'depth',
      max: 100,
      targetLabel: 'hold',
      secondary: 'vs',
    },
    dataTitle: 'DIVE DATA',
    flightData: ['dive-time', 'dive-start', 'water-temp', 'pilot-gain', 'battime'],
    commands: [
      { id: 'dive', label: 'Hold to dive', critical: true, cap: 'cmd.dive' },
      { id: 'surface', label: 'Hold to surface', critical: true, cap: 'cmd.surface' },
      {
        id: 'hold',
        label: 'Hold depth & heading',
        critical: false,
        cap: 'cmd.hold',
        icon: 'pause',
      },
    ],
    spineFacts: [],
    spine: { before: 4, after: 1, pinLast: 0 },
    inset: { w: 480, h: 270 },
    footprint: false,
  },
};
