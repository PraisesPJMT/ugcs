//! Registry commands (VEH-01/02/03/04/07): records, links, discovery, devices,
//! and the simulator link.
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::State;

use crate::error::{Error, Result};
use crate::link::{LinkManager, transport};
use crate::registry::{
    DeviceInfo, DiscoveredSystem, LinkConfig, LinkInfo, LinkTestResult, RegistryService,
    VehicleRecord,
};

#[tauri::command]
pub fn registry_records(links: State<'_, LinkManager>) -> Vec<VehicleRecord> {
    links.records()
}

#[tauri::command]
pub fn registry_links(links: State<'_, LinkManager>) -> Vec<LinkInfo> {
    links.links()
}

#[tauri::command]
pub fn registry_link_auto_connect(
    links: State<'_, LinkManager>,
    link_id: &str,
    on: bool,
) -> Vec<LinkInfo> {
    links.set_auto_connect(link_id, on)
}

/// Listens up to 3 s for a heartbeat; runs off the main thread.
#[tauri::command]
pub async fn registry_link_test(
    links: State<'_, LinkManager>,
    config: LinkConfig,
) -> Result<LinkTestResult> {
    let links = links.inner().clone();
    tauri::async_runtime::spawn_blocking(move || links.test_link(&config))
        .await
        .map_err(|e| Error::Other(e.to_string()))
}

#[tauri::command]
pub fn registry_link_save(links: State<'_, LinkManager>, config: LinkConfig) -> Vec<LinkInfo> {
    links.save_link(&config)
}

#[tauri::command]
pub fn registry_link_connect(
    links: State<'_, LinkManager>,
    link_id: &str,
    on: bool,
) -> Vec<LinkInfo> {
    links.set_link_connected(link_id, on)
}

#[tauri::command]
pub fn registry_link_remove(links: State<'_, LinkManager>, link_id: &str) -> Vec<LinkInfo> {
    links.remove_link(link_id)
}

#[tauri::command]
pub fn registry_discovery(links: State<'_, LinkManager>) -> Vec<DiscoveredSystem> {
    links.discovery()
}

#[tauri::command]
pub fn registry_discovery_ignore(links: State<'_, LinkManager>, id: &str) -> Vec<DiscoveredSystem> {
    links.ignore(id)
}

/// Devices of the running vehicles (the simulator's camera, gimbal…).
#[tauri::command]
pub fn registry_devices(
    reg: State<'_, RegistryService>,
    links: State<'_, LinkManager>,
) -> Vec<DeviceInfo> {
    if links.sim_running() {
        reg.devices()
    } else {
        Vec::new()
    }
}

#[tauri::command]
pub fn registry_device_reconnect(reg: State<'_, RegistryService>, id: &str) -> Result<DeviceInfo> {
    reg.reconnect_device(id)
        .ok_or_else(|| Error::Other(format!("unknown device {id}")))
}

/// Serial ports on this computer, for the link editor.
#[tauri::command]
pub fn registry_serial_ports() -> Vec<String> {
    transport::serial_ports()
}

/// "Start simulator link" (GLB-02, Links).
#[tauri::command]
pub fn sim_start(links: State<'_, LinkManager>) {
    links.start_sim();
}

#[tauri::command]
pub fn sim_stop(links: State<'_, LinkManager>) {
    links.stop_sim();
}
