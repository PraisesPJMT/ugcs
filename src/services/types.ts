/**
 * Domain types shared with the Rust backend (src-tauri/src/vehicle/types.rs).
 * Rust is the source of truth; keep these in step (serde camelCase).
 */

export type VehicleCategory =
  | 'multirotor'
  | 'helicopter'
  | 'fixed-wing'
  | 'vtol'
  | 'ugv-wheeled'
  | 'ugv-tracked'
  | 'surface-vessel'
  | 'rov'
  | 'submarine';

/** Layout/workspace profile: drives which layout is persisted (D-82). */
export type VehicleProfile = 'rotorcraft' | 'fixed-wing' | 'vtol' | 'ugv' | 'surface' | 'rov';

/** Capabilities a vehicle reports; panels declare what they need. */
export type Capability =
  | 'attitude'
  | 'heading'
  | 'groundspeed'
  | 'airspeed'
  | 'altitude'
  | 'depth'
  | 'battery'
  | 'gnss'
  | 'link'
  | 'wind'
  | 'current'
  | 'mission'
  | 'camera'
  | 'gimbal'
  | 'vtol-transition'
  | 'fuel'
  | 'airspeed-sensor'
  | 'lift-battery'
  | 'tether'
  | 'leak'
  | 'lights'
  | 'dvl'
  | 'local-position'
  | 'cmd.start'
  | 'cmd.dive'
  | 'cmd.transition'
  | 'cmd.arm'
  | 'cmd.takeoff'
  | 'cmd.land'
  | 'cmd.rtl'
  | 'cmd.hold'
  | 'cmd.goto'
  | 'cmd.surface'
  | 'cmd.stop';

export interface VehicleInfo {
  id: string;
  name: string;
  category: VehicleCategory;
  profile: VehicleProfile;
  /** "Multirotor · ArduPilot" */
  description: string;
  firmware: string;
  capabilities: Capability[];
  /** Flight/drive modes the autopilot offers, grouped as in the mode selector (OPS-09). */
  modes?: VehicleMode[];
}

export interface VehicleMode {
  /** Sent with set-mode, e.g. "AUTO · Mission" (matches Telemetry.mode). */
  id: string;
  label: string;
  /** "AUTO", "ASSISTED", "RETURN · HOLD", "MANUAL" */
  group: string;
  available: boolean;
  /** Why it is unavailable ("Stabilize needs an RC link"). */
  reason?: string;
}

export type LinkStateKind = 'connected' | 'degraded' | 'lost';

export interface Telemetry {
  vehicleId: string;
  /** Unix ms of the newest sample. */
  time: number;
  link: {
    state: LinkStateKind;
    transport: string;
    latencyMs: number;
    rssiDbm: number;
    lossPct: number;
    qualityPct: number;
    /** Seconds since the last message (0 while connected). */
    lostForS: number;
  };
  armed: boolean;
  /** Display mode, e.g. "AUTO · Mission"; short form "AUTO" in the status bar. */
  mode: string;
  modeShort: string;
  lat: number;
  lon: number;
  altAmsl: number;
  /** Altitude above home (air) — or null for surface/ground. */
  altRel: number | null;
  /** Depth below surface (ROV). */
  depth: number | null;
  heading: number;
  roll: number | null;
  pitch: number | null;
  groundSpeed: number;
  airSpeed: number | null;
  climbRate: number | null;
  courseOverGround: number | null;
  throttlePct: number;
  battery: {
    pct: number;
    voltage: number;
    remainingS: number;
    currentA?: number;
    consumedMah?: number;
    cells?: number;
    /** Voltage at which the battery failsafe trips, and its action. */
    failsafe?: { voltage: number; action: string };
  } | null;
  gnss: { fix: string; sats: number; hdop: number } | null;
  wind: { speed: number; gust: number; dir: number } | null;
  /** Commanded values (magenta). */
  target: { speed: number | null; alt: number | null; heading: number | null };
  home: { distM: number; bearing: number };
  distFlownM: number;
  flightTimeS: number;
  vtolRegime: 'hover' | 'transition' | 'forward' | null;
  /** Profile-specific readings; absent fields mean the vehicle doesn't report them. */
  extra?: TelemetryExtra | undefined;
}

