//! Camera & gimbal state per vehicle (PAY-08/12/14). One shared copy lives in
//! `VideoService`, so the payload window and an undocked video window always
//! agree; every change is broadcast as the `camera` event.
//! Mirrors `CameraState` in `src/services/types.ts`.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Zoom {
    pub value: f64,
    pub cmd: f64,
    pub max: f64,
    /// Beyond this the zoom is digital.
    pub optical_max: f64,
    pub hfov_deg: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraStorage {
    pub label: String,
    pub free_gb: f64,
    pub total_gb: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Recording {
    pub clip: u32,
    /// Epoch ms; elapsed time is derived against telemetry time.
    pub started_at: f64,
    pub codec: String,
    pub format: String,
    pub size_gb: f64,
    pub bitrate_mbps: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GimbalState {
    pub tilt: f64,
    pub pan: f64,
    pub roll: f64,
    pub cmd_tilt: f64,
    pub cmd_pan: f64,
    pub cmd_roll: f64,
    /// "Follow" · "Lock" · "ROI"
    pub mode: String,
    /// Bearing of the camera axis over ground.
    pub pan_bearing: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoLink {
    pub transport: String,
    pub drops: u32,
    pub fps: u32,
    pub latency_ms: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureEvent {
    pub id: String,
    pub time: f64,
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraState {
    pub vehicle_id: String,
    pub feed_id: String,
    /// "EO"
    pub name: String,
    pub model: String,
    pub protocol: String,
    /// "photo" · "video" · "survey"
    pub mode: String,
    pub zoom: Zoom,
    pub exposure: String,
    pub white_balance: String,
    pub resolution: String,
    pub focus: String,
    /// Values the camera accepts for each setting.
    pub options: CameraOptions,
    pub storage: CameraStorage,
    pub recording: Option<Recording>,
    pub gimbal: GimbalState,
    pub link: VideoLink,
    pub roi_range_m: Option<f64>,
    pub stills: u32,
    pub clips: u32,
    /// Newest last.
    pub log: Vec<CaptureEvent>,
    /// "in 18 m · WP 8"
    pub next_auto_still: Option<String>,
}

/// Values the camera accepts per setting (mirrors `CAMERA_OPTIONS` in TS).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraOptions {
    pub exposure: Vec<String>,
    pub white_balance: Vec<String>,
    pub resolution: Vec<String>,
    pub focus: Vec<String>,
}

fn strings(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| (*s).to_owned()).collect()
}

impl CameraOptions {
    /// The simulated Sony FCB.
    #[must_use]
    pub fn simulated() -> Self {
        Self {
            exposure: strings(&[
                "Auto · EV 0.0",
                "Auto · EV +0.7",
                "Auto · EV −0.7",
                "Shutter priority",
                "Manual",
            ]),
            white_balance: strings(&["Auto", "Daylight", "Cloudy", "Tungsten", "Fluorescent"]),
            resolution: strings(&["3840 × 2160 · 30", "1920 × 1080 · 60", "1920 × 1080 · 30"]),
            focus: strings(&["Continuous AF", "One-shot AF", "Manual", "Infinity"]),
        }
    }
}

/// Commands from the camera bar, camera panel and gimbal pad.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum CameraCommand {
    RecordStart,
    RecordStop,
    CaptureStill,
    Zoom {
        value: f64,
    },
    Gimbal {
        tilt: f64,
        pan: f64,
        roll: f64,
    },
    Mode {
        mode: String,
    },
    /// Exposure, white balance, resolution or focus; `key` is the camelCase name.
    Setting {
        key: String,
        value: String,
    },
    /// One-shot autofocus on the centre of the frame.
    Autofocus,
}

const MIN: f64 = 60_000.0;

impl CameraState {
    /// The simulator's EO camera (Figma 79:3672), recording clip 02.
    pub fn simulated(vehicle_id: &str, now: f64) -> Self {
        let ev = |id: &str, ago_min: f64, title: &str, detail: &str| CaptureEvent {
            id: id.into(),
            time: now - ago_min * MIN,
            title: title.into(),
            detail: detail.into(),
        };
        Self {
            vehicle_id: vehicle_id.into(),
            feed_id: "eo-main".into(),
            name: "EO".into(),
            model: "Sony FCB-EV9520".into(),
            protocol: "MAVLink camera".into(),
            mode: "video".into(),
            zoom: Zoom {
                value: 4.0,
                cmd: 4.0,
                max: 30.0,
                optical_max: 10.0,
                hfov_deg: 15.6,
            },
            exposure: "Auto · EV 0.0".into(),
            white_balance: "Auto".into(),
            resolution: "3840 × 2160 · 30".into(),
            focus: "Continuous AF".into(),
            options: CameraOptions::simulated(),
            storage: CameraStorage {
                label: "Vehicle SD".into(),
                free_gb: 41.2,
                total_gb: 64.0,
            },
            recording: Some(Recording {
                clip: 2,
                started_at: now - 768_000.0,
                codec: "H.265".into(),
                format: "4K30".into(),
                size_gb: 0.9,
                bitrate_mbps: 12.0,
            }),
            gimbal: GimbalState {
                tilt: -32.0,
                pan: 14.0,
                roll: 0.4,
                cmd_tilt: -30.0,
                cmd_pan: 15.0,
                cmd_roll: 0.0,
                mode: "Follow".into(),
                pan_bearing: 14.8,
            },
            link: VideoLink {
                transport: "RTSP".into(),
                drops: 0,
                fps: 30,
                latency_ms: 84,
            },
            roi_range_m: Some(286.0),
            stills: 142,
            clips: 2,
            log: vec![
                ev("clip-01", 25.5, "Clip 01 · 4K30", "2:41 · 1.8 GB"),
                ev("still-0141", 19.5, "Still 0141", "WP 6 · 51.5071 N"),
                ev("still-0142", 13.5, "Still 0142", "WP 7 · auto 25 m"),
            ],
            next_auto_still: Some("in 18 m · WP 8".into()),
        }
    }

    /// Applies a command as the simulator would acknowledge it.
    pub fn apply(&mut self, cmd: CameraCommand, now: f64) {
        match cmd {
            CameraCommand::RecordStart => {
                if self.recording.is_none() {
                    self.clips += 1;
                    self.recording = Some(Recording {
                        clip: self.clips,
                        started_at: now,
                        codec: "H.265".into(),
                        format: "4K30".into(),
                        size_gb: 0.0,
                        bitrate_mbps: 12.0,
                    });
                }
            }
            CameraCommand::RecordStop => {
                if let Some(r) = self.recording.take() {
                    let secs = ((now - r.started_at) / 1000.0).max(0.0);
                    // Whole seconds of a clip shorter than a day: the cast cannot truncate.
                    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
                    let s = secs.round() as u64;
                    self.log.push(CaptureEvent {
                        id: format!("clip-{:02}", r.clip),
                        time: r.started_at,
                        title: format!("Clip {:02} · {}", r.clip, r.format),
                        detail: format!("{}:{:02} · {:.1} GB", s / 60, s % 60, r.size_gb),
                    });
                }
            }
            CameraCommand::CaptureStill => {
                self.stills += 1;
                self.log.push(CaptureEvent {
                    id: format!("still-{:04}", self.stills),
                    time: now,
                    title: format!("Still {:04}", self.stills),
                    detail: "manual".into(),
                });
            }
            CameraCommand::Zoom { value } => {
                let v = value.clamp(1.0, self.zoom.max);
                self.zoom.cmd = v;
                self.zoom.value = v;
            }
            CameraCommand::Gimbal { tilt, pan, roll } => {
                self.gimbal.cmd_tilt = tilt.clamp(-90.0, 30.0);
                self.gimbal.cmd_pan = pan.clamp(-180.0, 180.0);
                self.gimbal.cmd_roll = roll.clamp(-10.0, 10.0);
            }
            CameraCommand::Mode { mode } => self.mode = mode,
            CameraCommand::Setting { key, value } => {
                let (field, allowed) = match key.as_str() {
                    "exposure" => (&mut self.exposure, &self.options.exposure),
                    "whiteBalance" => (&mut self.white_balance, &self.options.white_balance),
                    "resolution" => (&mut self.resolution, &self.options.resolution),
                    "focus" => (&mut self.focus, &self.options.focus),
                    _ => return,
                };
                if allowed.contains(&value) {
                    *field = value;
                }
            }
            CameraCommand::Autofocus => self.focus = "One-shot AF".into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_accept_only_listed_values() {
        let mut c = CameraState::simulated("v", 0.0);
        c.apply(
            CameraCommand::Setting {
                key: "whiteBalance".into(),
                value: "Cloudy".into(),
            },
            0.0,
        );
        assert_eq!(c.white_balance, "Cloudy");
        c.apply(
            CameraCommand::Setting {
                key: "whiteBalance".into(),
                value: "Purple".into(),
            },
            0.0,
        );
        assert_eq!(c.white_balance, "Cloudy");
        c.apply(CameraCommand::Autofocus, 0.0);
        assert_eq!(c.focus, "One-shot AF");
    }

    #[test]
    fn stopping_a_recording_logs_the_clip() {
        let mut c = CameraState::simulated("v", 1_000_000.0);
        c.apply(CameraCommand::RecordStop, 1_000_000.0);
        assert!(c.recording.is_none());
        let last = c.log.last().expect("clip logged");
        assert_eq!(last.title, "Clip 02 · 4K30");
        assert_eq!(last.detail, "12:48 · 0.9 GB");
    }

    #[test]
    fn gimbal_commands_clamp_to_travel() {
        let mut c = CameraState::simulated("v", 0.0);
        c.apply(
            CameraCommand::Gimbal {
                tilt: -120.0,
                pan: 10.0,
                roll: 0.0,
            },
            0.0,
        );
        assert!((c.gimbal.cmd_tilt + 90.0).abs() < f64::EPSILON);
    }
}
