//! Vehicle commands: list, mission, alerts, command dispatch.
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::{AppHandle, Emitter, State};

use crate::diagnostics::{DiagnosticsService, command_events};
use crate::error::Result;
use crate::vehicle::service::VehicleService;
use crate::vehicle::types::{
    Alert, Checklist, CommandKind, CommandResult, DiveLog, Mission, SessionEvent, VehicleInfo,
};

#[tauri::command]
pub fn vehicles_list(svc: State<'_, VehicleService>) -> Vec<VehicleInfo> {
    svc.list()
}

#[tauri::command]
pub fn mission_get(svc: State<'_, VehicleService>, vehicle_id: &str) -> Result<Option<Mission>> {
    svc.mission(vehicle_id)
}

#[tauri::command]
pub fn alerts_list(svc: State<'_, VehicleService>) -> Vec<Alert> {
    svc.alerts()
}

#[tauri::command]
pub fn checklist_get(
    svc: State<'_, VehicleService>,
    vehicle_id: &str,
) -> Result<Option<Checklist>> {
    svc.checklist(vehicle_id)
}

#[tauri::command]
pub fn events_list(svc: State<'_, VehicleService>) -> Vec<SessionEvent> {
    svc.events()
}

#[tauri::command]
pub fn alert_acknowledge(svc: State<'_, VehicleService>, alert_id: &str) {
    svc.acknowledge(alert_id);
}

/// Sends a command, waits for the vehicle's acknowledgement (off the main
/// thread) and records both in the diagnostics event log (DIA-06).
#[tauri::command]
pub async fn vehicle_command(
    app: AppHandle,
    svc: State<'_, VehicleService>,
    diag: State<'_, DiagnosticsService>,
    vehicle_id: String,
    command: CommandKind,
    arg: Option<String>,
) -> Result<CommandResult> {
    let vehicle_id = vehicle_id.as_str();
    let sent_at = svc.time(vehicle_id)?;
    let started = std::time::Instant::now();
    let runner = svc.inner().clone();
    let id = vehicle_id.to_owned();
    let result = tauri::async_runtime::spawn_blocking(move || runner.command(&id, command, arg))
        .await
        .map_err(|e| crate::error::Error::Other(e.to_string()))??;
    let ack_ms = u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX);
    let name = svc
        .list()
        .into_iter()
        .find(|v| v.id == vehicle_id)
        .map_or_else(|| vehicle_id.to_owned(), |v| v.name);
    let events = command_events(vehicle_id, &name, &result, sent_at, ack_ms);
    diag.record(&events);
    for e in events {
        let _ = app.emit("log-event", e);
    }
    Ok(result)
}

#[tauri::command]
pub fn dive_log_get(svc: State<'_, VehicleService>, vehicle_id: &str) -> Result<Option<DiveLog>> {
    svc.dive_log(vehicle_id)
}

#[tauri::command]
pub fn vehicle_reconnect(svc: State<'_, VehicleService>, vehicle_id: &str) -> Result<()> {
    svc.reconnect(vehicle_id)
}
