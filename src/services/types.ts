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
  /** Short alert-centre title ("Wind exceeds planned limit"). */
  summary?: string;
  /** Alert-centre readout line ("9.8 > 8.0 m/s"). */
  detail?: string;
}

/** Pre-operation checklist item (OPS-14). */
export type CheckState = 'passed' | 'failed' | 'pending' | 'skipped';
export interface ChecklistItem {
  id: string;
  title: string;
  /** Reading or instruction: "22.9 V · 98 %", "Tilt sweep −90° → 0°". */
  detail?: string | undefined;
  /** Lower-case name for the "+3 more · camera, logging, home" line. */
  short?: string | undefined;
  /** Auto checks evaluate telemetry; manual ones need the operator. */
  mode: 'auto' | 'manual';
  state: CheckState;
  required: boolean;
  /** Pending auto checks that wait on something: "auto when RC detected". */
  waitingFor?: string | undefined;
  /** Multi-step manual checks. */
  steps?: { current: number; total: number } | undefined;
  /** Who completes it ("Operator"). */
  by?: string | undefined;
  /** Epoch ms the active check started. */
  startedAt?: number | undefined;
  /** Why it was skipped (goes to the flight log). */
  skipReason?: string | undefined;
}

export interface Checklist {
  id: string;
  vehicleId: string;
  /** "Pre-flight checklist" / "Pre-drive checklist" / "Pre-dive checklist". */
  name: string;
  /** "Multirotor · survey" */
  profileLabel: string;
  items: ChecklistItem[];
  /** The check the operator is on. */
  activeId: string | null;
}

