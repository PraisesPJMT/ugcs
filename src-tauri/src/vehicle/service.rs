//! Owns every connected vehicle and emits `telemetry` / `alerts` events to all
//! windows at 10 Hz, and `vehicles` whenever the fleet changes.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, OnceLock, PoisonError};
use std::time::Duration;

use tauri::{AppHandle, Emitter};

use super::types::{
    Alert, Checklist, CommandKind, CommandResult, DiveLog, Mission, MissionItem, SessionEvent,
    Telemetry, VehicleInfo,
};
use super::{Job, ParamWrites, UploadJob, VehicleAdapter};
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
    app: Arc<OnceLock<AppHandle>>,
}

impl Default for VehicleService {
    fn default() -> Self {
        Self::new()
    }
}

impl VehicleService {
    /// No vehicles until a link hears one or the operator starts the simulator.
    pub fn new() -> Self {
        Self {
            vehicles: Arc::new(Mutex::new(Vec::new())),
            app: Arc::new(OnceLock::new()),
        }
    }

    /// Tells every window the fleet changed.
    pub fn notify(&self) {
        if let Some(app) = self.app.get() {
            let _ = app.emit("vehicles", self.list());
        }
    }

    pub fn emit_mission(&self, vehicle_id: &str, mission: Mission) {
        if let Some(app) = self.app.get() {
            let _ = app.emit(
                "mission",
                MissionEvent {
                    vehicle_id: vehicle_id.to_owned(),
                    mission,
                },
            );
        }
    }

    /// Adds a vehicle (replacing one with the same id).
    pub fn add(&self, v: Box<dyn VehicleAdapter>) {
        self.with(|vs| {
            vs.retain(|x| x.id() != v.id());
            vs.push(v);
        });
        self.notify();
    }

    pub fn remove(&self, id: &str) {
        self.with(|vs| vs.retain(|v| v.id() != id));
        self.notify();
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

    /// Sends a command and waits for the vehicle's answer (outside the fleet lock).
    pub fn command(
        &self,
        id: &str,
        cmd: CommandKind,
        arg: Option<String>,
    ) -> Result<CommandResult> {
        let job = self.with_vehicle(id, |v| v.command_job(cmd, arg))?;
        Ok(job())
    }

    pub fn upload_job(&self, id: &str, items: Vec<MissionItem>) -> Result<Option<UploadJob>> {
        self.with_vehicle(id, |v| v.upload_job(items))
    }

    pub fn params(&self, id: &str) -> Option<Vec<(String, f64)>> {
        self.with_vehicle(id, |v| v.params()).ok().flatten()
    }

    pub fn param_write_job(
        &self,
        id: &str,
        values: BTreeMap<String, f64>,
    ) -> Option<Job<ParamWrites>> {
        self.with_vehicle(id, |v| v.param_write_job(values))
            .ok()
            .flatten()
    }

    pub fn reboot(&self, id: &str) -> Result<()> {
        let job = self
            .with_vehicle(id, |v| v.reboot_job())?
            .ok_or_else(|| Error::Other("This vehicle cannot be rebooted from UGCS".into()))?;
        job().map_err(Error::Other)
    }

    pub fn is_simulated(&self, id: &str) -> bool {
        self.with_vehicle(id, |v| v.is_simulated()).unwrap_or(true)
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
        let _ = self.app.set(app.clone());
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
