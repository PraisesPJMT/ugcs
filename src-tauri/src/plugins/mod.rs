//! Plugins (PLG-01/02/03): installed plugins, enable/disable, updates with
//! a permission review and uninstall. Mirrors `src/services/plugins.ts`; both
//! builds read the catalogue from `src-tauri/sim/plugins.json`.

use std::sync::{Mutex, PoisonError};

use serde::{Deserialize, Serialize};

const CATALOGUE: &str = include_str!("../../sim/plugins.json");

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Permission {
    pub id: String,
    pub label: String,
    pub description: String,
    pub risk: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RequestedPermission {
    #[serde(flatten)]
    pub permission: Permission,
    pub is_new: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Update {
    pub version: String,
    pub permissions: Vec<RequestedPermission>,
    pub verified: String,
    pub compatibility: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Plugin {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub publisher: String,
    pub publisher_name: String,
    pub signed: bool,
    pub signature: String,
    pub adds: String,
    pub adds_detail: String,
    pub version: String,
    pub permission_summary: String,
    pub granted: Vec<Permission>,
    pub state: String,
    pub enabled: bool,
    pub vehicles: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fault: Option<String>,
    pub uptime_s: f64,
    pub cpu_pct: f64,
    pub cpu_limit_pct: f64,
    pub memory_mb: f64,
    pub memory_limit_mb: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub update: Option<Update>,
}

/// Installed plugins.
pub struct PluginsService {
    plugins: Mutex<Vec<Plugin>>,
}

impl Default for PluginsService {
    fn default() -> Self {
        Self {
            plugins: Mutex::new(
                serde_json::from_str(CATALOGUE).expect("sim/plugins.json is valid"),
            ),
        }
    }
}

impl PluginsService {
    fn with<T>(&self, f: impl FnOnce(&mut Vec<Plugin>) -> T) -> T {
        f(&mut self.plugins.lock().unwrap_or_else(PoisonError::into_inner))
    }

    pub fn list(&self) -> Vec<Plugin> {
        self.with(|p| p.clone())
    }

    pub fn set_enabled(&self, id: &str, on: bool) -> Vec<Plugin> {
        self.with(|ps| {
            if let Some(p) = ps.iter_mut().find(|p| p.id == id) {
                p.enabled = on;
            }
            ps.clone()
        })
    }

    /// Installs the pending update, granting only the permissions in `grant`.
    pub fn install_update(&self, id: &str, grant: &[String]) -> Vec<Plugin> {
        self.with(|ps| {
            if let Some(p) = ps.iter_mut().find(|p| p.id == id)
                && let Some(u) = p.update.take()
            {
                p.version = u.version;
                p.granted = u
                    .permissions
                    .into_iter()
                    .filter(|r| grant.contains(&r.permission.id))
                    .map(|r| r.permission)
                    .collect();
                p.state = "available".into();
            }
            ps.clone()
        })
    }

    pub fn uninstall(&self, id: &str) -> Vec<Plugin> {
        self.with(|ps| {
            ps.retain(|p| p.id != id);
            ps.clone()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_grants_only_ticked_permissions() {
        let svc = PluginsService::default();
        assert_eq!(svc.list().len(), 6);
        let after = svc.install_update("gas", &["telemetry".into(), "overlay".into()]);
        let gas = after.iter().find(|p| p.id == "gas").unwrap();
        assert_eq!(gas.version, "1.2.0");
        assert!(gas.update.is_none());
        assert_eq!(
            gas.granted
                .iter()
                .map(|g| g.id.as_str())
                .collect::<Vec<_>>(),
            ["telemetry", "overlay"]
        );
    }

    #[test]
    fn enable_and_uninstall() {
        let svc = PluginsService::default();
        let on = svc.set_enabled("airship", true);
        assert!(on.iter().find(|p| p.id == "airship").unwrap().enabled);
        assert_eq!(svc.uninstall("sonar").len(), 5);
        let json = serde_json::to_value(svc.list()).unwrap();
        assert!(json[0]["publisherName"].is_string());
    }
}
