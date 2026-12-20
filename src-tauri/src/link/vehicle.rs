//! A real vehicle heard over MAVLink. The link thread folds every message
//! from its system into [`MavState`]; the adapter turns that into UGCS
//! telemetry and runs commands, mission and parameter transfers as jobs
//! that wait for the vehicle's answers without holding the fleet lock.

// Superseded MAVLink messages and frames (REQUEST_DATA_STREAM, MISSION_REQUEST,
// *_INT frames) are still what autopilots in the field send and honour.
#![allow(deprecated)]

use std::collections::BTreeMap;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use mavlink::dialects::ardupilotmega::{
    COMMAND_INT_DATA, COMMAND_LONG_DATA, GpsFixType, MISSION_ACK_DATA, MISSION_COUNT_DATA,
    MISSION_ITEM_INT_DATA, MISSION_REQUEST_INT_DATA, MISSION_REQUEST_LIST_DATA, MavAutopilot,
    MavCmd, MavFrame, MavMessage, MavMissionResult, MavModeFlag, MavParamType, MavResult,
    MavSeverity, MavType, MavVtolState, PARAM_REQUEST_LIST_DATA, PARAM_REQUEST_READ_DATA,
    PARAM_SET_DATA,
};

use super::OpenLink;
use super::mission;
use super::modes::{self, Firmware};
use crate::vehicle::types::{
    Alert, AlertLevel, Battery, CommandKind, CommandResult, CommandState, Gnss, Home, Link,
    LinkStateKind, Mission, MissionItem, SessionEvent, Target, Telemetry, VehicleCategory,
    VehicleInfo, VehicleProfile, VtolRegime, Wind,
};
use crate::vehicle::{Job, VehicleAdapter, geo};

/// No heartbeat for this long: link lost.
const LOST_AFTER: Duration = Duration::from_secs(3);
/// Messages arriving but slower than this: degraded.
const DEGRADED_AFTER: Duration = Duration::from_millis(1500);
const ACK_WAIT: Duration = Duration::from_millis(1500);
const RETRIES: u8 = 3;
const MAX_ALERTS: usize = 20;
const MAX_EVENTS: usize = 100;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn epoch_ms() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |d| d.as_secs_f64() * 1000.0)
}

/// What a heartbeat says the system is; `None` for non-vehicles (GCS, camera…).
pub fn classify(t: MavType) -> Option<(VehicleCategory, VehicleProfile, &'static str)> {
    use MavType as T;
    Some(match t {
        T::MAV_TYPE_QUADROTOR
        | T::MAV_TYPE_HEXAROTOR
        | T::MAV_TYPE_OCTOROTOR
        | T::MAV_TYPE_TRICOPTER
        | T::MAV_TYPE_COAXIAL
        | T::MAV_TYPE_DECAROTOR
        | T::MAV_TYPE_DODECAROTOR => (
            VehicleCategory::Multirotor,
            VehicleProfile::Rotorcraft,
            "Copter",
        ),
        T::MAV_TYPE_HELICOPTER => (
            VehicleCategory::Helicopter,
            VehicleProfile::Rotorcraft,
            "Heli",
        ),
        T::MAV_TYPE_FIXED_WING => (
            VehicleCategory::FixedWing,
            VehicleProfile::FixedWing,
            "Plane",
        ),
        T::MAV_TYPE_VTOL_TAILSITTER_DUOROTOR
        | T::MAV_TYPE_VTOL_TAILSITTER_QUADROTOR
        | T::MAV_TYPE_VTOL_TILTROTOR
        | T::MAV_TYPE_VTOL_FIXEDROTOR
        | T::MAV_TYPE_VTOL_TAILSITTER
        | T::MAV_TYPE_VTOL_TILTWING => (VehicleCategory::Vtol, VehicleProfile::Vtol, "VTOL"),
        T::MAV_TYPE_GROUND_ROVER => (VehicleCategory::UgvWheeled, VehicleProfile::Ugv, "Rover"),
        T::MAV_TYPE_SURFACE_BOAT => (
            VehicleCategory::SurfaceVessel,
            VehicleProfile::Surface,
            "Boat",
        ),
        T::MAV_TYPE_SUBMARINE => (VehicleCategory::Rov, VehicleProfile::Rov, "Sub"),
        _ => return None,
    })
}

fn firmware_of(autopilot: MavAutopilot, profile: VehicleProfile) -> Firmware {
    match autopilot {
        MavAutopilot::MAV_AUTOPILOT_ARDUPILOTMEGA => match profile {
            VehicleProfile::Rotorcraft => Firmware::ArduCopter,
            VehicleProfile::FixedWing | VehicleProfile::Vtol => Firmware::ArduPlane,
            VehicleProfile::Ugv | VehicleProfile::Surface => Firmware::ArduRover,
            VehicleProfile::Rov => Firmware::ArduSub,
        },
        MavAutopilot::MAV_AUTOPILOT_PX4 => Firmware::Px4,
        _ => Firmware::Other,
    }
}

fn firmware_name(fw: Firmware) -> &'static str {
    match fw {
        Firmware::ArduCopter => "ArduCopter",
        Firmware::ArduPlane => "ArduPlane",
        Firmware::ArduRover => "ArduRover",
        Firmware::ArduSub => "ArduSub",
        Firmware::Px4 => "PX4",
        Firmware::Other => "MAVLink",
    }
}

fn capabilities(profile: VehicleProfile) -> Vec<&'static str> {
    let mut c = vec![
        "attitude",
        "heading",
        "groundspeed",
        "battery",
        "link",
        "cmd.arm",
    ];
    match profile {
        VehicleProfile::Rotorcraft | VehicleProfile::FixedWing | VehicleProfile::Vtol => {
            c.extend([
                "altitude",
                "gnss",
                "mission",
                "cmd.takeoff",
                "cmd.land",
                "cmd.rtl",
                "cmd.hold",
                "cmd.goto",
            ]);
            if profile != VehicleProfile::Rotorcraft {
                c.push("airspeed");
            }
            if profile == VehicleProfile::Vtol {
                c.extend(["vtol-transition", "cmd.transition"]);
            }
        }
        VehicleProfile::Ugv | VehicleProfile::Surface => c.extend([
            "gnss",
            "mission",
            "cmd.start",
            "cmd.stop",
            "cmd.rtl",
            "cmd.hold",
            "cmd.goto",
        ]),
        VehicleProfile::Rov => c.extend(["depth", "cmd.surface", "cmd.hold"]),
    }
    c
}

