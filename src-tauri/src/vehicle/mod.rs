//! Vehicle adapters. `SimulatedVehicle` drives every screen until the
//! ArduPilot/PX4 adapters exist; `VehicleService` owns them and the tick loop.

pub mod geo;
pub mod service;
pub mod sim;
pub mod types;

use types::{
    Alert, Checklist, CommandKind, CommandResult, DiveLog, Mission, MissionItem, SessionEvent,
    Telemetry, VehicleInfo,
};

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
}
