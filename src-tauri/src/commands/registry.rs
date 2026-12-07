//! Registry commands (VEH-01/02/03/04/07): records, links, discovery, devices.
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::State;

use crate::error::{Error, Result};
use crate::registry::{
    DeviceInfo, DiscoveredSystem, LinkConfig, LinkInfo, LinkTestResult, RegistryService,
    VehicleRecord, data,
};
use crate::vehicle::service::VehicleService;

#[tauri::command]
pub fn registry_records(vehicles: State<'_, VehicleService>) -> Vec<VehicleRecord> {
    let fleet = vehicles.list();
    let now = fleet
        .first()
        .and_then(|v| vehicles.time(&v.id).ok())
        .unwrap_or(0.0);
    data::records(&fleet, now)
}

#[tauri::command]
pub fn registry_links(reg: State<'_, RegistryService>) -> Vec<LinkInfo> {
    reg.links()
}

#[tauri::command]
pub fn registry_link_auto_connect(
    reg: State<'_, RegistryService>,
    link_id: &str,
    on: bool,
) -> Vec<LinkInfo> {
    reg.set_auto_connect(link_id, on)
}

#[tauri::command]
pub fn registry_link_test(reg: State<'_, RegistryService>, config: LinkConfig) -> LinkTestResult {
    // A real test listens for up to 5 s; the simulator answers after a short delay.
    std::thread::sleep(std::time::Duration::from_millis(400));
    reg.test_link(&config)
}

#[tauri::command]
pub fn registry_link_save(reg: State<'_, RegistryService>, config: LinkConfig) -> Vec<LinkInfo> {
    reg.save_link(&config)
}

#[tauri::command]
pub fn registry_discovery(
    reg: State<'_, RegistryService>,
    vehicles: State<'_, VehicleService>,
) -> Vec<DiscoveredSystem> {
    reg.discovery(&vehicles.list())
}

#[tauri::command]
pub fn registry_discovery_ignore(
    reg: State<'_, RegistryService>,
    vehicles: State<'_, VehicleService>,
    id: &str,
) -> Vec<DiscoveredSystem> {
    reg.ignore(id, &vehicles.list())
}

#[tauri::command]
pub fn registry_devices(reg: State<'_, RegistryService>) -> Vec<DeviceInfo> {
    reg.devices()
}

#[tauri::command]
pub fn registry_device_reconnect(reg: State<'_, RegistryService>, id: &str) -> Result<DeviceInfo> {
    reg.reconnect_device(id)
        .ok_or_else(|| Error::Other(format!("unknown device {id}")))
}

#[tauri::command]
pub fn registry_link_connect(
    reg: State<'_, RegistryService>,
    link_id: &str,
    on: bool,
) -> Vec<LinkInfo> {
    reg.set_link_connected(link_id, on)
}

#[tauri::command]
pub fn registry_link_remove(reg: State<'_, RegistryService>, link_id: &str) -> Vec<LinkInfo> {
    reg.remove_link(link_id)
}