/// Everything known about one system, updated by the link thread.
#[derive(Debug)]
pub struct MavState {
    pub mav_type: MavType,
    pub autopilot: MavAutopilot,
    pub custom_mode: u32,
    pub base_mode: MavModeFlag,
    pub last_heartbeat: Instant,
    pub last_message: Instant,
    pub link_name: String,
    pub version: Option<String>,
    pos: Option<(f64, f64)>,
    alt_amsl: f64,
    alt_rel: f64,
    heading: f64,
    roll: f64,
    pitch: f64,
    ground_speed: f64,
    air_speed: f64,
    climb: f64,
    throttle: f64,
    voltage: Option<f64>,
    battery_pct: Option<f64>,
    fix: GpsFixType,
    sats: u32,
    hdop: f64,
    drop_pct: f64,
    rssi_dbm: f64,
    wind: Option<Wind>,
    vtol: Option<VtolRegime>,
    pub home: Option<(f64, f64, f64)>,
    pub mission_current: u32,
    pub mission: Option<Mission>,
    pub params: BTreeMap<String, (f64, MavParamType)>,
    pub param_count: u32,
    alerts: Vec<Alert>,
    events: Vec<SessionEvent>,
    armed_since: Option<Instant>,
    flight_time: f64,
    dist_flown: f64,
    status_n: u64,
    last_position: Option<Instant>,
    streams_at: Option<Instant>,
}

impl MavState {
    pub fn new(mav_type: MavType, autopilot: MavAutopilot, link_name: &str) -> Self {
        let now = Instant::now();
        Self {
            mav_type,
            autopilot,
            custom_mode: 0,
            base_mode: MavModeFlag::empty(),
            last_heartbeat: now,
            last_message: now,
            link_name: link_name.to_owned(),
            version: None,
            pos: None,
            alt_amsl: 0.0,
            alt_rel: 0.0,
            heading: 0.0,
            roll: 0.0,
            pitch: 0.0,
            ground_speed: 0.0,
            air_speed: 0.0,
            climb: 0.0,
            throttle: 0.0,
            voltage: None,
            battery_pct: None,
            fix: GpsFixType::GPS_FIX_TYPE_NO_GPS,
            sats: 0,
            hdop: 0.0,
            drop_pct: 0.0,
            rssi_dbm: 0.0,
            wind: None,
            vtol: None,
            home: None,
            mission_current: 0,
            mission: None,
            params: BTreeMap::new(),
            param_count: 0,
            alerts: Vec::new(),
            events: Vec::new(),
            armed_since: None,
            flight_time: 0.0,
            dist_flown: 0.0,
            status_n: 0,
            last_position: None,
            streams_at: None,
        }
    }

    /// ArduPilot needs asking for streams until positions arrive.
    pub fn wants_streams(&self, again: Duration) -> bool {
        self.last_position.is_none_or(|t| t.elapsed() > again)
            && self.streams_at.is_none_or(|t| t.elapsed() > again)
    }

    pub fn mark_streams_requested(&mut self) {
        self.streams_at = Some(Instant::now());
    }

    pub fn armed(&self) -> bool {
        self.base_mode
            .contains(MavModeFlag::MAV_MODE_FLAG_SAFETY_ARMED)
    }

    fn profile(&self) -> VehicleProfile {
        classify(self.mav_type).map_or(VehicleProfile::Rotorcraft, |c| c.1)
    }

    pub fn firmware(&self) -> Firmware {
        firmware_of(self.autopilot, self.profile())
    }

    fn event(&mut self, vehicle_id: &str, title: String, detail: String) {
        self.status_n += 1;
        self.events.insert(
            0,
            SessionEvent {
                id: format!("{vehicle_id}-ev-{}", self.status_n),
                vehicle_id: vehicle_id.to_owned(),
                time: epoch_ms(),
                title,
                detail,
            },
        );
        self.events.truncate(MAX_EVENTS);
    }

