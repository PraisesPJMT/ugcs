//! Vehicle registry (VEH-01/02/04/07): what UGCS knows about each vehicle,
//! the links it listens on, the systems heard on them and attached devices.
//! Mirrors `src/services/sim/registry.ts`; records and discovery follow the
//! vehicles `VehicleService` actually runs.

pub mod data;

use std::sync::{Mutex, PoisonError};

use serde::{Deserialize, Serialize};

use crate::vehicle::types::{VehicleCategory, VehicleInfo};

#[derive(Debug, Clone, Serialize)]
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
}

impl LinkKind {
    fn scheme(self) -> &'static str {
        match self {
            Self::Udp => "udp",
            Self::Tcp => "tcp",
            Self::Serial => "serial",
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

/// Link editor form (VEH-03).
#[derive(Debug, Clone, Deserialize)]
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

/// Mutable registry state behind the Tauri commands.
pub struct RegistryService {
    links: Mutex<Vec<LinkInfo>>,
    discovery: Mutex<Option<Vec<DiscoveredSystem>>>,
    devices: Mutex<Vec<DeviceInfo>>,
}

impl Default for RegistryService {
    fn default() -> Self {
        Self {
            links: Mutex::new(data::links()),
            discovery: Mutex::new(None),
            devices: Mutex::new(data::devices()),
        }
    }
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl RegistryService {
    pub fn links(&self) -> Vec<LinkInfo> {
        lock(&self.links).clone()
    }

    pub fn set_auto_connect(&self, link_id: &str, on: bool) -> Vec<LinkInfo> {
        let mut links = lock(&self.links);
        if let Some(l) = links.iter_mut().find(|l| l.id == link_id) {
            l.auto_connect = on;
        }
        links.clone()
    }

    /// Simulated test: a port another link already listens on cannot be opened twice.
    pub fn test_link(&self, c: &LinkConfig) -> LinkTestResult {
        let links = lock(&self.links);
        let clash = c.port.and_then(|port| {
            links.iter().find(|l| {
                Some(&l.id) != c.id.as_ref()
                    && l.kind == c.kind
                    && l.address.ends_with(&format!(":{port}"))
            })
        });
        match (clash, c.port) {
            (Some(l), Some(port)) => LinkTestResult {
                ok: false,
                text: format!("Port {port} is already used by {}", l.name),
            },
            _ => LinkTestResult {
                ok: true,
                text: "Heartbeat from SYS 1 in 0.4 s".into(),
            },
        }
    }

    /// Opens (connected) or closes (standby) a link; closed links carry no traffic.
    pub fn set_link_connected(&self, link_id: &str, on: bool) -> Vec<LinkInfo> {
        let mut links = lock(&self.links);
        if let Some(l) = links.iter_mut().find(|l| l.id == link_id) {
            if on {
                l.status = LinkStatus::Connected;
            } else {
                l.status = LinkStatus::Standby;
                l.latency_ms = None;
                l.msg_per_s = None;
                l.vehicles = 0;
            }
        }
        links.clone()
    }

    pub fn remove_link(&self, link_id: &str) -> Vec<LinkInfo> {
        let mut links = lock(&self.links);
        links.retain(|l| l.id != link_id);
        links.clone()
    }

    pub fn save_link(&self, c: &LinkConfig) -> Vec<LinkInfo> {
        let mut links = lock(&self.links);
        if let Some(id) = &c.id {
            if let Some(l) = links.iter_mut().find(|l| &l.id == id) {
                let next = data::link_from_config(c, id);
                l.name = next.name;
                l.short = next.short;
                l.detail = next.detail;
                l.kind = next.kind;
                l.address = next.address;
                l.auto_connect = next.auto_connect;
            }
        } else {
            let base = format!(
                "{}-{}",
                c.kind.scheme(),
                c.port.map_or_else(
                    || c.address
                        .chars()
                        .filter(char::is_ascii_alphanumeric)
                        .collect(),
                    |p| p.to_string()
                )
            );
            let mut id = base.clone();
            let mut n = 2;
            while links.iter().any(|l| l.id == id) {
                id = format!("{base}-{n}");
                n += 1;
            }
            links.push(data::link_from_config(c, &id));
        }
        links.clone()
    }

    /// Systems heard on the links: the fleet plus one unidentified system.
    pub fn discovery(&self, fleet: &[VehicleInfo]) -> Vec<DiscoveredSystem> {
        lock(&self.discovery)
            .get_or_insert_with(|| data::discovery(fleet))
            .clone()
    }

    pub fn ignore(&self, id: &str, fleet: &[VehicleInfo]) -> Vec<DiscoveredSystem> {
        let mut d = lock(&self.discovery);
        let list = d.get_or_insert_with(|| data::discovery(fleet));
        list.retain(|s| s.id != id);
        list.clone()
    }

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
    use crate::vehicle::VehicleAdapter;
    use crate::vehicle::sim::SimulatedVehicle;

    fn udp(port: u16) -> LinkConfig {
        LinkConfig {
            id: None,
            kind: LinkKind::Udp,
            name: format!("UDP {port}"),
            address: "0.0.0.0".into(),
            port: Some(port),
            baud: None,
            protocol: LinkProtocol::Mavlink2,
            auto_connect: true,
            forward: false,
        }
    }

    #[test]
    fn new_link_gets_a_unique_id_and_a_taken_port_fails_the_test() {
        let r = RegistryService::default();
        let n = r.links().len();
        let links = r.save_link(&udp(14552));
        assert_eq!(links.len(), n + 1);
        assert_eq!(links.last().unwrap().address, "udp://0.0.0.0:14552");
        assert!(!r.test_link(&udp(14550)).ok);
        assert!(r.test_link(&udp(14553)).ok);
    }

    #[test]
    fn disconnect_and_remove_links() {
        let r = RegistryService::default();
        let links = r.set_link_connected("udp-14550", false);
        let l = links.iter().find(|l| l.id == "udp-14550").unwrap();
        assert_eq!(l.status, LinkStatus::Standby);
        assert!(l.msg_per_s.is_none());
        let n = links.len();
        assert_eq!(r.remove_link("udp-14550").len(), n - 1);
    }

    #[test]
    fn auto_connect_and_reconnect_update_state() {
        let r = RegistryService::default();
        let links = r.set_auto_connect("serial-sik", true);
        assert!(
            links
                .iter()
                .find(|l| l.id == "serial-sik")
                .unwrap()
                .auto_connect
        );
        let d = r.reconnect_device("thermal").unwrap();
        assert_eq!(d.state, DeviceState::Available);
        assert!(d.advice.is_none());
    }

    #[test]
    fn discovery_lists_the_fleet_and_ignore_removes_a_system() {
        let r = RegistryService::default();
        let fleet = vec![SimulatedVehicle::rotorcraft().info()];
        let d = r.discovery(&fleet);
        assert_eq!(d.len(), 2);
        assert_eq!(d[0].vehicle_id.as_deref(), Some(fleet[0].id.as_str()));
        let after = r.ignore("sys-7", &fleet);
        assert_eq!(after.len(), 1);
        let json = serde_json::to_value(&after[0]).unwrap();
        assert_eq!(json["status"], "known");
        assert_eq!(json["mavType"], 2);
    }
}
