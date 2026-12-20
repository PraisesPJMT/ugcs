//! Plugin commands (PLG-01/02/03).
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::State;

use crate::plugins::{Plugin, PluginsService};

#[tauri::command]
pub fn plugins_list(svc: State<'_, PluginsService>) -> Vec<Plugin> {
    svc.list()
}

#[tauri::command]
pub fn plugins_set_enabled(svc: State<'_, PluginsService>, id: &str, on: bool) -> Vec<Plugin> {
    svc.set_enabled(id, on)
}

#[tauri::command]
pub fn plugins_install_update(
    svc: State<'_, PluginsService>,
    id: &str,
    grant: Vec<String>,
) -> Vec<Plugin> {
    // Verify, unpack and start the sandbox; the simulator only swaps the version.
    std::thread::sleep(std::time::Duration::from_millis(600));
    svc.install_update(id, &grant)
}

#[tauri::command]
pub fn plugins_uninstall(svc: State<'_, PluginsService>, id: &str) -> Vec<Plugin> {
    svc.uninstall(id)
}
