//! Wire types shared with the frontend (`src/services/types.ts`), camelCase JSON.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum VehicleCategory {
    Multirotor,
    Helicopter,
    FixedWing,
    Vtol,
    UgvWheeled,
    UgvTracked,
    SurfaceVessel,
    Rov,
    Submarine,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum VehicleProfile {
    Rotorcraft,
    FixedWing,
    Vtol,
    Ugv,
    Surface,
    Rov,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleInfo {
    pub id: String,
    pub name: String,
    pub category: VehicleCategory,
    pub profile: VehicleProfile,
    pub description: String,
    pub firmware: String,
    /// Capability ids, e.g. "attitude", "cmd.takeoff" (see `capability`).
    pub capabilities: Vec<&'static str>,
    /// Modes the autopilot offers (OPS-09 mode selector).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub modes: Option<Vec<VehicleMode>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct VehicleMode {
    /// Sent back with set-mode; equals `Telemetry.mode` while engaged.
    pub id: String,
    pub label: String,
    pub group: String,
    pub available: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum LinkStateKind {
    Connected,
    Degraded,
    Lost,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub state: LinkStateKind,
    pub transport: String,
    pub latency_ms: u32,
    pub rssi_dbm: f64,
    pub loss_pct: f64,
    pub quality_pct: u32,
    pub lost_for_s: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Battery {
    pub pct: f64,
    pub voltage: f64,
    pub remaining_s: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gnss {
    pub fix: String,
    pub sats: u32,
    pub hdop: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wind {
    pub speed: f64,
    pub gust: f64,
    pub dir: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub speed: Option<f64>,
    pub alt: Option<f64>,
    pub heading: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Home {
    pub dist_m: f64,
    pub bearing: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum VtolRegime {
    Hover,
    Transition,
    Forward,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Telemetry {
    pub vehicle_id: String,
    pub time: f64,
    pub link: Link,
    pub armed: bool,
    pub mode: String,
    pub mode_short: String,
    pub lat: f64,
    pub lon: f64,
    pub alt_amsl: f64,
    pub alt_rel: Option<f64>,
    pub depth: Option<f64>,
    pub heading: f64,
    pub roll: Option<f64>,
    pub pitch: Option<f64>,
    pub ground_speed: f64,
    pub air_speed: Option<f64>,
    pub climb_rate: Option<f64>,
    pub course_over_ground: Option<f64>,
    pub throttle_pct: f64,
    pub battery: Option<Battery>,
    pub gnss: Option<Gnss>,
    pub wind: Option<Wind>,
    pub target: Target,
    pub home: Home,
    pub dist_flown_m: f64,
    pub flight_time_s: f64,
    pub vtol_regime: Option<VtolRegime>,
    /// Profile-specific readings (`TelemetryExtra` in TS); absent when none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extra: Option<serde_json::Value>,
}

/// ROV dive log: past events, the current activity and the local-frame trail.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiveLog {
    pub id: String,
    pub name: String,
    pub max_depth_m: f64,
    pub events: Vec<DiveEvent>,
    pub current: DiveEvent,
    pub trail: Vec<(f64, f64)>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DiveEvent {
    pub t: f64,
    pub title: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum MissionItemKind {
    Takeoff,
    Waypoint,
    Land,
    Rtl,
    Loiter,
    Roi,
    ChangeSpeed,
    CameraTrigger,
    Surface,
    Dive,
    VtolTakeoff,
    VtolLand,
    TransitionFw,
    TransitionMc,
    LandingApproach,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionItem {
    pub seq: u32,
    pub kind: MissionItemKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lat: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lon: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub alt: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hold_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub radius_m: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub passed_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub param: Option<String>,
}

impl MissionItem {
    #[must_use]
    pub fn new(seq: u32, kind: MissionItemKind) -> Self {
        Self {
            seq,
            kind,
            lat: None,
            lon: None,
            alt: None,
            speed: None,
            hold_s: None,
            radius_m: None,
            passed_s: None,
            param: None,
        }
    }
    #[must_use]
    pub fn at(mut self, (lon, lat): (f64, f64)) -> Self {
        self.lat = Some(lat);
        self.lon = Some(lon);
        self
    }
    #[must_use]
    pub fn alt(mut self, alt: f64) -> Self {
        self.alt = Some(alt);
        self
    }
    #[must_use]
    pub fn speed(mut self, s: f64) -> Self {
        self.speed = Some(s);
        self
    }
    #[must_use]
    pub fn param(mut self, p: &str) -> Self {
        self.param = Some(p.to_owned());
        self
    }
    pub fn position(&self) -> Option<(f64, f64)> {
        Some((self.lon?, self.lat?))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum MissionSync {
    InSync,
    Modified,
    Uploading,
    NoLink,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mission {
    pub id: String,
    pub name: String,
    pub items: Vec<MissionItem>,
    pub geofence: Option<Vec<(f64, f64)>>,
    pub home: (f64, f64),
    pub current_seq: u32,
    pub sync: MissionSync,
    pub total_dist_m: f64,
    pub remaining_s: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum AlertLevel {
    Advisory,
    Caution,
    Warning,
    Critical,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    pub id: String,
    pub vehicle_id: String,
    pub level: AlertLevel,
    pub message: String,
    pub source: String,
    pub time: f64,
    pub acknowledged: bool,
    /// Short alert-centre title ("Wind exceeds planned limit").
    #[serde(skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
    /// Alert-centre readout line ("9.8 > 8.0 m/s").
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

/// Pre-operation checklist item state (OPS-14).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CheckState {
    Passed,
    Failed,
    Pending,
    Skipped,
}

/// Auto checks evaluate telemetry; manual ones need the operator.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CheckMode {
    Auto,
    Manual,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckSteps {
    pub current: u32,
    pub total: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChecklistItem {
    pub id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub short: Option<String>,
    pub mode: CheckMode,
    pub state: CheckState,
    pub required: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub waiting_for: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub steps: Option<CheckSteps>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub started_at: Option<f64>,
}

/// Pre-operation checklist (OPS-14), shown in place of the mission spine until armed.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Checklist {
    pub id: String,
    pub vehicle_id: String,
    pub name: String,
    pub profile_label: String,
    pub items: Vec<ChecklistItem>,
    pub active_id: Option<String>,
}

/// Non-alert session event for the alert centre log (GLB-06).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionEvent {
    pub id: String,
    pub vehicle_id: String,
    pub time: f64,
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CommandKind {
    Arm,
    Disarm,
    Takeoff,
    Land,
    Rtl,
    Hold,
    Goto,
    Pause,
    Resume,
    SetMode,
    Surface,
    Stop,
    Start,
    Dive,
    Transition,
    SetRoi,
    SetHome,
    EmergencyStop,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum CommandState {
    Sending,
    Accepted,
    Rejected,
    TimedOut,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandResult {
    pub command: CommandKind,
    pub state: CommandState,
    pub text: String,
}
