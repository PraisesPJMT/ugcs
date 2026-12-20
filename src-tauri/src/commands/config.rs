//! Configure commands (CFG-01/02/05/07): parameters, draft, setup, calibration.
// Tauri injects `State` and `AppHandle` by value.
#![allow(clippy::needless_pass_by_value)]

use std::collections::BTreeMap;

use tauri::{AppHandle, State};

use crate::config::{
    CONFIGURABLE, ConfigService, Param, VehicleSetup, WriteResult, describe, seed_draft,
    write_results,
};
use crate::error::{Error, Result};
use crate::storage::Storage;
use crate::vehicle::service::VehicleService;

fn now(vehicles: &VehicleService, id: &str) -> f64 {
    vehicles.time(id).unwrap_or(0.0)
}

/// Simulated parameters, or the ones read from a real vehicle.
#[tauri::command]
pub fn config_params(
    cfg: State<'_, ConfigService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: &str,
) -> Option<Vec<Param>> {
    if vehicles.is_simulated(vehicle_id) {
        cfg.params(vehicle_id)
    } else {
        vehicles.params(vehicle_id).map(describe)
    }
}

fn simulator_only(vehicles: &VehicleService, vehicle_id: &str) -> Result<()> {
    if vehicles.is_simulated(vehicle_id) {
        Ok(())
    } else {
        Err(Error::Other(
            "Compass calibration runs from the simulator only in this version".into(),
        ))
    }
}

/// The saved draft, or the simulator's seeded edits on first run.
#[tauri::command]
pub fn config_draft_get(db: State<'_, Storage>, vehicle_id: &str) -> Result<BTreeMap<String, f64>> {
    Ok(db.param_draft_load(vehicle_id)?.unwrap_or_else(|| {
        if vehicle_id == CONFIGURABLE {
            seed_draft()
        } else {
            BTreeMap::new()
        }
    }))
}

#[tauri::command]
pub fn config_draft_save(
    db: State<'_, Storage>,
    vehicle_id: &str,
    draft: BTreeMap<String, f64>,
) -> Result<()> {
    db.param_draft_save(vehicle_id, &draft)
}

/// Parameters read back plus the result of each write.
#[derive(serde::Serialize)]
pub struct WriteOutcome {
    params: Vec<Param>,
    results: Vec<WriteResult>,
}

/// Writes each value and waits for the vehicle to echo it (off the main thread).
#[tauri::command]
pub async fn config_params_write(
    cfg: State<'_, ConfigService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: String,
    values: BTreeMap<String, f64>,
) -> Result<WriteOutcome> {
    let vehicle_id = vehicle_id.as_str();
    if let Some(job) = vehicles.param_write_job(vehicle_id, values.clone()) {
        let writes = tauri::async_runtime::spawn_blocking(job)
            .await
            .map_err(|e| Error::Other(e.to_string()))?;
        let results = writes
            .into_iter()
            .map(|(name, value, r)| WriteResult {
                name,
                value,
                ok: r.is_ok(),
                reason: r.err(),
                code: None,
            })
            .collect();
        return Ok(WriteOutcome {
            params: vehicles
                .params(vehicle_id)
                .map(describe)
                .unwrap_or_default(),
            results,
        });
    }
    // Each PARAM_SET is acknowledged in turn; the simulator answers at once.
    std::thread::sleep(std::time::Duration::from_millis(300));
    let armed = vehicles.telemetry(vehicle_id).is_ok_and(|t| t.armed);
    let results = write_results(&values, armed);
    let accepted: BTreeMap<String, f64> = results
        .iter()
        .filter(|r| r.ok)
        .map(|r| (r.name.clone(), r.value))
        .collect();
    Ok(WriteOutcome {
        params: cfg.write(vehicle_id, &accepted),
        results,
    })
}

#[tauri::command]
pub fn config_setup(
    cfg: State<'_, ConfigService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: &str,
) -> Option<VehicleSetup> {
    cfg.setup(vehicle_id, now(&vehicles, vehicle_id))
}

#[tauri::command]
pub fn config_calibration_start(
    app: AppHandle,
    cfg: State<'_, ConfigService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: String,
) -> Result<()> {
    simulator_only(&vehicles, &vehicle_id)?;
    cfg.start_calibration(app, vehicle_id);
    Ok(())
}

#[tauri::command]
pub fn config_calibration_cancel(app: AppHandle, cfg: State<'_, ConfigService>, vehicle_id: &str) {
    cfg.cancel_calibration(&app, vehicle_id);
}

#[tauri::command]
pub fn config_calibration_accept(
    cfg: State<'_, ConfigService>,
    vehicles: State<'_, VehicleService>,
    vehicle_id: &str,
) -> Result<VehicleSetup> {
    simulator_only(&vehicles, vehicle_id)?;
    cfg.accept_calibration(vehicle_id, now(&vehicles, vehicle_id))
        .ok_or_else(|| Error::Other(format!("{vehicle_id} cannot be calibrated")))
}

/// `MAV_CMD_PREFLIGHT_REBOOT_SHUTDOWN` (refused by the autopilot while armed).
#[tauri::command]
pub async fn config_reboot(vehicles: State<'_, VehicleService>, vehicle_id: String) -> Result<()> {
    if vehicles.is_simulated(&vehicle_id) {
        // The simulated autopilot is back in 0.6 s.
        std::thread::sleep(std::time::Duration::from_millis(600));
        return Ok(());
    }
    let svc = vehicles.inner().clone();
    tauri::async_runtime::spawn_blocking(move || svc.reboot(&vehicle_id))
        .await
        .map_err(|e| Error::Other(e.to_string()))?
}
