//! Video feed commands.
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::State;

use crate::vehicle::service::VehicleService;
use crate::video::{VideoFeed, VideoService};

#[tauri::command]
pub fn video_feeds(
    video: State<'_, VideoService>,
    vehicles: State<'_, VehicleService>,
) -> Vec<VideoFeed> {
    let ids: Vec<String> = vehicles
        .list()
        .into_iter()
        .filter(|v| v.capabilities.contains(&"camera"))
        .map(|v| v.id)
        .collect();
    video.feeds(&ids)
}
