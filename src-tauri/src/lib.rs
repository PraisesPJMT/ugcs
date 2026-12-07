//! UGCS desktop backend.
//!
//! The frontend talks to this crate only through the typed commands in
//! [`commands`] and the events emitted by [`telemetry`]. Vehicle protocols sit
//! behind [`vehicle::VehicleAdapter`]; for now only the simulator exists.

pub mod capability;
pub mod commands;
pub mod config;
pub mod diagnostics;
pub mod error;
pub mod plan;
pub mod plugins;
pub mod registry;
pub mod storage;
pub mod telemetry;
pub mod vehicle;
pub mod video;

use tauri::Manager;

/// Starts the application.
///
/// # Panics
/// If the Tauri runtime fails to start (no webview, bad config).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .on_window_event(commands::windows::on_window_event)
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let db = storage::Storage::open(&data_dir.join("ugcs.sqlite3"))?;
            app.manage(db);
            app.manage(video::VideoService::new());
            let vehicles = vehicle::service::VehicleService::new();
            vehicles.start(app.handle().clone());
            app.manage(vehicles);
            app.manage(plan::service::PlanService::default());
            app.manage(registry::RegistryService::default());
            app.manage(config::ConfigService::default());
            app.manage(diagnostics::DiagnosticsService::default());
            app.manage(plugins::PluginsService::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::ping,
            commands::layout::layout_load,
            commands::layout::layout_save,
            commands::layout::layout_reset,
            commands::vehicle::vehicles_list,
            commands::vehicle::mission_get,
            commands::vehicle::alerts_list,
            commands::vehicle::events_list,
            commands::vehicle::checklist_get,
            commands::vehicle::alert_acknowledge,
            commands::vehicle::vehicle_command,
            commands::vehicle::dive_log_get,
            commands::vehicle::vehicle_reconnect,
            commands::plan::mission_draft_get,
            commands::plan::mission_draft_save,
            commands::plan::mission_upload,
            commands::plan::mission_transfer_cancel,
            commands::plan::mission_library,
            commands::registry::registry_records,
            commands::registry::registry_links,
            commands::registry::registry_link_auto_connect,
            commands::registry::registry_link_test,
            commands::registry::registry_link_save,
            commands::registry::registry_link_connect,
            commands::registry::registry_link_remove,
            commands::registry::registry_discovery,
            commands::registry::registry_discovery_ignore,
            commands::registry::registry_devices,
            commands::registry::registry_device_reconnect,
            commands::config::config_params,
            commands::config::config_draft_get,
            commands::config::config_draft_save,
            commands::config::config_params_write,
            commands::config::config_setup,
            commands::config::config_calibration_start,
            commands::config::config_calibration_cancel,
            commands::config::config_calibration_accept,
            commands::config::config_reboot,
            commands::diagnostics::diagnostics_snapshot,
            commands::diagnostics::diagnostics_log,
            commands::plugins::plugins_list,
            commands::plugins::plugins_set_enabled,
            commands::plugins::plugins_install_update,
            commands::plugins::plugins_uninstall,
            commands::settings::settings_get,
            commands::settings::settings_set,
            commands::settings::system_info,
            commands::settings::diagnostics_record,
            commands::windows::app_quit,
            commands::windows::map_window_open,
            commands::windows::map_window_close,
            commands::video::video_feeds,
            commands::video::video_undock,
            commands::video::video_dock,
            commands::video::video_focus,
            commands::video::camera_get,
            commands::video::camera_command,
        ])
        .run(tauri::generate_context!())
        .expect("error while running UGCS");
}