    /// Folds one message from this system into the state.
    #[allow(clippy::too_many_lines)]
    pub fn apply(&mut self, vehicle_id: &str, msg: &MavMessage) {
        let now = Instant::now();
        self.last_message = now;
        match msg {
            MavMessage::HEARTBEAT(h) => {
                self.last_heartbeat = now;
                let was_armed = self.armed();
                let old_mode = self.custom_mode;
                self.mav_type = h.mavtype;
                self.autopilot = h.autopilot;
                self.base_mode = h.base_mode;
                self.custom_mode = h.custom_mode;
                let fw = self.firmware();
                if self.armed() != was_armed {
                    self.armed_since = self.armed().then_some(now);
                    let t = if self.armed() { "Armed" } else { "Disarmed" };
                    self.event(vehicle_id, t.into(), String::new());
                }
                if old_mode != self.custom_mode {
                    let m = modes::label(fw, self.custom_mode);
                    self.event(vehicle_id, format!("Mode {m}"), String::new());
                }
            }
            MavMessage::GLOBAL_POSITION_INT(p) => {
                self.last_position = Some(now);
                if p.lat != 0 || p.lon != 0 {
                    self.pos = Some((f64::from(p.lon) / 1e7, f64::from(p.lat) / 1e7));
                }
                self.alt_amsl = f64::from(p.alt) / 1000.0;
                self.alt_rel = f64::from(p.relative_alt) / 1000.0;
                if p.hdg != u16::MAX {
                    self.heading = f64::from(p.hdg) / 100.0;
                }
            }
            MavMessage::ATTITUDE(a) => {
                self.roll = f64::from(a.roll).to_degrees();
                self.pitch = f64::from(a.pitch).to_degrees();
            }
            MavMessage::VFR_HUD(v) => {
                self.air_speed = f64::from(v.airspeed);
                self.ground_speed = f64::from(v.groundspeed);
                self.climb = f64::from(v.climb);
                self.throttle = f64::from(v.throttle);
                self.heading = f64::from(v.heading).rem_euclid(360.0);
            }
            MavMessage::SYS_STATUS(s) => {
                if s.voltage_battery != u16::MAX {
                    self.voltage = Some(f64::from(s.voltage_battery) / 1000.0);
                }
                if s.battery_remaining >= 0 {
                    self.battery_pct = Some(f64::from(s.battery_remaining));
                }
                self.drop_pct = f64::from(s.drop_rate_comm) / 100.0;
            }
            MavMessage::BATTERY_STATUS(b) if b.id == 0 && b.battery_remaining >= 0 => {
                self.battery_pct = Some(f64::from(b.battery_remaining));
            }
            MavMessage::GPS_RAW_INT(g) => {
                self.fix = g.fix_type;
                self.sats = u32::from(g.satellites_visible);
                if g.eph != u16::MAX {
                    self.hdop = f64::from(g.eph) / 100.0;
                }
            }
            MavMessage::RADIO_STATUS(r) => {
                // SiK radios report RSSI in a 0–255 scale: ≈ dBm = rssi / 1.9 − 127.
                self.rssi_dbm = f64::from(r.rssi) / 1.9 - 127.0;
            }
            MavMessage::WIND(w) => {
                self.wind = Some(Wind {
                    speed: f64::from(w.speed),
                    gust: f64::from(w.speed),
                    dir: f64::from(w.direction).rem_euclid(360.0),
                });
            }
            MavMessage::EXTENDED_SYS_STATE(e) => {
                self.vtol = match e.vtol_state {
                    MavVtolState::MAV_VTOL_STATE_MC => Some(VtolRegime::Hover),
                    MavVtolState::MAV_VTOL_STATE_FW => Some(VtolRegime::Forward),
                    MavVtolState::MAV_VTOL_STATE_TRANSITION_TO_FW
                    | MavVtolState::MAV_VTOL_STATE_TRANSITION_TO_MC => Some(VtolRegime::Transition),
                    MavVtolState::MAV_VTOL_STATE_UNDEFINED => None,
                };
            }
            MavMessage::HOME_POSITION(h) => {
                self.home = Some((
                    f64::from(h.longitude) / 1e7,
                    f64::from(h.latitude) / 1e7,
                    f64::from(h.altitude) / 1000.0,
                ));
            }
            MavMessage::MISSION_CURRENT(m) => {
                // ArduPilot numbers from home (0); PX4 from the first item (0).
                let seq = u32::from(m.seq);
                self.mission_current = if self.firmware() == Firmware::Px4 {
                    seq + 1
                } else {
                    seq
                };
                if let Some(mi) = &mut self.mission {
                    mi.current_seq = self.mission_current;
                }
            }
            MavMessage::STATUSTEXT(s) => self.status_text(vehicle_id, s.severity, &s.text[..]),
            MavMessage::PARAM_VALUE(p) => {
                let name = p
                    .param_id
                    .to_str()
                    .unwrap_or_default()
                    .trim_end_matches('\0');
                let value = decode_param(self.autopilot, p.param_value, p.param_type);
                self.params.insert(name.to_owned(), (value, p.param_type));
                self.param_count = u32::from(p.param_count);
            }
            MavMessage::AUTOPILOT_VERSION(v) => {
                let s = v.flight_sw_version;
                self.version = Some(format!(
                    "{}.{}.{}",
                    (s >> 24) & 0xff,
                    (s >> 16) & 0xff,
                    (s >> 8) & 0xff
                ));
            }
            _ => {}
        }
    }

    fn status_text(&mut self, vehicle_id: &str, sev: MavSeverity, text: &[u8]) {
        let end = text.iter().position(|b| *b == 0).unwrap_or(text.len());
        let msg = String::from_utf8_lossy(&text[..end]).trim().to_owned();
        if msg.is_empty() {
            return;
        }
        let level = match sev {
            MavSeverity::MAV_SEVERITY_EMERGENCY
            | MavSeverity::MAV_SEVERITY_ALERT
            | MavSeverity::MAV_SEVERITY_CRITICAL => Some(AlertLevel::Critical),
            MavSeverity::MAV_SEVERITY_ERROR => Some(AlertLevel::Warning),
            MavSeverity::MAV_SEVERITY_WARNING => Some(AlertLevel::Caution),
            MavSeverity::MAV_SEVERITY_NOTICE
            | MavSeverity::MAV_SEVERITY_INFO
            | MavSeverity::MAV_SEVERITY_DEBUG => None,
        };
        let Some(level) = level else {
            self.event(vehicle_id, msg, "Autopilot message".into());
            return;
        };
        // The same text again replaces the earlier alert instead of stacking.
        self.alerts.retain(|a| a.message != msg);
        self.status_n += 1;
        self.alerts.insert(
            0,
            Alert {
                id: format!("{vehicle_id}-st-{}", self.status_n),
                vehicle_id: vehicle_id.to_owned(),
                level,
                message: msg.clone(),
                source: "Autopilot".into(),
                time: epoch_ms(),
                acknowledged: false,
                summary: Some(msg),
                detail: None,
            },
        );
        self.alerts.truncate(MAX_ALERTS);
    }

    fn step(&mut self, dt: f64) {
        if self.armed() {
            self.flight_time += dt;
            self.dist_flown += self.ground_speed * dt;
        }
    }
}

/// PX4 sends integer parameters bit-for-bit in the float; ArduPilot casts.
#[allow(
    clippy::cast_possible_wrap,
    clippy::cast_sign_loss,
    clippy::cast_precision_loss
)]
fn decode_param(ap: MavAutopilot, v: f32, t: MavParamType) -> f64 {
    let int = !matches!(
        t,
        MavParamType::MAV_PARAM_TYPE_REAL32 | MavParamType::MAV_PARAM_TYPE_REAL64
    );
    if ap == MavAutopilot::MAV_AUTOPILOT_PX4 && int {
        f64::from(v.to_bits() as i32)
    } else {
        f64::from(v)
    }
}

#[allow(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap
)]
fn encode_param(ap: MavAutopilot, v: f64, t: MavParamType) -> f32 {
    let int = !matches!(
        t,
        MavParamType::MAV_PARAM_TYPE_REAL32 | MavParamType::MAV_PARAM_TYPE_REAL64
    );
    if ap == MavAutopilot::MAV_AUTOPILOT_PX4 && int {
        f32::from_bits(v.round() as i32 as u32)
    } else {
        v as f32
    }
}

