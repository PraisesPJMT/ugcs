//! Video feed, dock-out and camera commands (WIN-01 / WIN-03, D-82).
// Tauri injects `State` and `AppHandle` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::error::{Error, Result};
use crate::vehicle::service::VehicleService;
use crate::video::camera::{CameraCommand, CameraState};
use crate::video::{Rect, VideoFeed, VideoService};

fn feeds(app: &AppHandle) -> Vec<VideoFeed> {
    let vehicles = app.state::<VehicleService>();
    let ids: Vec<String> = vehicles
        .list()
        .into_iter()
        .filter(|v| v.capabilities.contains(&"camera"))
        .map(|v| v.id)
        .collect();
    app.state::<VideoService>().feeds(&ids)
}

/// Every window re-reads feed state from this event; nothing lives in the webviews.
fn broadcast(app: &AppHandle) {
    if let Err(e) = app.emit("video-feeds", feeds(app)) {
        log::warn!("video-feeds emit failed: {e}");
    }
}

#[tauri::command]
pub fn video_feeds(app: AppHandle) -> Vec<VideoFeed> {
    feeds(&app)
}

/// Payload of `video-window-closed`: where the window was, for the layout store.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ClosedWindow {
    feed_id: String,
    display: String,
    bounds: Rect,
}

fn label(feed_id: &str) -> String {
    format!("video-{feed_id}")
}

/// Docks a feed out to its own native window. The stream keeps running in
/// `VideoService`; the window only subscribes. Closing it re-docks.
#[tauri::command]
pub fn video_undock(
    app: AppHandle,
    video: State<'_, VideoService>,
    feed_id: &str,
    bounds: Option<Rect>,
    always_on_top: bool,
) -> Result<()> {
    let label = label(feed_id);
    if let Some(w) = app.get_webview_window(&label) {
        return w.set_focus().map_err(|e| Error::Other(e.to_string()));
    }
    let b = bounds.unwrap_or(Rect {
        x: 120.0,
        y: 120.0,
        w: 1440.0,
        h: 900.0,
    });
    let window = WebviewWindowBuilder::new(
        &app,
        &label,
        WebviewUrl::App(format!("index.html#/video/{feed_id}").into()),
    )
    .title(format!("UGCS · Video {feed_id}"))
    .decorations(false)
    .inner_size(b.w, b.h)
    .min_inner_size(640.0, 400.0)
    .position(b.x, b.y)
    .always_on_top(always_on_top)
    .build()
    .map_err(|e| Error::Other(e.to_string()))?;
    super::windows::fit_to_screen(&window);

    let handle = app.clone();
    let id = feed_id.to_owned();
    let w = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            if let (Ok(pos), Ok(size), Ok(Some(mon))) =
                (w.outer_position(), w.inner_size(), w.current_monitor())
            {
                let display = mon.name().cloned().unwrap_or_else(|| "primary".into());
                handle.state::<VideoService>().record_bounds(
                    &id,
                    display,
                    Rect {
                        x: f64::from(pos.x),
                        y: f64::from(pos.y),
                        w: f64::from(size.width),
                        h: f64::from(size.height),
                    },
                );
            }
        }
        WindowEvent::Destroyed => {
            let svc = handle.state::<VideoService>();
            svc.set_undocked(&id, false);
            if let Some((display, bounds)) = svc.last_bounds(&id) {
                let closed = ClosedWindow {
                    feed_id: id.clone(),
                    display,
                    bounds,
                };
                if let Err(e) = handle.emit("video-window-closed", closed) {
                    log::warn!("video-window-closed emit failed: {e}");
                }
            }
            broadcast(&handle);
        }
        _ => {}
    });

    video.set_undocked(feed_id, true);
    broadcast(&app);
    Ok(())
}

/// Docks a feed back: closes its window (the close handler broadcasts).
#[tauri::command]
pub fn video_dock(app: AppHandle, video: State<'_, VideoService>, feed_id: &str) -> Result<()> {
    if let Some(w) = app.get_webview_window(&label(feed_id)) {
        return w.close().map_err(|e| Error::Other(e.to_string()));
    }
    if video.set_undocked(feed_id, false) {
        broadcast(&app);
    }
    Ok(())
}

/// "Bring to front" from the docked-out placeholder.
#[tauri::command]
pub fn video_focus(app: AppHandle, feed_id: &str) -> Result<()> {
    let w = app
        .get_webview_window(&label(feed_id))
        .ok_or_else(|| Error::Other(format!("{feed_id} is not undocked")))?;
    w.unminimize().map_err(|e| Error::Other(e.to_string()))?;
    w.set_focus().map_err(|e| Error::Other(e.to_string()))
}

#[tauri::command]
pub fn camera_get(
    video: State<'_, VideoService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: &str,
) -> Result<CameraState> {
    Ok(video.camera(vehicle_id, vehicles.time(vehicle_id)?))
}

/// Applies a camera/gimbal command and broadcasts the new state to every window.
#[tauri::command]
pub fn camera_command(
    app: AppHandle,
    video: State<'_, VideoService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: &str,
    command: CameraCommand,
) -> Result<CameraState> {
    let state = video.camera_command(vehicle_id, command, vehicles.time(vehicle_id)?);
    if let Err(e) = app.emit("camera", &state) {
        log::warn!("camera emit failed: {e}");
    }
    Ok(state)
}
