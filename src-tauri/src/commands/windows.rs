//! App and window lifecycle: quitting, the detached map window.
// Tauri injects `AppHandle` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::error::{Error, Result};

/// Label of the detached map window (Operate "Detach map", payload mini-map).
pub const MAP: &str = "map";

/// Keeps a frameless window on its screen: the design sizes (1920 × 1080
/// main, 1440 × 900 payload) are larger than a laptop's usable area once the
/// desktop scales it (1920 × 1080 at 114 % ≈ 1684 × 947). Too big → shrink to
/// the work area (maximise if even that is below the window's minimum).
pub fn fit_to_screen<R: tauri::Runtime>(w: &tauri::WebviewWindow<R>) {
    let (Ok(Some(mon)), Ok(size)) = (
        w.current_monitor().or_else(|_| w.primary_monitor()),
        w.outer_size(),
    ) else {
        return;
    };
    let area = mon.work_area();
    if size.width <= area.size.width && size.height <= area.size.height {
        return;
    }
    let fits = w
        .set_size(tauri::PhysicalSize::new(
            size.width.min(area.size.width),
            size.height.min(area.size.height),
        ))
        .and_then(|()| w.set_position(area.position));
    // The minimum size wins over set_size: fill the screen instead.
    let still_big = w
        .outer_size()
        .is_ok_and(|s| s.width > area.size.width || s.height > area.size.height);
    if fits.is_err() || still_big {
        let _ = w.maximize();
    }
}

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
    fit_to_screen(&window);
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
