/// Health check used by the frontend to confirm the backend is reachable.
#[tauri::command]
pub fn ping() -> String {
    format!("UGCS backend {}", env!("CARGO_PKG_VERSION"))
}
