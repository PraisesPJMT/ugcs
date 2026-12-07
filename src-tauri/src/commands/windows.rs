//! App and window lifecycle: quitting, the detached map window.
// Tauri injects `AppHandle` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::error::{Error, Result};

/// Label of the detached map window (Operate "Detach map", payload mini-map).
pub const MAP: &str = "map";

/// Quits UGCS: every window closes. The main window asks first while
/// vehicles are armed (DLG-08) before calling this.
#[tauri::command]
pub fn app_quit(app: AppHandle) {
    app.exit(0);
}

/// Opens (or focuses) the detached map window; closing it docks the map back
/// (`map-window-closed`).
#[tauri::command]
pub fn map_window_open(app: AppHandle) -> Result<()> {
    if let Some(w) = app.get_webview_window(MAP) {
        w.show().map_err(|e| Error::Other(e.to_string()))?;
        return w.set_focus().map_err(|e| Error::Other(e.to_string()));
    }
    let window = WebviewWindowBuilder::new(&app, MAP, WebviewUrl::App("index.html#/map".into()))
        .title("UGCS · Map")
        .decorations(false)
        .inner_size(1280.0, 800.0)
        .min_inner_size(640.0, 400.0)
        .build()
        .map_err(|e| Error::Other(e.to_string()))?;
    let handle = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            let _ = handle.emit("map-window-closed", ());
        }
    });
    let _ = app.emit("map-window-opened", ());
    Ok(())
}

/// Closes the detached map window (Dock back).
#[tauri::command]
pub fn map_window_close(app: AppHandle) -> Result<()> {
    if let Some(w) = app.get_webview_window(MAP) {
        w.close().map_err(|e| Error::Other(e.to_string()))?;
    }
    Ok(())
}

/// Window close rules: closing the main window quits UGCS (after asking while
/// armed); closing the payload window only hides it so the rail can show it
/// again.
pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    let WindowEvent::CloseRequested { api, .. } = event else {
        return;
    };
    match window.label() {
        "main" => {
            api.prevent_close();
            // The main window decides: quit at once, or DLG-08 first.
            let _ = window.app_handle().emit_to("main", "close-requested", ());
        }
        "payload" => {
            api.prevent_close();
            let _ = window.hide();
        }
        _ => {}
    }
}
