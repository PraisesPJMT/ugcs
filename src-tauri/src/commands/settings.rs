//! Settings and system commands (SET-01…10).
// Tauri injects `State` and `AppHandle` by value.
#![allow(clippy::needless_pass_by_value)]

use serde_json::Value;
use tauri::{AppHandle, Emitter, State};

use crate::diagnostics::{DiagnosticsService, LogEvent};
use crate::error::{Error, Result};
use crate::storage::Storage;

const SYSTEM: &str = include_str!("../../sim/system.json");

#[tauri::command]
pub fn settings_get(db: State<'_, Storage>) -> Result<Option<String>> {
    db.settings_load()
}

#[tauri::command]
pub fn settings_set(app: AppHandle, db: State<'_, Storage>, json: String) -> Result<()> {
    serde_json::from_str::<Value>(&json).map_err(|e| Error::Other(e.to_string()))?;
    db.settings_save(&json)?;
    // Other windows (payload, map, video) pick the change up.
    let _ = app.emit("settings-changed", json);
    Ok(())
}

/// Version and platform of this build; codecs, storage and controllers from
/// the simulator until the video and storage services report them.
#[tauri::command]
pub fn system_info() -> Result<Value> {
    let mut v: Value = serde_json::from_str(SYSTEM).map_err(|e| Error::Other(e.to_string()))?;
    v["version"] = Value::from(env!("CARGO_PKG_VERSION"));
    v["platform"] = Value::from(format!(
        "{} {}",
        std::env::consts::OS,
        std::env::consts::ARCH
    ));
    Ok(v)
}

/// Records a GCS-side event (a safety setting changed) in the session log.
#[tauri::command]
pub fn diagnostics_record(app: AppHandle, diag: State<'_, DiagnosticsService>, event: LogEvent) {
    diag.record(std::slice::from_ref(&event));
    let _ = app.emit("log-event", event);
}