/// State plus the link to answer on, shared by the link thread and the adapter.
pub struct Shared {
    pub vehicle_id: String,
    pub sysid: u8,
    pub compid: u8,
    pub state: Mutex<MavState>,
    pub link: Mutex<Option<Arc<OpenLink>>>,
    taps: Mutex<Vec<Sender<MavMessage>>>,
}

impl Shared {
    pub fn new(
        vehicle_id: String,
        sysid: u8,
        compid: u8,
        state: MavState,
        link: Arc<OpenLink>,
    ) -> Self {
        Self {
            vehicle_id,
            sysid,
            compid,
            state: Mutex::new(state),
            link: Mutex::new(Some(link)),
            taps: Mutex::new(Vec::new()),
        }
    }

    pub fn state(&self) -> MutexGuard<'_, MavState> {
        lock(&self.state)
    }

    pub fn send(&self, msg: &MavMessage) -> Result<(), String> {
        let link = lock(&self.link).clone().ok_or("No link to the vehicle")?;
        link.send(msg).map_err(|e| format!("Send failed: {e}"))
    }

    /// Every later message from this system, until the receiver is dropped.
    fn tap(&self) -> Receiver<MavMessage> {
        let (tx, rx) = mpsc::channel();
        lock(&self.taps).push(tx);
        rx
    }

    /// Called by the link thread for each message from this system.
    pub fn deliver(&self, msg: &MavMessage) {
        lock(&self.state).apply(&self.vehicle_id, msg);
        let mut taps = lock(&self.taps);
        if !taps.is_empty() {
            taps.retain(|t| t.send(msg.clone()).is_ok());
        }
    }

    fn target(&self) -> (u8, u8) {
        (self.sysid, self.compid)
    }

    /// Waits for a message `pick` accepts, up to `wait`.
    fn expect<T>(
        rx: &Receiver<MavMessage>,
        wait: Duration,
        mut pick: impl FnMut(&MavMessage) -> Option<T>,
    ) -> Option<T> {
        let deadline = Instant::now() + wait;
        while let Some(left) = deadline.checked_duration_since(Instant::now()) {
            match rx.recv_timeout(left) {
                Ok(m) => {
                    if let Some(v) = pick(&m) {
                        return Some(v);
                    }
                }
                Err(_) => return None,
            }
        }
        None
    }

    /// `COMMAND_LONG` with retries; the vehicle's `COMMAND_ACK` result.
    pub fn command_long(&self, command: MavCmd, p: [f32; 7]) -> Result<MavResult, String> {
        let rx = self.tap();
        for confirmation in 0..RETRIES {
            self.send(&MavMessage::COMMAND_LONG(COMMAND_LONG_DATA {
                param1: p[0],
                param2: p[1],
                param3: p[2],
                param4: p[3],
                param5: p[4],
                param6: p[5],
                param7: p[6],
                command,
                target_system: self.sysid,
                target_component: self.compid,
                confirmation,
            }))?;
            if let Some(r) = Self::ack(&rx, command) {
                return Ok(r);
            }
        }
        Err("No acknowledgement from the vehicle".into())
    }

    /// `COMMAND_INT` (positions) with retries.
    pub fn command_int(
        &self,
        command: MavCmd,
        p: [f32; 4],
        (lon, lat): (f64, f64),
        z: f32,
        frame: MavFrame,
    ) -> Result<MavResult, String> {
        let rx = self.tap();
        #[allow(clippy::cast_possible_truncation)]
        let e7 = |v: f64| (v * 1e7).round() as i32;
        for _ in 0..RETRIES {
            self.send(&MavMessage::COMMAND_INT(COMMAND_INT_DATA {
                param1: p[0],
                param2: p[1],
                param3: p[2],
                param4: p[3],
                x: e7(lat),
                y: e7(lon),
                z,
                command,
                target_system: self.sysid,
                target_component: self.compid,
                frame,
                current: 0,
                autocontinue: 0,
            }))?;
            if let Some(r) = Self::ack(&rx, command) {
                return Ok(r);
            }
        }
        Err("No acknowledgement from the vehicle".into())
    }

    fn ack(rx: &Receiver<MavMessage>, command: MavCmd) -> Option<MavResult> {
        let deadline = Instant::now() + ACK_WAIT;
        loop {
            let left = deadline.checked_duration_since(Instant::now())?;
            let r = Self::expect(rx, left, |m| match m {
                MavMessage::COMMAND_ACK(a) if a.command == command => Some(a.result),
                _ => None,
            })?;
            // Long-running commands report progress first; keep waiting.
            if r != MavResult::MAV_RESULT_IN_PROGRESS {
                return Some(r);
            }
        }
    }

    pub fn set_mode(&self, label: &str) -> Result<MavResult, String> {
        let fw = self.state().firmware();
        let n = modes::number(fw, label)
            .ok_or_else(|| format!("{label} is not a mode of this vehicle"))?;
        #[allow(clippy::cast_precision_loss)]
        let p = if fw == Firmware::Px4 {
            [
                1.0,
                ((n >> 16) & 0xff) as f32,
                ((n >> 24) & 0xff) as f32,
                0.0,
                0.0,
                0.0,
                0.0,
            ]
        } else {
            [1.0, n as f32, 0.0, 0.0, 0.0, 0.0, 0.0]
        };
        self.command_long(MavCmd::MAV_CMD_DO_SET_MODE, p)
    }

    /// Mission download (mission protocol). Items in vehicle numbering.
    pub fn download_mission(&self) -> Result<Vec<MISSION_ITEM_INT_DATA>, String> {
        let rx = self.tap();
        let (ts, tc) = self.target();
        let mut count = None;
        for _ in 0..RETRIES {
            self.send(&MavMessage::MISSION_REQUEST_LIST(
                MISSION_REQUEST_LIST_DATA {
                    target_system: ts,
                    target_component: tc,
                },
            ))?;
            count = Self::expect(&rx, ACK_WAIT, |m| match m {
                MavMessage::MISSION_COUNT(c) => Some(c.count),
                _ => None,
            });
            if count.is_some() {
                break;
            }
        }
        let count = count.ok_or("The vehicle did not answer the mission request")?;
        let mut items = Vec::with_capacity(usize::from(count));
        for seq in 0..count {
            let mut got = None;
            for _ in 0..RETRIES {
                self.send(&MavMessage::MISSION_REQUEST_INT(MISSION_REQUEST_INT_DATA {
                    seq,
                    target_system: ts,
                    target_component: tc,
                }))?;
                got = Self::expect(&rx, ACK_WAIT, |m| match m {
                    MavMessage::MISSION_ITEM_INT(i) if i.seq == seq => Some(i.clone()),
                    _ => None,
                });
                if got.is_some() {
                    break;
                }
            }
            items.push(got.ok_or_else(|| format!("Item {seq} did not arrive"))?);
        }
        self.send(&MavMessage::MISSION_ACK(MISSION_ACK_DATA {
            target_system: ts,
            target_component: tc,
            mavtype: MavMissionResult::MAV_MISSION_ACCEPTED,
        }))?;
        Ok(items)
    }

    /// Mission upload; `progress(done, total)` after each item the vehicle takes.
    pub fn upload_mission(
        &self,
        items: &[MISSION_ITEM_INT_DATA],
        progress: &dyn Fn(u32, u32),
    ) -> Result<(), String> {
        let rx = self.tap();
        let (ts, tc) = self.target();
        let total = u16::try_from(items.len()).map_err(|_| "Too many mission items")?;
        let send_count = || {
            self.send(&MavMessage::MISSION_COUNT(MISSION_COUNT_DATA {
                count: total,
                target_system: ts,
                target_component: tc,
            }))
        };
        send_count()?;
        let mut silent = 0;
        loop {
            let next = Self::expect(&rx, Duration::from_secs(2), |m| match m {
                MavMessage::MISSION_REQUEST_INT(r) => Some(Ok(r.seq)),
                MavMessage::MISSION_REQUEST(r) => Some(Ok(r.seq)),
                MavMessage::MISSION_ACK(a) => Some(Err(a.mavtype)),
                _ => None,
            });
            match next {
                Some(Ok(seq)) => {
                    silent = 0;
                    let item = items
                        .get(usize::from(seq))
                        .ok_or_else(|| format!("The vehicle asked for item {seq} of {total}"))?;
                    self.send(&MavMessage::MISSION_ITEM_INT(item.clone()))?;
                    progress(u32::from(seq) + 1, u32::from(total));
                }
                Some(Err(MavMissionResult::MAV_MISSION_ACCEPTED)) => return Ok(()),
                Some(Err(r)) => return Err(format!("The vehicle rejected the mission ({r:?})")),
                None => {
                    silent += 1;
                    if silent >= RETRIES {
                        return Err("The vehicle stopped answering during the upload".into());
                    }
                    send_count()?;
                }
            }
        }
    }

    /// Reads every parameter; missing ones are asked for by index.
    pub fn download_params(&self) -> Result<(), String> {
        let rx = self.tap();
        let (ts, tc) = self.target();
        self.send(&MavMessage::PARAM_REQUEST_LIST(PARAM_REQUEST_LIST_DATA {
            target_system: ts,
            target_component: tc,
        }))?;
        let mut seen = std::collections::HashSet::new();
        let mut count = None;
        for round in 0..=RETRIES {
            while let Some((index, n)) = Self::expect(&rx, Duration::from_secs(2), |m| match m {
                MavMessage::PARAM_VALUE(p) => Some((p.param_index, p.param_count)),
                _ => None,
            }) {
                seen.insert(index);
                count = Some(n);
                if seen.len() >= usize::from(n) {
                    return Ok(());
                }
            }
            let Some(n) = count else {
                return Err("The vehicle sent no parameters".into());
            };
            if round == RETRIES {
                break;
            }
            for i in (0..n).filter(|i: &u16| !seen.contains(i)) {
                self.send(&MavMessage::PARAM_REQUEST_READ(PARAM_REQUEST_READ_DATA {
                    param_index: i.cast_signed(),
                    target_system: ts,
                    target_component: tc,
                    param_id: "".into(),
                }))?;
            }
        }
        Err(format!(
            "{} of {} parameters arrived",
            seen.len(),
            count.unwrap_or(0)
        ))
    }

    /// Writes one parameter and waits for the vehicle to echo the new value.
    pub fn write_param(&self, name: &str, value: f64) -> Result<f64, String> {
        let (ap, ty) = {
            let s = self.state();
            let ty = s
                .params
                .get(name)
                .map_or(MavParamType::MAV_PARAM_TYPE_REAL32, |p| p.1);
            (s.autopilot, ty)
        };
        let rx = self.tap();
        for _ in 0..RETRIES {
            self.send(&MavMessage::PARAM_SET(PARAM_SET_DATA {
                param_value: encode_param(ap, value, ty),
                target_system: self.sysid,
                target_component: self.compid,
                param_id: name.into(),
                param_type: ty,
            }))?;
            let echo = Self::expect(&rx, ACK_WAIT, |m| match m {
                MavMessage::PARAM_VALUE(p)
                    if p.param_id
                        .to_str()
                        .unwrap_or_default()
                        .trim_end_matches('\0')
                        == name =>
                {
                    Some(decode_param(ap, p.param_value, p.param_type))
                }
                _ => None,
            });
            if let Some(v) = echo {
                return if (v - value).abs() <= 1e-4 * value.abs().max(1.0) {
                    Ok(v)
                } else {
                    Err(format!("the vehicle kept {v}"))
                };
            }
        }
        Err("no answer from the vehicle".into())
    }

    /// Downloads the mission and stores it in the state (UGCS numbering).
    pub fn refresh_mission(&self) -> Result<Mission, String> {
        let raw = self.download_mission()?;
        let (fw, home_state, current) = {
            let s = self.state();
            (s.firmware(), s.home, s.mission_current)
        };
        // ArduPilot: slot 0 is home.
        let (home_item, rest) = if fw == Firmware::Px4 || raw.is_empty() {
            (None, &raw[..])
        } else {
            (raw.first(), &raw[1..])
        };
        let home = home_state
            .map(|h| (h.0, h.1))
            .or_else(|| {
                home_item
                    .filter(|h| h.x != 0 || h.y != 0)
                    .map(|h| (f64::from(h.y) / 1e7, f64::from(h.x) / 1e7))
            })
            .or_else(|| self.state().pos)
            .unwrap_or((0.0, 0.0));
        let mut items = Vec::new();
        for m in rest {
            let seq = u32::try_from(items.len() + 1).unwrap_or(u32::MAX);
            if let Some(i) = mission::from_mav(m, seq) {
                items.push(i);
            }
        }
        let m = mission::mission(&self.vehicle_id, items, home, current);
        self.state().mission = Some(m.clone());
        Ok(m)
    }
}