export interface Failsafe {
  /** Alert source that triggered it, e.g. "Battery". */
  source: string;
  /** "Battery critical" */
  reason: string;
  /** "BATT_CRT_VOLT < 20.0 V" */
  trigger: string;
  /** "RTL · BATT_FS_CRT_ACT = 1" */
  action: string;
  /** Short action shown on targets and the spine: "RTL", "LAND". */
  short: string;
  /** Unix ms when it triggered. */
  startedAt: number;
}

export interface TelemetryExtra {
  /** Radio name shown in the link tile, e.g. "900 MHz". */
  linkName?: string;
  batteryPacks?: number;
  /** Largest cell/pack voltage spread, V. */
  cellDeltaV?: number;
  fuel?: { pct: number; remainingS: number; source: string };
  airspeedSensor?: { ok: boolean; source: string; deltaMs: number };
  liftBattery?: { pct: number; landings: number };
  /** Seconds spent in the current VTOL transition. */
  transitionS?: number;
  liftMotors?: string;
  stallMarginMs?: number;
  odometerM?: number;
  steerDeg?: number;
  throttleCmdPct?: number;
  direction?: 'Forward' | 'Reverse';
  tether?: { paidOutM: number; lengthM: number };
  leak?: { sensors: number; wet: number };
  lights?: { pct: number; lamps: number };
  dvl?: { lock: boolean; altitudeM: number };
  waterTempC?: number;
  pilotGainPct?: number;
  lateralSpeed?: number;
  /** Position relative to the dive start (DVL), metres east/north. */
  local?: { x: number; y: number };
  /** Active failsafe, if any (DLG-04). */
  failsafe?: Failsafe | null;
  /** Vehicle-side link-loss failsafe timeout, s (FS_GCS_TIMEOUT). */
  gcsFailsafeTimeoutS?: number;
}

export type MissionItemKind =
  | 'takeoff'
  | 'waypoint'
  | 'land'
  | 'rtl'
  | 'loiter'
  | 'roi'
  | 'change-speed'
  | 'camera-trigger'
  | 'surface'
  | 'dive'
  | 'vtol-takeoff'
  | 'vtol-land'
  | 'transition-fw'
  | 'transition-mc'
  | 'landing-approach';

export interface MissionItem {
  seq: number;
  kind: MissionItemKind;
  /** Positional items only. */
  lat?: number;
  lon?: number;
  alt?: number;
  speed?: number;
  holdS?: number;
  /** Acceptance / loiter radius, m. */
  radiusM?: number;
  /** Flight time (s) at which the vehicle passed this item. */
  passedS?: number;
  /** e.g. "Distance 20 m" for a camera trigger. */
  param?: string;
}

export interface Mission {
  id: string;
  name: string;
  items: MissionItem[];
  geofence: [number, number][] | null;
  home: [number, number];
  /** Vehicle-reported current item (1-based seq). */
  currentSeq: number;
  /** "in-sync" when the vehicle's copy matches the GCS copy. */
  sync: 'in-sync' | 'modified' | 'uploading' | 'no-link';
  totalDistM: number;
  /** Planned remaining time, seconds. */
  remainingS: number;
}

/** ROV dive log (no global mission): events on the spine, trail in the local frame. */
export interface DiveLog {
  id: string;
  name: string;
  maxDepthM: number;
  /** Past events, dive time (s) since start. */
  events: { t: number; title: string; detail: string }[];
  /** Current activity (the active spine item), e.g. "Depth hold" since 19:58. */
  current: { t: number; title: string };
  /** Local-frame trail from the dive start, metres east/north. */
  trail: [number, number][];
}

export type AlertLevel = 'advisory' | 'caution' | 'warning' | 'critical';

export interface Alert {
  id: string;
  vehicleId: string;
  level: AlertLevel;
  message: string;
  /** Source subsystem: "Battery", "Link", "Weather"... */
  source: string;
  time: number;
  acknowledged: boolean;
}

export type CommandKind =
  | 'arm'
  | 'disarm'
  | 'takeoff'
  | 'land'
  | 'rtl'
  | 'hold'
  | 'goto'
  | 'pause'
  | 'resume'
  | 'set-mode'
  | 'surface'
  | 'stop'
  | 'start'
  | 'dive'
  | 'transition'
  | 'set-roi'
  | 'set-home'
  | 'emergency-stop';

export interface CommandResult {
  command: CommandKind;
  state: 'sending' | 'accepted' | 'rejected' | 'timedOut';
  text: string;
}
