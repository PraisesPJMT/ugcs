//! Basemap tiles and glyphs for the live map (cached, offline-capable).
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::ipc::Response;
use tauri::{AppHandle, Manager};

use crate::error::{Error, Result};
use crate::map::TileCache;

async fn blocking<T: Send + 'static>(
    app: AppHandle,
    f: impl FnOnce(&TileCache) -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(move || f(app.state::<TileCache>().inner()))
        .await
        .map_err(|e| Error::Other(e.to_string()))?
}

/// One vector tile as raw bytes (an empty body where there is no data).
#[tauri::command]
pub async fn map_tile(app: AppHandle, z: u8, x: u32, y: u32) -> Result<Response> {
    blocking(app, move |c| c.tile(z, x, y))
        .await
        .map(Response::new)
}

/// Label glyphs for the map style.
#[tauri::command]
pub async fn map_style_asset(app: AppHandle, fontstack: String, range: String) -> Result<Response> {
    blocking(app, move |c| c.glyphs(&fontstack, &range))
        .await
        .map(Response::new)
}