/// Parses "lat,lon" sent with go-to / ROI / set-home.
fn lat_lon(arg: Option<&str>) -> Result<(f64, f64), String> {
    let s = arg.ok_or("No position given")?;
    let mut it = s.split(',').map(|p| p.trim().parse::<f64>());
    match (it.next(), it.next()) {
        (Some(Ok(lat)), Some(Ok(lon))) => Ok((lon, lat)),
        _ => Err(format!("Bad position \"{s}\"")),
    }
}

fn result(command: CommandKind, r: Result<MavResult, String>, ok_text: &str) -> CommandResult {
    match r {
        Ok(MavResult::MAV_RESULT_ACCEPTED) => CommandResult {
            command,
            state: CommandState::Accepted,
            text: ok_text.to_owned(),
        },
        Ok(other) => CommandResult {
            command,
            state: CommandState::Rejected,
            text: match other {
                MavResult::MAV_RESULT_TEMPORARILY_REJECTED => {
                    "Rejected for now: check the vehicle's messages".into()
                }
                MavResult::MAV_RESULT_DENIED => "Denied by the vehicle".into(),
                MavResult::MAV_RESULT_UNSUPPORTED => "Not supported by this vehicle".into(),
                _ => format!("Failed ({other:?})"),
            },
        },
        Err(e) if e.starts_with("No acknowledgement") => CommandResult {
            command,
            state: CommandState::TimedOut,
            text: e,
        },
        Err(e) => CommandResult {
            command,
            state: CommandState::Rejected,
            text: e,
        },
    }
}

