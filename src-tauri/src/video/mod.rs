//! `VideoService` owns every video pipeline. Windows subscribe to feeds by id,
//! so docking a feed out to its own window never restarts its stream.
//! Transport choice: see docs/ADR-001-video-transport.md (Stage 6).

pub mod camera;

use std::collections::{HashMap, HashSet};
use std::sync::{Mutex, PoisonError};

use camera::{CameraCommand, CameraState};

/// Window bounds in physical pixels, keyed by the display they were on.
#[derive(Debug, Clone, Copy, Default, serde::Serialize, serde::Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Default)]
pub struct VideoService {
    #[cfg(feature = "gstreamer")]
    _initialised: bool,
    /// Feeds currently shown in their own `video-<feedId>` window (D-82).
    undocked: Mutex<HashSet<String>>,
    /// Last bounds and display of each video window, reported when it closes.
    bounds: Mutex<HashMap<String, (String, Rect)>>,
    cameras: Mutex<HashMap<String, CameraState>>,
}

impl VideoService {
    pub fn new() -> Self {
        #[cfg(feature = "gstreamer")]
        {
            if let Err(e) = gstreamer::init() {
                log::error!("GStreamer init failed: {e}");
            }
            Self {
                _initialised: true,
                ..Self::default()
            }
        }
        #[cfg(not(feature = "gstreamer"))]
        {
            log::warn!("built without the `gstreamer` feature: video feeds are disabled");
            Self::default()
        }
    }
}

/// A video feed as every window sees it (mirrors `VideoFeed` in `src/state/payload.ts`).
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoFeed {
    pub id: String,
    pub vehicle_id: String,
    pub name: String,
    pub state: &'static str,
    pub recording_s: Option<f64>,
    pub latency_ms: u32,
    pub codec: String,
    pub gimbal: Gimbal,
    pub undocked: bool,
}

#[derive(Debug, Clone, Copy, serde::Serialize)]
pub struct Gimbal {
    pub zoom: f64,
    pub tilt: f64,
    pub pan: f64,
    pub ev: f64,
}

impl VideoService {
    /// Feeds offered by connected vehicles. Without `GStreamer` the simulator
    /// still advertises its camera so the UI can be exercised (stage stays black).
    pub fn feeds(&self, vehicle_ids: &[String]) -> Vec<VideoFeed> {
        vehicle_ids
            .iter()
            .map(|v| VideoFeed {
                id: "eo-main".into(),
                vehicle_id: v.clone(),
                name: "EO · Main".into(),
                state: if cfg!(feature = "gstreamer") {
                    "live"
                } else {
                    "no-signal"
                },
                recording_s: None,
                latency_ms: 84,
                codec: "H.265 · RTSP".into(),
                gimbal: Gimbal {
                    zoom: 4.0,
                    tilt: -32.0,
                    pan: 14.0,
                    ev: 0.0,
                },
                undocked: self.is_undocked("eo-main"),
            })
            .collect()
    }

    pub fn is_undocked(&self, feed_id: &str) -> bool {
        self.undocked
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(feed_id)
    }

    /// Marks a feed docked/undocked; returns true when that changed anything.
    pub fn set_undocked(&self, feed_id: &str, undocked: bool) -> bool {
        let mut set = self.undocked.lock().unwrap_or_else(PoisonError::into_inner);
        if undocked {
            set.insert(feed_id.to_owned())
        } else {
            set.remove(feed_id)
        }
    }

    pub fn record_bounds(&self, feed_id: &str, display: String, rect: Rect) {
        self.bounds
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(feed_id.to_owned(), (display, rect));
    }

    pub fn last_bounds(&self, feed_id: &str) -> Option<(String, Rect)> {
        self.bounds
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(feed_id)
            .cloned()
    }

    /// The vehicle's camera, created from the simulator on first use.
    pub fn camera(&self, vehicle_id: &str, now: f64) -> CameraState {
        self.cameras
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry(vehicle_id.to_owned())
            .or_insert_with(|| CameraState::simulated(vehicle_id, now))
            .clone()
    }

    pub fn camera_command(&self, vehicle_id: &str, cmd: CameraCommand, now: f64) -> CameraState {
        let mut cams = self.cameras.lock().unwrap_or_else(PoisonError::into_inner);
        let cam = cams
            .entry(vehicle_id.to_owned())
            .or_insert_with(|| CameraState::simulated(vehicle_id, now));
        cam.apply(cmd, now);
        cam.clone()
    }
}
