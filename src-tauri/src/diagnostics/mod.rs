//! Diagnostics (DIA-01/06): health snapshot and the session event log.
//! Mirrors `src/services/sim/diagnostics.ts`; commands sent through
//! `vehicle_command` are recorded and emitted as `log-event`.

use std::sync::{Arc, Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::vehicle::types::{CommandKind, CommandResult, CommandState, Telemetry};

/// Samples in the 10 min window, one per 5 s.
pub const SAMPLES: usize = 120;
const STEP_MS: f64 = 5000.0;
const SPIKE_AT: usize = 60;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Subsystem {
    pub id: &'static str,
    pub name: &'static str,
    pub state: &'static str,
    pub rate: Option<&'static str>,
    pub last_s: Option<f64>,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Loop {
    pub hz: u32,
    pub target_hz: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct Ekf {
    pub ok: bool,
    pub innovation: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Vibration {
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub limit: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkHealth {
    pub quality_pct: f64,
    pub loss_pct: f64,
    pub rssi_dbm: f64,
    pub latency_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogFile {
    pub size_mb: f64,
    pub writing: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Series {
    pub rssi: Vec<f64>,
    pub latency: Vec<f64>,
    pub vib_x: Vec<f64>,
    pub vib_y: Vec<f64>,
    pub vib_z: Vec<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Spike {
    pub time: f64,
    pub ms: f64,
}

/// Health snapshot (DIA-01).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsSnapshot {
    pub vehicle_id: String,
    pub time: f64,
    #[serde(rename = "loop")]
    pub loop_rate: Loop,
    pub cpu_pct: f64,
    pub ekf: Ekf,
    pub vibration: Vibration,
    pub link: LinkHealth,
    pub log: LogFile,
    pub series: Series,
    pub spike: Option<Spike>,
    pub subsystems: Vec<Subsystem>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LogLevel {
    Caution,
    Warning,
    Advisory,
    Info,
    Command,
    Ack,
    Stale,
    Done,
    Link,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrailStep {
    pub offset: String,
    pub title: String,
    pub detail: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub current: bool,
}

/// One entry of the session event log (DIA-06).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEvent {
    pub id: String,
    #[serde(default)]
    pub vehicle_id: String,
    #[serde(default)]
    pub time: f64,
    pub level: LogLevel,
    pub source: String,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub operator: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trail: Option<Vec<TrailStep>>,
}

#[allow(clippy::cast_precision_loss)]
fn wave(n: usize, f: impl Fn(f64) -> f64) -> Vec<f64> {
    (0..n).map(|i| f(i as f64)).collect()
}

/// Snapshot for a vehicle at `now`, following its telemetry.
#[allow(clippy::cast_precision_loss)]
#[must_use]
pub fn snapshot(vehicle_id: &str, now: f64, t: Option<&Telemetry>) -> DiagnosticsSnapshot {
    let rssi = t.map_or(-62.0, |t| t.link.rssi_dbm);
    let latency = t.map_or(42.0, |t| f64::from(t.link.latency_ms));
    let armed = t.is_some_and(|t| t.armed);
    let latency_series = (0..SAMPLES)
        .map(|i| {
            if i == SPIKE_AT || i == SPIKE_AT + 1 {
                410.0
            } else {
                let x = i as f64;
                latency + 6.0 * (x / 9.0).sin() + 3.0 * (x / 3.1).sin()
            }
        })
        .collect();
    DiagnosticsSnapshot {
        vehicle_id: vehicle_id.into(),
        time: now,
        loop_rate: Loop {
            hz: 400,
            target_hz: 400,
        },
        cpu_pct: 34.0,
        ekf: Ekf {
            ok: true,
            innovation: 0.21,
        },
        vibration: Vibration {
            x: 12.0,
            y: 14.0,
            z: 31.0,
            limit: 30.0,
        },
        link: LinkHealth {
            quality_pct: 99.6,
            loss_pct: t.map_or(0.4, |t| t.link.loss_pct),
            rssi_dbm: rssi,
            latency_ms: latency,
        },
        log: LogFile {
            size_mb: 12.4,
            writing: true,
        },
        series: Series {
            rssi: wave(SAMPLES, |x| {
                rssi + 3.0 * (x / 6.0).sin() + 1.5 * (x / 2.3).sin()
            }),
            latency: latency_series,
            vib_x: wave(SAMPLES, |x| 12.0 + 2.0 * (x / 2.4).sin()),
            vib_y: wave(SAMPLES, |x| 14.0 + 2.5 * (x / 2.4 + 1.3).sin()),
            vib_z: wave(SAMPLES, |x| 30.0 + 4.0 * (x / 3.2).sin()),
        },
        spike: Some(Spike {
            time: now - (SAMPLES - SPIKE_AT) as f64 * STEP_MS,
            ms: 410.0,
        }),
        subsystems: subsystems(armed),
    }
}

/// Subsystem health (DIA-01 table); matches the registry's devices.
fn subsystems(armed: bool) -> Vec<Subsystem> {
    vec![
        Subsystem {
            id: "heartbeat",
            name: "Autopilot heartbeat",
            state: "available",
            rate: Some("1 Hz"),
            last_s: Some(0.3),
            detail: format!(
                "ArduCopter 4.5.7 · {}",
                if armed { "armed" } else { "disarmed" }
            ),
        },
        Subsystem {
            id: "telemetry",
            name: "Telemetry stream",
            state: "available",
            rate: Some("312 msg/s"),
            last_s: Some(0.0),
            detail: "MAVLink 2 · signing off".into(),
        },
        Subsystem {
            id: "eo",
            name: "Video · EO Main",
            state: "available",
            rate: Some("30 fps"),
            last_s: Some(0.0),
            detail: "84 ms glass-to-glass".into(),
        },
        Subsystem {
            id: "thermal",
            name: "Video · Thermal",
            state: "degraded",
            rate: Some("9 fps"),
            last_s: Some(0.1),
            detail: "decoder backlog 4 frames".into(),
        },
        Subsystem {
            id: "gas",
            name: "Gas sensor",
            state: "stale",
            rate: None,
            last_s: Some(41.0),
            detail: "no NAMED_VALUE since 08:40".into(),
        },
        Subsystem {
            id: "tiles",
            name: "Map tiles",
            state: "available",
            rate: Some("cache"),
            last_s: None,
            detail: "offline pack · 212 MB".into(),
        },
    ]
}

fn mavlink(c: CommandKind) -> &'static str {
    match c {
        CommandKind::Arm | CommandKind::Disarm => "COMPONENT_ARM_DISARM",
        CommandKind::Takeoff => "NAV_TAKEOFF",
        CommandKind::Land => "NAV_LAND",
        CommandKind::Rtl => "NAV_RETURN_TO_LAUNCH",
        CommandKind::Goto => "DO_REPOSITION",
        CommandKind::Pause | CommandKind::Resume => "DO_PAUSE_CONTINUE",
        CommandKind::EmergencyStop => "DO_FLIGHTTERMINATION",
        CommandKind::SetRoi => "DO_SET_ROI_LOCATION",
        CommandKind::SetHome => "DO_SET_HOME",
        _ => "DO_SET_MODE",
    }
}

/// Log entries for a command sent this session: the command and its acknowledgement.
#[must_use]
pub fn command_events(
    vehicle_id: &str,
    vehicle_name: &str,
    result: &CommandResult,
    sent_at: f64,
    ack_ms: u32,
) -> Vec<LogEvent> {
    let mav = mavlink(result.command);
    let ok = result.state == CommandState::Accepted;
    let id = format!("cmd-{sent_at}");
    let state = if ok { "accepted" } else { "rejected" };
    vec![
        LogEvent {
            id: format!("{id}-ack"),
            vehicle_id: vehicle_id.into(),
            time: sent_at + f64::from(ack_ms),
            level: if ok { LogLevel::Ack } else { LogLevel::Warning },
            source: vehicle_name.into(),
            text: format!("COMMAND_ACK {mav} · {state} · {ack_ms} ms"),
            operator: None,
            command: None,
            target: None,
            result: None,
            trail: None,
        },
        LogEvent {
            id,
            vehicle_id: vehicle_id.into(),
            time: sent_at,
            level: LogLevel::Command,
            source: "You · Operate".into(),
            text: result.text.clone(),
            operator: Some("Local operator".into()),
            command: Some(mav.into()),
            target: None,
            result: Some(format!(
                "{} · {ack_ms} ms",
                if ok { "Accepted" } else { "Rejected" }
            )),
            trail: Some(vec![
                TrailStep {
                    offset: ".000".into(),
                    title: "Sent by operator".into(),
                    detail: format!("{:?}", result.command).to_lowercase(),
                    current: false,
                },
                TrailStep {
                    offset: format!(".{ack_ms:03}"),
                    title: if ok { "Accepted" } else { "Rejected" }.into(),
                    detail: "COMMAND_ACK".into(),
                    current: true,
                },
            ]),
        },
    ]
}

const HISTORY: &str = include_str!("../../sim/event-log.json");
const DAY_MS: f64 = 86_400_000.0;

#[derive(Deserialize)]
struct HistoryEntry {
    /// UTC clock time "08:40:58.212" on the day of the vehicle clock.
    at: String,
    #[serde(flatten)]
    event: LogEvent,
}

fn clock_ms(clock: &str) -> f64 {
    let mut parts = clock.split(':').map(|p| p.parse::<f64>().unwrap_or(0.0));
    let (h, m, s) = (
        parts.next().unwrap_or(0.0),
        parts.next().unwrap_or(0.0),
        parts.next().unwrap_or(0.0),
    );
    ((h * 60.0 + m) * 60.0 + s) * 1000.0
}

/// Session history of the simulated rotorcraft (shared with the web build).
///
/// # Panics
/// If the embedded history is not valid JSON (a build-time asset).
#[must_use]
pub fn history(vehicle_id: &str, now: f64) -> Vec<LogEvent> {
    let entries: Vec<HistoryEntry> =
        serde_json::from_str(HISTORY).expect("sim/event-log.json is valid");
    let day = now - now.rem_euclid(DAY_MS);
    entries
        .into_iter()
        .map(|h| LogEvent {
            vehicle_id: vehicle_id.to_owned(),
            time: (day + clock_ms(&h.at)).round(),
            ..h.event
        })
        .collect()
}

/// Events recorded this session, newest first.
#[derive(Clone, Default)]
pub struct DiagnosticsService {
    log: Arc<Mutex<Vec<LogEvent>>>,
}

impl DiagnosticsService {
    pub fn record(&self, events: &[LogEvent]) {
        let mut log = self.log.lock().unwrap_or_else(PoisonError::into_inner);
        for e in events {
            log.insert(0, e.clone());
        }
    }

    pub fn log(&self, vehicle_id: &str) -> Vec<LogEvent> {
        self.log
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .iter()
            .filter(|e| e.vehicle_id == vehicle_id)
            .cloned()
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_has_ten_minutes_and_one_spike() {
        let s = snapshot("v", 1_000_000.0, None);
        assert_eq!(s.series.latency.len(), SAMPLES);
        assert_eq!(s.series.latency.iter().filter(|v| **v > 400.0).count(), 2);
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(json["loop"]["targetHz"], 400);
        assert_eq!(json["subsystems"][3]["state"], "degraded");
    }

    #[test]
    fn history_parses_with_clock_times_on_the_vehicle_day() {
        let now = 1_796_632_866_000.0; // 2026-12-07 08:41:06 UTC
        let h = history("survey-01", now);
        assert_eq!(h.len(), 10);
        assert!((h[0].time - now).abs() < 1.0);
        assert_eq!(h[1].trail.as_ref().map(Vec::len), Some(4));
        assert!(h[1].trail.as_ref().unwrap()[3].current);
    }

    #[test]
    fn commands_are_recorded_newest_first() {
        let svc = DiagnosticsService::default();
        let r = CommandResult {
            command: CommandKind::Rtl,
            state: CommandState::Accepted,
            text: "Return accepted".into(),
        };
        svc.record(&command_events("v", "V-1", &r, 10.0, 120));
        let log = svc.log("v");
        assert_eq!(log.len(), 2);
        assert_eq!(log[0].level, LogLevel::Command);
        assert_eq!(log[0].command.as_deref(), Some("NAV_RETURN_TO_LAUNCH"));
        assert!(svc.log("other").is_empty());
    }
}
