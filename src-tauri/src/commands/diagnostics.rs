//! Diagnostics commands (DIA-01/06): health snapshot and event log.
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::State;

use crate::diagnostics::{DiagnosticsService, DiagnosticsSnapshot, LogEvent, history, snapshot};
use crate::error::Result;
use crate::vehicle::service::VehicleService;

#[tauri::command]
pub fn diagnostics_snapshot(
    vehicles: State<'_, VehicleService>,
    vehicle_id: &str,
) -> Result<DiagnosticsSnapshot> {
    let t = vehicles.telemetry(vehicle_id)?;
    Ok(snapshot(vehicle_id, t.time, Some(&t)))
}

/// Commands recorded this session, then the simulated history; newest first.
#[tauri::command]
pub fn diagnostics_log(
    diag: State<'_, DiagnosticsService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: &str,
) -> Result<Vec<LogEvent>> {
    let now = vehicles.time(vehicle_id)?;
    let mut log = diag.log(vehicle_id);
    if vehicle_id == crate::config::CONFIGURABLE {
        log.extend(history(vehicle_id, now));
    }
    Ok(log)
}
