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
