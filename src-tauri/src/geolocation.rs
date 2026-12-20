//! Lets the map find the operator ("centre on me" at launch). `WebKitGTK`
//! refuses location requests unless the app grants them; `WebView2` (Windows)
//! and `WKWebView` (macOS, via `NSLocationWhenInUseUsageDescription` in
//! `Info.plist`) ask the user themselves.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Runtime, Webview};

#[cfg(target_os = "linux")]
fn allow<R: Runtime>(webview: &Webview<R>) {
    let _ = webview.with_webview(|w| {
        use webkit2gtk::glib::prelude::*;
        use webkit2gtk::{GeolocationPermissionRequest, PermissionRequestExt, WebViewExt};
        w.inner().connect_permission_request(|_, req| {
            if req.is::<GeolocationPermissionRequest>() {
                req.allow();
                true
            } else {
                false
            }
        });
    });
}

#[cfg(not(target_os = "linux"))]
fn allow<R: Runtime>(_webview: &Webview<R>) {}

/// Grants geolocation to every UGCS webview as it is created.
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("ugcs-geolocation")
        .on_webview_ready(|w| allow(&w))
        .build()
}