fn accepted(r: &Result<MavResult, String>) -> bool {
    matches!(r, Ok(MavResult::MAV_RESULT_ACCEPTED))
}

/// Takeoff altitude when none is given, m above home.
const TAKEOFF_ALT: f32 = 10.0;

/// Runs one UGCS command against the vehicle (blocking until acknowledged).
#[allow(clippy::too_many_lines)]
fn run(s: &Shared, command: CommandKind, arg: Option<&str>) -> CommandResult {
    use CommandKind as K;
    let nan = f32::NAN;
    let (fw, armed, alt_rel, alt_amsl, vtol) = {
        let st = s.state();
        (st.firmware(), st.armed(), st.alt_rel, st.alt_amsl, st.vtol)
    };
    let ardupilot = !matches!(fw, Firmware::Px4 | Firmware::Other);
    let mode = |label: &str| s.set_mode(label);
    match command {
        K::Arm => result(
            command,
            s.command_long(
                MavCmd::MAV_CMD_COMPONENT_ARM_DISARM,
                [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            ),
            "Armed",
        ),
        K::Disarm => result(
            command,
            s.command_long(MavCmd::MAV_CMD_COMPONENT_ARM_DISARM, [0.0; 7]),
            "Disarmed",
        ),
        K::EmergencyStop => result(
            command,
            // 21196: force disarm, even in flight.
            s.command_long(
                MavCmd::MAV_CMD_COMPONENT_ARM_DISARM,
                [0.0, 21196.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            ),
            "Emergency stop sent",
        ),
        K::Takeoff => {
            if !armed {
                return result(command, Err("Arm the vehicle first".into()), "");
            }
            let alt = arg
                .and_then(|a| a.parse::<f32>().ok())
                .unwrap_or(TAKEOFF_ALT);
            let r = match fw {
                Firmware::ArduPlane => mode("Takeoff"),
                Firmware::Px4 => s.command_long(
                    MavCmd::MAV_CMD_NAV_TAKEOFF,
                    [nan, 0.0, 0.0, nan, nan, nan, nan],
                ),
                _ => {
                    let g = mode("Guided");
                    if accepted(&g) {
                        s.command_long(
                            MavCmd::MAV_CMD_NAV_TAKEOFF,
                            [0.0, 0.0, 0.0, nan, 0.0, 0.0, alt],
                        )
                    } else {
                        g
                    }
                }
            };
            result(command, r, "Take off accepted")
        }
        K::Land => {
            let r = match fw {
                Firmware::ArduCopter => mode("Land"),
                Firmware::ArduPlane if vtol.is_some() => mode("QLand"),
                // Fixed-wing: jump to the mission's landing sequence.
                Firmware::ArduPlane => s.command_long(MavCmd::MAV_CMD_DO_LAND_START, [0.0; 7]),
                _ => s.command_long(
                    MavCmd::MAV_CMD_NAV_LAND,
                    [0.0, 0.0, 0.0, nan, nan, nan, nan],
                ),
            };
            result(command, r, "Land accepted")
        }
        K::Rtl => {
            let r = if fw == Firmware::ArduSub {
                mode("Surface")
            } else {
                s.command_long(MavCmd::MAV_CMD_NAV_RETURN_TO_LAUNCH, [0.0; 7])
            };
            result(command, r, "Return accepted")
        }
        K::Hold | K::Stop => match modes::hold(fw) {
            Some(h) => result(command, mode(h), "Holding position"),
            None => result(command, Err("This autopilot has no hold mode".into()), ""),
        },
        K::Surface => result(command, mode("Surface"), "Surface accepted"),
        K::Dive => result(
            command,
            Err("Dive with the controller in Depth hold".into()),
            "",
        ),
        K::Start => {
            let r = if ardupilot {
                let a = mode("Auto");
                if accepted(&a) && armed {
                    s.command_long(MavCmd::MAV_CMD_MISSION_START, [0.0; 7])
                } else {
                    a
                }
            } else {
                s.command_long(MavCmd::MAV_CMD_MISSION_START, [0.0; 7])
            };
            result(command, r, "Start accepted")
        }
        K::Pause | K::Resume => {
            let pause = command == K::Pause;
            let r = if ardupilot {
                s.command_long(
                    MavCmd::MAV_CMD_DO_PAUSE_CONTINUE,
                    [if pause { 0.0 } else { 1.0 }, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
                )
            } else {
                mode(if pause { "Hold" } else { "Mission" })
            };
            result(
                command,
                r,
                if pause {
                    "Mission paused"
                } else {
                    "Mission resumed"
                },
            )
        }
        K::SetMode => {
            let Some(label) = arg else {
                return result(command, Err("No mode given".into()), "");
            };
            result(command, mode(label), &format!("Mode {label} accepted"))
        }
        K::Goto => {
            let p = match lat_lon(arg) {
                Ok(p) => p,
                Err(e) => return result(command, Err(e), ""),
            };
            if ardupilot {
                let g = mode("Guided");
                if !accepted(&g) {
                    return result(command, g, "");
                }
            }
            #[allow(clippy::cast_possible_truncation)]
            let r = s.command_int(
                MavCmd::MAV_CMD_DO_REPOSITION,
                [-1.0, 1.0, 0.0, nan],
                p,
                alt_rel as f32,
                MavFrame::MAV_FRAME_GLOBAL_RELATIVE_ALT_INT,
            );
            result(command, r, "Going to point")
        }
        K::SetRoi => match lat_lon(arg) {
            Ok(p) => result(
                command,
                s.command_int(
                    MavCmd::MAV_CMD_DO_SET_ROI_LOCATION,
                    [0.0; 4],
                    p,
                    0.0,
                    MavFrame::MAV_FRAME_GLOBAL_RELATIVE_ALT_INT,
                ),
                "Region of interest set",
            ),
            Err(e) => result(command, Err(e), ""),
        },
        K::SetHome => match lat_lon(arg) {
            Ok(p) => {
                #[allow(clippy::cast_possible_truncation)]
                let ground = (alt_amsl - alt_rel) as f32;
                result(
                    command,
                    s.command_int(
                        MavCmd::MAV_CMD_DO_SET_HOME,
                        [0.0; 4],
                        p,
                        ground,
                        MavFrame::MAV_FRAME_GLOBAL,
                    ),
                    "Home set",
                )
            }
            Err(e) => result(command, Err(e), ""),
        },
        K::Transition => {
            let to_fw = !matches!(vtol, Some(VtolRegime::Forward));
            result(
                command,
                s.command_long(
                    MavCmd::MAV_CMD_DO_VTOL_TRANSITION,
                    [if to_fw { 4.0 } else { 3.0 }, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
                ),
                if to_fw {
                    "Transition to forward flight"
                } else {
                    "Transition to hover"
                },
            )
        }
    }
}

/// The adapter registered in `VehicleService`.
pub struct MavlinkVehicle {
    pub shared: Arc<Shared>,
    info: VehicleInfo,
}

impl MavlinkVehicle {
    pub fn new(shared: Arc<Shared>) -> Self {
        let info = Self::describe(&shared);
        Self { shared, info }
    }

    fn describe(shared: &Shared) -> VehicleInfo {
        let s = shared.state();
        let (category, profile, noun) = classify(s.mav_type).unwrap_or((
            VehicleCategory::Multirotor,
            VehicleProfile::Rotorcraft,
            "Vehicle",
        ));
        let fw = s.firmware();
        let autopilot = if fw == Firmware::Px4 {
            "PX4"
        } else if fw == Firmware::Other {
            "MAVLink"
        } else {
            "ArduPilot"
        };
        let cat = serde_json::to_value(category)
            .ok()
            .and_then(|v| v.as_str().map(str::to_owned))
            .unwrap_or_default();
        VehicleInfo {
            id: shared.vehicle_id.clone(),
            name: format!("{noun} {}", shared.sysid),
            category,
            profile,
            description: format!("{} · {autopilot}", cat.replace('-', " ")),
            firmware: match &s.version {
                Some(v) => format!("{} {v}", firmware_name(fw)),
                None => firmware_name(fw).to_owned(),
            },
            capabilities: capabilities(profile),
            modes: Some(modes::list(fw)),
        }
    }
}

impl VehicleAdapter for MavlinkVehicle {
    fn id(&self) -> &str {
        &self.shared.vehicle_id
    }

    fn info(&self) -> VehicleInfo {
        self.info.clone()
    }

    fn mission(&self) -> Option<Mission> {
        self.shared.state().mission.clone()
    }

    fn alerts(&self) -> Vec<Alert> {
        self.shared.state().alerts.clone()
    }

    fn events(&self) -> Vec<SessionEvent> {
        self.shared.state().events.clone()
    }

    fn acknowledge(&mut self, alert_id: &str) {
        for a in &mut self.shared.state().alerts {
            if a.id == alert_id {
                a.acknowledged = true;
            }
        }
    }

    fn step(&mut self, dt: f64) {
        self.shared.state().step(dt);
        // Firmware version and type can arrive after the first heartbeat.
        let next = Self::describe(&self.shared);
        if next.firmware != self.info.firmware {
            self.info = next;
        }
    }

    #[allow(clippy::too_many_lines)]
    fn telemetry(&self) -> Telemetry {
        let s = self.shared.state();
        let since_hb = s.last_heartbeat.elapsed();
        let lost = since_hb > LOST_AFTER;
        let state = if lost {
            LinkStateKind::Lost
        } else if s.last_message.elapsed() > DEGRADED_AFTER || s.drop_pct > 10.0 {
            LinkStateKind::Degraded
        } else {
            LinkStateKind::Connected
        };
        let fw = s.firmware();
        let mode = modes::label(fw, s.custom_mode);
        let pos = s.pos.unwrap_or((0.0, 0.0));
        let home = s.home.map(|h| (h.0, h.1));
        let rov = self.info.profile == VehicleProfile::Rov;
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let quality = (100.0 - s.drop_pct).clamp(0.0, 100.0) as u32;
        Telemetry {
            vehicle_id: self.shared.vehicle_id.clone(),
            time: epoch_ms(),
            link: Link {
                state,
                transport: s.link_name.clone(),
                latency_ms: 0,
                rssi_dbm: s.rssi_dbm,
                loss_pct: s.drop_pct,
                quality_pct: quality,
                lost_for_s: if lost { since_hb.as_secs_f64() } else { 0.0 },
            },
            armed: s.armed(),
            mode_short: mode.to_uppercase(),
            mode,
            lat: pos.1,
            lon: pos.0,
            alt_amsl: s.alt_amsl,
            alt_rel: (!rov).then_some(s.alt_rel),
            depth: rov.then_some(-s.alt_rel.min(0.0)),
            heading: s.heading,
            roll: Some(s.roll),
            pitch: Some(s.pitch),
            ground_speed: s.ground_speed,
            air_speed: matches!(
                self.info.profile,
                VehicleProfile::FixedWing | VehicleProfile::Vtol
            )
            .then_some(s.air_speed),
            climb_rate: Some(s.climb),
            course_over_ground: Some(s.heading),
            throttle_pct: s.throttle,
            battery: s.battery_pct.or(s.voltage).map(|_| Battery {
                pct: s.battery_pct.unwrap_or(0.0),
                voltage: s.voltage.unwrap_or(0.0),
                remaining_s: 0.0,
            }),
            gnss: (!rov).then(|| Gnss {
                fix: match s.fix {
                    GpsFixType::GPS_FIX_TYPE_RTK_FIXED => "RTK fixed",
                    GpsFixType::GPS_FIX_TYPE_RTK_FLOAT => "RTK float",
                    GpsFixType::GPS_FIX_TYPE_DGPS => "DGPS",
                    GpsFixType::GPS_FIX_TYPE_3D_FIX => "3D",
                    GpsFixType::GPS_FIX_TYPE_2D_FIX => "2D",
                    GpsFixType::GPS_FIX_TYPE_NO_GPS => "No GPS",
                    _ => "No fix",
                }
                .into(),
                sats: s.sats,
                hdop: s.hdop,
            }),
            wind: s.wind.clone(),
            target: Target {
                speed: None,
                alt: None,
                heading: None,
            },
            home: Home {
                dist_m: home.map_or(0.0, |h| geo::distance(pos, h)),
                bearing: home.map_or(0.0, |h| geo::bearing(pos, h)),
            },
            dist_flown_m: s.dist_flown,
            flight_time_s: s.flight_time,
            vtol_regime: s.vtol,
            extra: None,
        }
    }

    fn command(&mut self, cmd: CommandKind) -> CommandResult {
        run(&self.shared, cmd, None)
    }

    fn command_job(&mut self, cmd: CommandKind, arg: Option<String>) -> Job<CommandResult> {
        let shared = self.shared.clone();
        Box::new(move || run(&shared, cmd, arg.as_deref()))
    }

    fn upload_job(&mut self, items: Vec<MissionItem>) -> Option<crate::vehicle::UploadJob> {
        let shared = self.shared.clone();
        Some(Box::new(move |progress: &dyn Fn(u32, u32)| {
            let (fw, home) = {
                let s = shared.state();
                (
                    s.firmware(),
                    s.home.map(|h| (h.0, h.1)).or(s.pos).unwrap_or((0.0, 0.0)),
                )
            };
            let target = (shared.sysid, shared.compid);
            let mut raw = Vec::with_capacity(items.len() + 1);
            if fw != Firmware::Px4 {
                raw.push(mission::home_item(home, target));
            }
            for i in &items {
                let seq = u16::try_from(raw.len()).map_err(|_| "Too many mission items")?;
                raw.push(mission::to_mav(i, seq, target));
            }
            shared.upload_mission(&raw, progress)?;
            // Read back what the vehicle stored.
            shared.refresh_mission().or_else(|_| {
                let m = mission::mission(&shared.vehicle_id, items.clone(), home, 0);
                shared.state().mission = Some(m.clone());
                Ok(m)
            })
        }))
    }

    fn params(&self) -> Option<Vec<(String, f64)>> {
        let s = self.shared.state();
        (!s.params.is_empty()).then(|| s.params.iter().map(|(k, v)| (k.clone(), v.0)).collect())
    }

    fn param_write_job(
        &mut self,
        values: BTreeMap<String, f64>,
    ) -> Option<Job<Vec<(String, f64, Result<f64, String>)>>> {
        let shared = self.shared.clone();
        Some(Box::new(move || {
            values
                .into_iter()
                .map(|(name, v)| {
                    let r = shared.write_param(&name, v);
                    (name, v, r)
                })
                .collect()
        }))
    }

    fn is_simulated(&self) -> bool {
        false
    }

    fn reboot_job(&mut self) -> Option<Job<Result<(), String>>> {
        let shared = self.shared.clone();
        Some(Box::new(move || {
            match shared.command_long(
                MavCmd::MAV_CMD_PREFLIGHT_REBOOT_SHUTDOWN,
                [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
            ) {
                Ok(MavResult::MAV_RESULT_ACCEPTED) => Ok(()),
                Ok(r) => Err(format!("Reboot refused ({r:?})")),
                Err(e) => Err(e),
            }
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use mavlink::dialects::ardupilotmega::HEARTBEAT_DATA;

    #[test]
    fn heartbeat_sets_mode_armed_and_events() {
        let mut s = MavState::new(
            MavType::MAV_TYPE_QUADROTOR,
            MavAutopilot::MAV_AUTOPILOT_ARDUPILOTMEGA,
            "UDP 14550",
        );
        s.apply(
            "mav-1",
            &MavMessage::HEARTBEAT(HEARTBEAT_DATA {
                custom_mode: 5,
                mavtype: MavType::MAV_TYPE_QUADROTOR,
                autopilot: MavAutopilot::MAV_AUTOPILOT_ARDUPILOTMEGA,
                base_mode: MavModeFlag::MAV_MODE_FLAG_SAFETY_ARMED
                    | MavModeFlag::MAV_MODE_FLAG_CUSTOM_MODE_ENABLED,
                ..HEARTBEAT_DATA::DEFAULT
            }),
        );
        assert!(s.armed());
        assert_eq!(s.firmware(), Firmware::ArduCopter);
        assert_eq!(modes::label(s.firmware(), s.custom_mode), "Loiter");
        assert!(s.events.iter().any(|e| e.title == "Armed"));
        assert!(classify(MavType::MAV_TYPE_GCS).is_none());
    }

    #[test]
    fn px4_integer_params_are_bitwise() {
        let t = MavParamType::MAV_PARAM_TYPE_INT32;
        let ap = MavAutopilot::MAV_AUTOPILOT_PX4;
        assert!((decode_param(ap, encode_param(ap, 42.0, t), t) - 42.0).abs() < f64::EPSILON);
        let ard = MavAutopilot::MAV_AUTOPILOT_ARDUPILOTMEGA;
        assert!((f64::from(encode_param(ard, 3.0, t)) - 3.0).abs() < f64::EPSILON);
    }
}
