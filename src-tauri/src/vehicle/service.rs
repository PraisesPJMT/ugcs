//! Owns every connected vehicle and emits `telemetry` / `alerts` events to all
//! windows at 10 Hz.

use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use tauri::{AppHandle, Emitter};

use super::VehicleAdapter;
use super::sim::SimulatedVehicle;
use super::types::{
    Alert, Checklist, CommandKind, CommandResult, DiveLog, Mission, MissionItem, SessionEvent,
    Telemetry, VehicleInfo,
};
use crate::error::{Error, Result};

/// Payload of the `mission` event.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionEvent {
    pub vehicle_id: String,
    pub mission: Mission,
}

const TICK: Duration = Duration::from_millis(100);

#[derive(Clone)]
pub struct VehicleService {
    vehicles: Arc<Mutex<Vec<Box<dyn VehicleAdapter>>>>,
}

impl Default for VehicleService {
    fn default() -> Self {
        Self::new()
    }
}

impl VehicleService {
    pub fn new() -> Self {
        let sim: Box<dyn VehicleAdapter> = Box::new(SimulatedVehicle::rotorcraft());
        Self {
            vehicles: Arc::new(Mutex::new(vec![sim])),
        }
    }

    fn with<T>(&self, f: impl FnOnce(&mut Vec<Box<dyn VehicleAdapter>>) -> T) -> T {
        let mut g = self.vehicles.lock().unwrap_or_else(PoisonError::into_inner);
        f(&mut g)
    }

    fn with_vehicle<T>(
        &self,
        id: &str,
        f: impl FnOnce(&mut Box<dyn VehicleAdapter>) -> T,
    ) -> Result<T> {
        self.with(|vs| vs.iter_mut().find(|v| v.id() == id).map(f))
            .ok_or_else(|| Error::Other(format!("unknown vehicle {id}")))
    }

    pub fn list(&self) -> Vec<VehicleInfo> {
        self.with(|vs| vs.iter().map(|v| v.info()).collect())
    }

    pub fn mission(&self, id: &str) -> Result<Option<Mission>> {
        self.with_vehicle(id, |v| v.mission())
    }

    pub fn dive_log(&self, id: &str) -> Result<Option<DiveLog>> {
        self.with_vehicle(id, |v| v.dive_log())
    }

    pub fn alerts(&self) -> Vec<Alert> {
        self.with(|vs| vs.iter().flat_map(|v| v.alerts()).collect())
    }

    /// Latest telemetry sample of a vehicle.
    pub fn telemetry(&self, id: &str) -> Result<Telemetry> {
        self.with_vehicle(id, |v| v.telemetry())
    }

    /// Vehicle clock (epoch ms) of the latest telemetry sample.
    pub fn time(&self, id: &str) -> Result<f64> {
        self.with_vehicle(id, |v| v.telemetry().time)
    }

    pub fn checklist(&self, id: &str) -> Result<Option<Checklist>> {
        self.with_vehicle(id, |v| v.checklist())
    }

    pub fn events(&self) -> Vec<SessionEvent> {
        self.with(|vs| vs.iter().flat_map(|v| v.events()).collect())
    }

    pub fn acknowledge(&self, alert_id: &str) {
        self.with(|vs| vs.iter_mut().for_each(|v| v.acknowledge(alert_id)));
    }

    pub fn reconnect(&self, id: &str) -> Result<()> {
        self.with_vehicle(id, |v| v.reconnect())
    }

    pub fn command(&self, id: &str, cmd: CommandKind) -> Result<CommandResult> {
        self.with_vehicle(id, |v| v.command(cmd))
    }

    /// Installs an uploaded mission on the vehicle.
    pub fn load_mission(&self, id: &str, items: Vec<MissionItem>) -> Result<Mission> {
        self.with_vehicle(id, |v| v.load_mission(items))?
            .map_err(Error::Other)
    }

    /// Vehicles with their loaded mission (mission library).
    pub fn fleet(&self) -> Vec<(VehicleInfo, Mission)> {
        self.with(|vs| {
            vs.iter()
                .filter_map(|v| v.mission().map(|m| (v.info(), m)))
                .collect()
        })
    }

    /// Starts the 10 Hz simulation/telemetry loop on a background thread.
    pub fn start(&self, app: AppHandle) {
        let svc = self.clone();
        std::thread::spawn(move || {
            let mut n: u64 = 0;
            loop {
                std::thread::sleep(TICK);
                let (frames, missions) = svc.with(|vs| {
                    for v in vs.iter_mut() {
                        v.step(TICK.as_secs_f64());
                    }
                    let frames: Vec<_> = vs.iter().map(|v| v.telemetry()).collect();
                    let missions: Vec<_> = vs
                        .iter()
                        .filter_map(|v| v.mission().map(|m| (v.id().to_owned(), m)))
                        .collect();
                    (frames, missions)
                });
                for f in frames {
                    let _ = app.emit("telemetry", f);
                }
                n += 1;
                if n.is_multiple_of(10) {
                    let _ = app.emit("alerts", svc.alerts());
                    for (vehicle_id, mission) in missions {
                        let _ = app.emit(
                            "mission",
                            MissionEvent {
                                vehicle_id,
                                mission,
                            },
                        );
                    }
                }
            }
        });
    }
}
