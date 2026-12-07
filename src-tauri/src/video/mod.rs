//! `VideoService` owns every video pipeline. Windows subscribe to feeds by id,
//! so docking a feed out to its own window never restarts its stream.
//! Transport choice: see docs/ADR-001-video-transport.md (Stage 6).

#[derive(Default)]
pub struct VideoService {
    #[cfg(feature = "gstreamer")]
    _initialised: bool,
}

impl VideoService {
    pub fn new() -> Self {
        #[cfg(feature = "gstreamer")]
        {
            if let Err(e) = gstreamer::init() {
                log::error!("GStreamer init failed: {e}");
            }
            Self { _initialised: true }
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
                undocked: false,
            })
            .collect()
    }
}
