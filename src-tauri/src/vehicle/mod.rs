//! Vehicle adapters: `SimulatedVehicle` (started by the operator) and the
//! MAVLink adapter in `crate::link`. `VehicleService` owns them and the tick loop.

pub mod geo;
pub mod service;
pub mod sim;
pub mod types;

use std::collections::BTreeMap;

use types::{
    Alert, Checklist, CommandKind, CommandResult, DiveLog, Mission, MissionItem, SessionEvent,
    Telemetry, VehicleInfo,
};

/// Work that waits on the vehicle; runs outside the fleet lock.
pub type Job<T> = Box<dyn FnOnce() -> T + Send>;
/// A mission upload reporting `(done, total)`; returns the mission as stored.
pub type UploadJob = Box<dyn FnOnce(&dyn Fn(u32, u32)) -> Result<Mission, String> + Send>;
/// Each written parameter: name, requested value, value read back or why not.
pub type ParamWrites = Vec<(String, f64, Result<f64, String>)>;

/// A connection to one vehicle, whatever its protocol.
pub trait VehicleAdapter: Send {
    /// Stable identifier used across windows and storage.
    fn id(&self) -> &str;
    fn info(&self) -> VehicleInfo;
    fn mission(&self) -> Option<Mission>;
    /// Dive log for vehicles without a global mission (ROV).
    fn dive_log(&self) -> Option<DiveLog> {
        None
    }
    fn alerts(&self) -> Vec<Alert>;
    /// Pre-operation checklist while the vehicle is disarmed on the ground.
    fn checklist(&self) -> Option<Checklist> {
        None
    }
    /// Non-alert session events, newest first (alert centre log).
    fn events(&self) -> Vec<SessionEvent> {
        Vec::new()
    }
    fn acknowledge(&mut self, alert_id: &str);
    /// Re-opens the link after a loss (link manager "Reconnect").
    fn reconnect(&mut self) {}
    /// Advances simulated/estimated state by `dt` seconds.
    fn step(&mut self, dt: f64);
    fn telemetry(&self) -> Telemetry;
    fn command(&mut self, cmd: CommandKind) -> CommandResult;
    /// Replaces the stored mission after a completed upload (MIS-04). The
    /// vehicle continues from its current item number.
    fn load_mission(&mut self, items: Vec<MissionItem>) -> Result<Mission, String> {
        let _ = items;
        Err(format!("{} does not accept missions", self.info().name))
    }
    /// A command that has to wait for the vehicle. By default it completes at once.
    fn command_job(&mut self, cmd: CommandKind, arg: Option<String>) -> Job<CommandResult> {
        let _ = arg;
        let r = self.command(cmd);
        Box::new(move || r)
    }
    /// A real mission transfer; `None` uses the simulated upload.
    fn upload_job(&mut self, items: Vec<MissionItem>) -> Option<UploadJob> {
        let _ = items;
        None
    }
    /// Parameters read from the vehicle (name, value); `None` when not (yet) read.
    fn params(&self) -> Option<Vec<(String, f64)>> {
        None
    }
    fn param_write_job(&mut self, values: BTreeMap<String, f64>) -> Option<Job<ParamWrites>> {
        let _ = values;
        None
    }
    fn is_simulated(&self) -> bool {
        true
    }
    /// Reboots the autopilot; `None` when the adapter cannot.
    fn reboot_job(&mut self) -> Option<Job<Result<(), String>>> {
        None
    }
}
