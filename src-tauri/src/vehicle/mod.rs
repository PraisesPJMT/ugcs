//! Vehicle adapters. `SimulatedVehicle` drives every screen until the
//! ArduPilot/PX4 adapters exist.

/// A connection to one vehicle, whatever its protocol.
pub trait VehicleAdapter: Send + Sync {
    /// Stable identifier used across windows and storage.
    fn id(&self) -> &str;
}