/** Non-alert session event for the alert centre log (GLB-06). */
export interface SessionEvent {
  id: string;
  vehicleId: string;
  time: number;
  title: string;
  detail: string;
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

/* ------------------------------------------------- Camera & gimbal (PAY-08/12) */

/** Mirrors `video::camera::CameraState` in Rust; one shared copy for every window. */
export interface CameraState {
  vehicleId: string;
  feedId: string;
  /** "EO" */
  name: string;
  model: string;
  protocol: string;
  mode: 'photo' | 'video' | 'survey';
  zoom: { value: number; cmd: number; max: number; opticalMax: number; hfovDeg: number };
  exposure: string;
  whiteBalance: string;
  resolution: string;
  focus: string;
  /** Values the camera accepts for each setting (CameraSetting). */
  options: Record<CameraSetting, string[]>;
  storage: { label: string; freeGb: number; totalGb: number };
  recording: {
    clip: number;
    /** Epoch ms; elapsed is measured against telemetry time. */
    startedAt: number;
    codec: string;
    format: string;
    sizeGb: number;
    bitrateMbps: number;
  } | null;
  gimbal: {
    tilt: number;
    pan: number;
    roll: number;
    cmdTilt: number;
    cmdPan: number;
    cmdRoll: number;
    mode: string;
    panBearing: number;
  };
  link: { transport: string; drops: number; fps: number; latencyMs: number };
  roiRangeM: number | null;
  stills: number;
  clips: number;
  /** Capture log, newest last. */
  log: { id: string; time: number; title: string; detail: string }[];
  nextAutoStill: string | null;
}

export type CameraSetting = 'exposure' | 'whiteBalance' | 'resolution' | 'focus';

export type CameraCommand =
  | { kind: 'record-start' }
  | { kind: 'record-stop' }
  | { kind: 'capture-still' }
  | { kind: 'zoom'; value: number }
  | { kind: 'gimbal'; tilt: number; pan: number; roll: number }
  | { kind: 'mode'; mode: CameraState['mode'] }
  | { kind: 'setting'; key: CameraSetting; value: string }
  /** One-shot autofocus on the centre of the frame. */
  | { kind: 'autofocus' };

/* ---------------------------------------------------------------- Planning */

/**
 * The GCS-side working copy of a vehicle's mission (MIS-01). Stored in the
 * local database; `uploaded` is the vehicle's copy, so the difference between
 * the two is what "changes not uploaded" counts.
 */
export interface MissionDraft {
  vehicleId: string;
  missionId: string;
  name: string;
  items: MissionItem[];
  uploaded: MissionItem[];
  home: [number, number];
  /** Home elevation, m AMSL (relative altitudes are above this). */
  homeAmsl: number;
  geofence: [number, number][] | null;
  rally: [number, number][];
  /** Epoch ms of the last local save. */
  savedAt: number;
}

/** Item-by-item mission transfer (MIS-04), streamed as `mission-transfer`. */
export interface MissionTransfer {
  vehicleId: string;
  direction: 'upload' | 'download';
  state: 'running' | 'done' | 'cancelled' | 'failed';
  /** Items acknowledged by the vehicle so far. */
  done: number;
  total: number;
  message?: string | undefined;
}

export type LibraryStatus =
  | { kind: 'on-vehicle'; vehicle: string }
  | { kind: 'modified'; vehicle: string }
  | { kind: 'saved' }
  | { kind: 'template' };

/** Mission library row (MIS-08). */
export interface LibraryEntry {
  id: string;
  name: string;
  kind: 'mission' | 'template';
  category: VehicleCategory;
  /** "Survey grid", "Corridor", "Template · orbit". */
  pattern: string;
  items: number;
  distM: number | null;
  durationS: number | null;
  status: LibraryStatus;
  modifiedAt: number;
  usedThisWeek: boolean;
  /** Detail panel. */
  altitude: string;
  energyPct: number | null;
  geofence: string;
  /** Route preview in a 0–1 box (x right, y down). */
  preview: [number, number][];
  /** Summarised sequence: number, title, detail. */
  sequence: { number: string; title: string; detail: string }[];
}

/* ------------------------------------------------------------ Vehicle registry */

/** A vehicle UGCS knows about (VEH-01), live or profile only. */
export interface VehicleRecord {
  vehicleId: string;
  name: string;
  category: VehicleCategory;
  /** "ArduCopter 4.5.7" */
  firmware: string;
  /** MAVLink system id; null for profile-only vehicles. */
  sysId: number | null;
  /** Link the vehicle was last heard on. */
  linkId: string | null;
  /** Shown after the firmware instead of the SYS id, e.g. "tether". */
  note?: string | undefined;
  /** False for profiles kept while the vehicle is offline. */
  connected: boolean;
  /** Epoch ms of the last heartbeat (offline vehicles). */
  lastSeen: number | null;
  /** Mission stored with the profile (offline vehicles). */
  missionName?: string | undefined;
}

/** `sim` is the built-in simulator, listed while it runs (not editable). */
export type LinkKind = 'udp' | 'tcp' | 'serial' | 'sim';
export type LinkStatusKind = 'connected' | 'standby' | 'no-data';

/** A connection UGCS listens on (VEH-02). */
export interface LinkInfo {
  id: string;
  name: string;
  /** Compact label for tables: "UDP 14550", "TCP 5760". */
  short: string;
  /** "Telemetry radio bridge · MAVLink 2" */
  detail: string;
  kind: LinkKind;
  address: string;
  status: LinkStatusKind;
  latencyMs: number | null;
  msgPerS: number | null;
  vehicles: number;
  /** Seconds since the last message while status is no-data. */
  idleS: number | null;
  autoConnect: boolean;
}

export type DiscoveryStatus = 'active' | 'known' | 'new';

/** A MAVLink system heard on a link (VEH-04). */
export interface DiscoveredSystem {
  id: string;
  name: string;
  category: VehicleCategory | 'generic';
  /** "Multirotor · ArduCopter 4.5.7" */
  description: string;
  sysId: number;
  /** MAV_TYPE from the heartbeat; suggests the category when identifying. */
  mavType: number;
  /** "UDP 14550" */
  link: string;
  status: DiscoveryStatus;
  vehicleId: string | null;
  components: { name: string; compId: number }[];
}

export type DeviceType = 'camera' | 'gimbal' | 'payload' | 'sensor';
export type DeviceState = 'available' | 'degraded' | 'stale' | 'lost';

/** Device health readout in the inspector (VEH-07). */
export interface DeviceMetric {
  id: string;
  icon: string;
  label: string;
  meta: string;
  value: string;
  unit: string;
  level: 'nominal' | 'caution' | 'warning';
  /** 0–1 bar, omitted when the metric has no range. */
  bar?: number | undefined;
}

/** A camera, gimbal, payload or sensor (VEH-07). */
export interface DeviceInfo {
  id: string;
  name: string;
  model: string;
  icon: string;
  type: DeviceType;
  source: string;
  capabilities: string[];
  state: DeviceState;
  /** Supplied by a plugin rather than a protocol. */
  plugin: boolean;
  /** Vehicle the device is mounted on; null for direct devices. */
  vehicleId: string | null;
  metrics: DeviceMetric[];
  details: [string, string][];
  /** Why the device is degraded, shown under the details. */
  advice?: string | undefined;
}

export type LinkProtocol = 'mavlink2' | 'mavlink1' | 'mavlink2-only';

/** Link editor form (VEH-03). */
export interface LinkConfig {
  /** Null for a new link. */
  id: string | null;
  kind: LinkKind;
  name: string;
  /** UDP listen address, TCP host or serial device. */
  address: string;
  /** UDP/TCP port; null for serial. */
  port: number | null;
  /** Serial baud rate; null for UDP/TCP. */
  baud: number | null;
  protocol: LinkProtocol;
  autoConnect: boolean;
  /** Re-broadcast traffic to other ground stations on UDP 14560. */
  forward: boolean;
}

export interface LinkTestResult {
  ok: boolean;
  /** "Heartbeat from SYS 1 in 0.4 s" / "No heartbeat in 5 s". */
  text: string;
}

/* --------------------------------------------------------------- Configure */

/** One autopilot parameter as read from the vehicle (CFG-02). */
export interface Param {
  name: string;
  /** Value on the vehicle. */
  value: number;
  default: number;
  unit?: string | undefined;
  description: string;
  /** Prefix group, e.g. "BATT_". */
  group: string;
  /** Enumerated values; absent for plain numbers. */
  options?: { value: number; label: string }[] | undefined;
  /** Bitmask parameters list their bits here. */
  bits?: { bit: number; label: string }[] | undefined;
  min?: number | undefined;
  max?: number | undefined;
  /** Decimal places shown. */
  precision?: number | undefined;
  rebootRequired?: boolean | undefined;
}

export type SetupStepState = 'done' | 'todo' | 'attention' | 'optional';
export type ConfigSection =
  | 'overview'
  | 'parameters'
  | 'calibration'
  | 'power'
  | 'safety'
  | 'modes'
  | 'inputs'
  | 'peripherals'
  | 'propulsion'
  | 'firmware';

export interface SensorHealth {
  id: string;
  /** "Compass ×2" */
  name: string;
  /** "interference 41 %" */
  detail: string;
  state: 'available' | 'degraded' | 'stale' | 'lost' | 'missing';
}

/** Hardware facts that are not parameters (CFG-01). */
export interface VehicleSetup {
  vehicleId: string;
  /** "Pixhawk 6X" */
  autopilot: string;
  firmware: { name: string; version: string; channel: string };
  /** Frame span, mm. */
  frameSizeMm: number;
  sensors: SensorHealth[];
  /** Power monitors: "INA · 22.9 V · 14.2 A". */
  monitors: string[];
  /** Radio summary: "8 channels · CH3 throttle". */
  radio: string;
  /** Detected peripherals: "Camera, gimbal, rangefinder". */
  peripherals: string;
  /** Epoch ms of the last accelerometer calibration. */
  accelCalibratedAt: number;
  /** Compass interference with motors running, %. */
  compassInterferencePct: number;
  compassCalibrated: boolean;
  /** Total parameters on the vehicle (the editor lists what the GCS knows). */
  paramCount: number;
}

/** Compass calibration progress (CFG-05), streamed as `calibration`. */
export interface CalibrationProgress {
  vehicleId: string;
  /** Per compass, 0–1. */
  progress: number[];
  /** Fitness once sampling completes: "good" / "poor". */
  fit: 'good' | 'poor' | null;
  state: 'sampling' | 'complete' | 'cancelled' | 'failed';
  message?: string | undefined;
}

/* ------------------------------------------------------------- Diagnostics */

export interface Subsystem {
  id: string;
  name: string;
  state: 'available' | 'degraded' | 'stale' | 'lost' | 'missing';
  /** "312 msg/s", "30 fps", "cache", or null. */
  rate: string | null;
  /** Seconds since the last update; null when not applicable. */
  lastS: number | null;
  detail: string;
}

/** Health snapshot of a vehicle, its links and UGCS (DIA-01). */
export interface DiagnosticsSnapshot {
  vehicleId: string;
  time: number;
  loop: { hz: number; targetHz: number };
  cpuPct: number;
  ekf: { ok: boolean; innovation: number };
  vibration: { x: number; y: number; z: number; limit: number };
  link: { qualityPct: number; lossPct: number; rssiDbm: number; latencyMs: number };
  log: { sizeMb: number; writing: boolean };
  /** Last 10 min, one sample per 5 s, oldest first. */
  series: {
    rssi: number[];
    latency: number[];
    vibX: number[];
    vibY: number[];
    vibZ: number[];
  };
  /** Largest latency spike in the window. */
  spike: { time: number; ms: number } | null;
  subsystems: Subsystem[];
}

export type LogLevel =
  | 'critical'
  | 'warning'
  | 'caution'
  | 'advisory'
  | 'info'
  | 'command'
  | 'ack'
  | 'stale'
  | 'done'
  | 'link';

export interface CommandTrailStep {
  /** ".000", "+2.4 s" relative to sending. */
  offset: string;
  title: string;
  detail: string;
  /** The step still in progress. */
  current?: boolean | undefined;
}

/** One entry of the session event log (DIA-06). */
export interface LogEvent {
  id: string;
  vehicleId: string;
  time: number;
  level: LogLevel;
  /** "Wind estimator", "You · Operate", "Survey-01". */
  source: string;
  text: string;
  /** Commands: who sent it, the MAVLink command, its target and result. */
  operator?: string | undefined;
  command?: string | undefined;
  target?: string | undefined;
  result?: string | undefined;
  trail?: CommandTrailStep[] | undefined;
}

/* ----------------------------------------------------------------- Plugins */

export interface PluginPermission {
  id: string;
  /** "Servo output 9–10", "Send vehicle commands". */
  label: string;
  /** Shown in the install dialog: "Start and stop the sampler pump (DO_SET_SERVO 11)." */
  description: string;
  /** High-risk permissions (vehicle commands) are badged caution. */
  risk: 'high' | 'low';
  /** Badge word in plugin detail: "Command", "UI", "Read", "Files", "Network". */
  kind: string;
}

export type PluginState = 'available' | 'update' | 'degraded' | 'unsigned';

/** An installed plugin (PLG-01/03). */
export interface PluginInfo {
  id: string;
  name: string;
  icon: string;
  publisher: string;
  /** Legal name shown in detail: "Acme Payloads Ltd". */
  publisherName: string;
  signed: boolean;
  /** "Valid · key 7F3A…" */
  signature: string;
  /** "Payload driver · panel" */
  adds: string;
  /** Detail: "Payload panel, 2 commands". */
  addsDetail: string;
  version: string;
  /** Short permission summary for the table: "servo out · payload panel". */
  permissionSummary: string;
  granted: PluginPermission[];
  state: PluginState;
  enabled: boolean;
  vehicles: string[];
  /** Fault text when degraded. */
  fault?: string | undefined;
  /** Sandbox usage. */
  uptimeS: number;
  cpuPct: number;
  cpuLimitPct: number;
  memoryMb: number;
  memoryLimitMb: number;
  update?:
    | {
        version: string;
        /** Everything the new version asks for; `isNew` marks additions. */
        permissions: (PluginPermission & { isNew: boolean })[];
        verified: string;
        compatibility: string;
      }
    | undefined;
}

/* ------------------------------------------------------------------ System */

/** This computer as UGCS sees it (Settings: video codecs, storage, version). */
export interface SystemInfo {
  version: string;
  build: string;
  platform: string;
  runtime: string;
  codecs: { id: string; name: string; detail: string; available: boolean }[];
  storage: {
    recordingsGb: number;
    logsGb: number;
    snapshotsGb: number;
    mapsGb: number;
    freeGb: number;
  };
  locations: { id: string; label: string; path: string; writable: boolean }[];
  /** Connected game controller, or null. */
  controller: string | null;
}

/** Outcome of one PARAM_SET (CFG-02 write, DLG-06). */
export interface ParamWriteResult {
  name: string;
  value: number;
  ok: boolean;
  /** "value locked while armed" */
  reason?: string | undefined;
  /** "MAV_PARAM_ERROR_READ_ONLY (3)" */
  code?: string | undefined;
}
