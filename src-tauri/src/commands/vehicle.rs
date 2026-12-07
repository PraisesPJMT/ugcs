//! Vehicle commands: list, mission, alerts, command dispatch.
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::State;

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

#[tauri::command]
pub fn vehicle_command(
    svc: State<'_, VehicleService>,
    vehicle_id: &str,
    command: CommandKind,
    arg: Option<String>,
) -> Result<CommandResult> {
    let _ = arg;
    svc.command(vehicle_id, command)
}

#[tauri::command]
pub fn dive_log_get(svc: State<'_, VehicleService>, vehicle_id: &str) -> Result<Option<DiveLog>> {
    svc.dive_log(vehicle_id)
}

#[tauri::command]
pub fn vehicle_reconnect(svc: State<'_, VehicleService>, vehicle_id: &str) -> Result<()> {
    svc.reconnect(vehicle_id)
}
