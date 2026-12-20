//! Plan commands (MIS-01…08): drafts, upload, mission library.
// Tauri injects `State` and `AppHandle` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::{AppHandle, State};

use crate::error::Result;
use crate::plan::service::PlanService;
use crate::plan::{FleetMission, LibraryEntry, MissionDraft, library, simulated_draft};
use crate::storage::Storage;
use crate::vehicle::service::VehicleService;
use crate::vehicle::types::MissionItem;

/// The draft for a vehicle: in memory, else the saved copy, else one made
/// from the vehicle's mission. `None` for vehicles without missions.
#[tauri::command]
pub fn mission_draft_get(
    plan: State<'_, PlanService>,
    db: State<'_, Storage>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: &str,
) -> Result<Option<MissionDraft>> {
    if let Some(d) = plan.cached(vehicle_id) {
        return Ok(Some(d));
    }
    let Some(mission) = vehicles.mission(vehicle_id)? else {
        return Ok(None);
    };
    let mut d = match db.draft_load(vehicle_id)? {
        Some(d) => d,
        None => simulated_draft(
            vehicle_id,
            &mission,
            vehicles.time(vehicle_id)? - 4.0 * 60_000.0,
        ),
    };
    d.uploaded = mission.items;
    if !vehicles.is_simulated(vehicle_id)
        && let Ok(t) = vehicles.telemetry(vehicle_id)
    {
        // Relative altitudes are above the vehicle's home, not the sample field.
        d.home_amsl = t.alt_amsl - t.alt_rel.unwrap_or(0.0);
    }
    plan.put(d.clone());
    Ok(Some(d))
}

/// Saves locally (never touches the vehicle); returns the stored copy.
#[tauri::command]
pub fn mission_draft_save(
    plan: State<'_, PlanService>,
    db: State<'_, Storage>,
    vehicles: State<'_, VehicleService>,
    mut draft: MissionDraft,
) -> Result<MissionDraft> {
    draft.saved_at = vehicles.time(&draft.vehicle_id)?;
    db.draft_save(&draft)?;
    plan.put(draft.clone());
    Ok(draft)
}

#[tauri::command]
pub fn mission_upload(
    app: AppHandle,
    plan: State<'_, PlanService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: String,
    items: Vec<MissionItem>,
) -> Result<()> {
    vehicles.mission(&vehicle_id)?;
    plan.upload(app, vehicles.inner().clone(), vehicle_id, items);
    Ok(())
}

#[tauri::command]
pub fn mission_transfer_cancel(
    app: AppHandle,
    plan: State<'_, PlanService>,
    vehicle_id: &str,
) -> Result<()> {
    plan.cancel(&app, vehicle_id)
}

#[tauri::command]
pub fn mission_library(
    plan: State<'_, PlanService>,
    vehicles: State<'_, VehicleService>,
) -> Vec<LibraryEntry> {
    let fleet = vehicles.fleet();
    let now = fleet
        .first()
        .and_then(|(v, _)| vehicles.time(&v.id).ok())
        .unwrap_or(0.0);
    let rows: Vec<FleetMission<'_>> = fleet
        .iter()
        .map(|(v, m)| FleetMission {
            vehicle: v,
            mission: m,
            modified: plan.cached(&v.id).is_some_and(|d| d.items != m.items),
        })
        .collect();
    library(&rows, now)
}
