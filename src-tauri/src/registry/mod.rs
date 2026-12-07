//! Vehicle registry (VEH-01/02/04/07): what UGCS knows about each vehicle,
//! the links it listens on, the systems heard on them and attached devices.
//! Links, discovery and records live in `crate::link::LinkManager`; this
//! module holds the wire types and the simulator's devices.

pub mod data;

use std::sync::{Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::vehicle::types::VehicleCategory;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleRecord {
    pub vehicle_id: String,
    pub name: String,
    pub category: VehicleCategory,
    pub firmware: String,
    pub sys_id: Option<u8>,
    pub link_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub connected: bool,
    pub last_seen: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mission_name: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LinkKind {
    Udp,
    Tcp,
    Serial,
    /// The built-in simulator (started from Welcome or Links).
    Sim,
}

impl LinkKind {
    pub fn scheme(self) -> &'static str {
        match self {
            Self::Udp => "udp",
            Self::Tcp => "tcp",
            Self::Serial => "serial",
            Self::Sim => "sim",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum LinkStatus {
    Connected,
    Standby,
    NoData,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkInfo {
    pub id: String,
    pub name: String,
    pub short: String,
    pub detail: String,
    pub kind: LinkKind,
    pub address: String,
    pub status: LinkStatus,
    pub latency_ms: Option<f64>,
    pub msg_per_s: Option<f64>,
    pub vehicles: u32,
    pub idle_s: Option<f64>,
    pub auto_connect: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LinkProtocol {
    Mavlink2,
    Mavlink1,
    Mavlink2Only,
}

/// Link editor form (VEH-03); also how links are saved.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkConfig {
    pub id: Option<String>,
    pub kind: LinkKind,
    pub name: String,
    pub address: String,
    pub port: Option<u16>,
    pub baud: Option<u32>,
    pub protocol: LinkProtocol,
    pub auto_connect: bool,
    pub forward: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct LinkTestResult {
    pub ok: bool,
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum DiscoveryStatus {
    Known,
    New,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Component {
    pub name: String,
    pub comp_id: u8,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredSystem {
    pub id: String,
    pub name: String,
    /// A `VehicleCategory` value or "generic".
    pub category: String,
    pub description: String,
    pub sys_id: u8,
    pub mav_type: u8,
    pub link: String,
    pub status: DiscoveryStatus,
    pub vehicle_id: Option<String>,
    pub components: Vec<Component>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum DeviceType {
    Camera,
    Gimbal,
    Payload,
    Sensor,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum DeviceState {
    Available,
    Degraded,
    Stale,
    Lost,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum MetricLevel {
    Nominal,
    Caution,
    Warning,
}

#[derive(Debug, Clone, Serialize)]
pub struct DeviceMetric {
    pub id: String,
    pub icon: String,
    pub label: String,
    pub meta: String,
    pub value: String,
    pub unit: String,
    pub level: MetricLevel,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bar: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub id: String,
    pub name: String,
    pub model: String,
    pub icon: String,
    #[serde(rename = "type")]
    pub kind: DeviceType,
    pub source: String,
    pub capabilities: Vec<String>,
    pub state: DeviceState,
    pub plugin: bool,
    pub vehicle_id: Option<String>,
    pub metrics: Vec<DeviceMetric>,
    pub details: Vec<(String, String)>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub advice: Option<String>,
}

/// The simulator's devices (camera, gimbal…) and their reconnect state.
pub struct RegistryService {
    devices: Mutex<Vec<DeviceInfo>>,
}

impl Default for RegistryService {
    fn default() -> Self {
        Self {
            devices: Mutex::new(data::devices()),
        }
    }
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl RegistryService {
    pub fn devices(&self) -> Vec<DeviceInfo> {
        lock(&self.devices).clone()
    }

    /// Re-opens a device's stream; a reconnected device runs at its expected rate.
    pub fn reconnect_device(&self, id: &str) -> Option<DeviceInfo> {
        let mut devices = lock(&self.devices);
        let d = devices.iter_mut().find(|d| d.id == id)?;
        if d.state != DeviceState::Available {
            d.state = DeviceState::Available;
            d.advice = None;
            for m in &mut d.metrics {
                if m.id == "fps" {
                    m.value = "30".into();
                    m.bar = Some(1.0);
                }
                m.level = MetricLevel::Nominal;
            }
        }
        Some(d.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconnect_restores_a_degraded_device() {
        let r = RegistryService::default();
        let d = r.reconnect_device("thermal").unwrap();
        assert_eq!(d.state, DeviceState::Available);
        assert!(d.advice.is_none());
    }

    #[test]
    fn simulated_discovery_lists_the_fleet() {
        use crate::vehicle::VehicleAdapter;
        let fleet = vec![crate::vehicle::sim::SimulatedVehicle::rotorcraft().info()];
        let d = data::discovery(&fleet);
        assert_eq!(d[0].vehicle_id.as_deref(), Some(fleet[0].id.as_str()));
        let json = serde_json::to_value(&d[0]).unwrap();
        assert_eq!(json["mavType"], 2);
    }
}
