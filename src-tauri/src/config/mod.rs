//! Vehicle configuration (CFG-01/02/05/07): parameters, hardware setup facts
//! and compass calibration. Mirrors `src/services/sim/config.ts`; both builds
//! read the parameter catalogue from `src-tauri/sim/params.json`.

use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

/// The simulator configures the reference rotorcraft only.
pub const CONFIGURABLE: &str = "survey-01";
const CATALOGUE: &str = include_str!("../../sim/params.json");
/// Sampling pace per compass, fraction per 100 ms tick.
const RATES: [f64; 2] = [0.04, 0.035];
const TICK: Duration = Duration::from_millis(100);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ParamOption {
    pub value: f64,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ParamBit {
    pub bit: u8,
    pub label: String,
}

/// One autopilot parameter as read from the vehicle.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Param {
    pub name: String,
    pub value: f64,
    pub default: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    pub description: String,
    pub group: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<ParamOption>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bits: Option<Vec<ParamBit>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub precision: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reboot_required: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Firmware {
    pub name: String,
    pub version: String,
    pub channel: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SensorHealth {
    pub id: String,
    pub name: String,
    pub detail: String,
    /// Capability state: available / degraded / stale / lost / missing.
    pub state: String,
}

/// Hardware facts that are not parameters (CFG-01).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VehicleSetup {
    pub vehicle_id: String,
    pub autopilot: String,
    pub firmware: Firmware,
    pub frame_size_mm: u32,
    pub sensors: Vec<SensorHealth>,
    pub monitors: Vec<String>,
    pub radio: String,
    pub peripherals: String,
    pub accel_calibrated_at: f64,
    pub compass_interference_pct: u32,
    pub compass_calibrated: bool,
    pub param_count: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum CalibrationState {
    Sampling,
    Complete,
    Cancelled,
}

/// Compass calibration progress, emitted as `calibration`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalibrationProgress {
    pub vehicle_id: String,
    pub progress: Vec<f64>,
    pub fit: Option<&'static str>,
    pub state: CalibrationState,
}

/// Parameters of the simulated rotorcraft as stored on the vehicle.
///
/// # Panics
/// If the embedded catalogue is not valid JSON (a build-time asset).
#[must_use]
pub fn catalogue() -> Vec<Param> {
    serde_json::from_str(CATALOGUE).expect("sim/params.json is valid")
}

/// Parameters read from a real vehicle, described from the catalogue where
/// it knows them; the rest are grouped by name prefix (`BATT_CAPACITY` → `BATT`).
#[must_use]
pub fn describe(values: Vec<(String, f64)>) -> Vec<Param> {
    let known: HashMap<String, Param> = catalogue()
        .into_iter()
        .map(|p| (p.name.clone(), p))
        .collect();
    values
        .into_iter()
        .map(|(name, value)| match known.get(&name) {
            Some(p) => Param { value, ..p.clone() },
            None => Param {
                group: name.split('_').next().unwrap_or("Other").to_owned(),
                name,
                value,
                default: value,
                unit: None,
                description: String::new(),
                options: None,
                bits: None,
                min: None,
                max: None,
                precision: (value.fract() != 0.0).then_some(3),
                reboot_required: None,
            },
        })
        .collect()
}

/// Edits saved in the GCS but not yet written (Figma 54:404).
#[must_use]
pub fn seed_draft() -> BTreeMap<String, f64> {
    [
        ("BATT_CAPACITY", 5200.0),
        ("BATT_CRT_VOLT", 20.0),
        ("BATT_FS_CRT_ACT", 1.0),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_owned(), v))
    .collect()
}

fn sensor(id: &str, name: &str, detail: &str, state: &str) -> SensorHealth {
    SensorHealth {
        id: id.into(),
        name: name.into(),
        detail: detail.into(),
        state: state.into(),
    }
}

#[must_use]
pub fn simulated_setup(vehicle_id: &str, now: f64) -> VehicleSetup {
    VehicleSetup {
        vehicle_id: vehicle_id.into(),
        autopilot: "Pixhawk 6X".into(),
        firmware: Firmware {
            name: "ArduCopter".into(),
            version: "4.5.7".into(),
            channel: "stable".into(),
        },
        frame_size_mm: 650,
        sensors: vec![
            sensor(
                "accel",
                "Accelerometers ×3",
                "calibrated 12 d ago",
                "available",
            ),
            sensor("gyro", "Gyros ×3", "healthy", "available"),
            sensor("compass", "Compass ×2", "interference 41 %", "degraded"),
            sensor("baro", "Barometer ×2", "healthy", "available"),
            sensor("gnss", "GNSS ×2", "RTK fixed · blended", "available"),
            sensor("rangefinder", "Rangefinder", "LightWare LW20", "available"),
        ],
        monitors: vec![
            "INA · 22.9 V · 14.2 A".into(),
            "INA · 22.8 V · 13.9 A".into(),
        ],
        radio: "8 channels · CH3 throttle".into(),
        peripherals: "Camera, gimbal, rangefinder".into(),
        accel_calibrated_at: now - 12.0 * 86_400_000.0,
        compass_interference_pct: 41,
        compass_calibrated: false,
        param_count: 1024,
    }
}

/// Setup after a completed compass calibration.
#[must_use]
pub fn calibrated(mut s: VehicleSetup) -> VehicleSetup {
    s.compass_interference_pct = 12;
    s.compass_calibrated = true;
    for x in &mut s.sensors {
        if x.id == "compass" {
            x.detail = "calibrated just now".into();
            x.state = "available".into();
        }
    }
    s
}

/// Outcome of one `PARAM_SET` (CFG-02 write, DLG-06).
#[derive(Debug, Clone, Serialize)]
pub struct WriteResult {
    pub name: String,
    pub value: f64,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
}

/// Parameters the simulated autopilot refuses while armed: failsafe actions
/// and the frame (mirrors `lockedWhileArmed` in `src/services/config.ts`).
#[must_use]
pub fn locked_while_armed(name: &str) -> bool {
    name.ends_with("_ACT")
        || (name.starts_with("FS_") && name.ends_with("_ENABLE"))
        || name == "FENCE_ACTION"
        || name.starts_with("FRAME_")
}

/// Per-parameter results of writing `values`.
#[must_use]
pub fn write_results(values: &BTreeMap<String, f64>, armed: bool) -> Vec<WriteResult> {
    values
        .iter()
        .map(|(name, value)| {
            let locked = armed && locked_while_armed(name);
            WriteResult {
                name: name.clone(),
                value: *value,
                ok: !locked,
                reason: locked.then(|| "value locked while armed".into()),
                code: locked.then(|| "MAV_PARAM_ERROR_READ_ONLY (3)".into()),
            }
        })
        .collect()
}

/// Applies written values to the parameter list.
pub fn apply(params: &mut [Param], values: &BTreeMap<String, f64>) {
    for p in params.iter_mut() {
        if let Some(v) = values.get(&p.name) {
            p.value = *v;
        }
    }
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Parameters and setup per vehicle, plus the running calibration.
#[derive(Clone, Default)]
pub struct ConfigService {
    params: Arc<Mutex<HashMap<String, Vec<Param>>>>,
    setup: Arc<Mutex<HashMap<String, VehicleSetup>>>,
    cancel: Arc<Mutex<Option<Arc<AtomicBool>>>>,
}

impl ConfigService {
    pub fn params(&self, vehicle_id: &str) -> Option<Vec<Param>> {
        if vehicle_id != CONFIGURABLE {
            return None;
        }
        Some(
            lock(&self.params)
                .entry(vehicle_id.to_owned())
                .or_insert_with(catalogue)
                .clone(),
        )
    }

    pub fn write(&self, vehicle_id: &str, values: &BTreeMap<String, f64>) -> Vec<Param> {
        let mut all = lock(&self.params);
        let list = all.entry(vehicle_id.to_owned()).or_insert_with(catalogue);
        apply(list, values);
        list.clone()
    }

    pub fn setup(&self, vehicle_id: &str, now: f64) -> Option<VehicleSetup> {
        if vehicle_id != CONFIGURABLE {
            return None;
        }
        Some(
            lock(&self.setup)
                .entry(vehicle_id.to_owned())
                .or_insert_with(|| simulated_setup(vehicle_id, now))
                .clone(),
        )
    }

    pub fn accept_calibration(&self, vehicle_id: &str, now: f64) -> Option<VehicleSetup> {
        let current = self.setup(vehicle_id, now)?;
        let next = calibrated(current);
        lock(&self.setup).insert(vehicle_id.to_owned(), next.clone());
        Some(next)
    }

    /// Samples both compasses on a thread, emitting `calibration` each tick.
    pub fn start_calibration(&self, app: AppHandle, vehicle_id: String) {
        let stop = Arc::new(AtomicBool::new(false));
        if let Some(prev) = lock(&self.cancel).replace(stop.clone()) {
            prev.store(true, Ordering::Relaxed);
        }
        std::thread::spawn(move || {
            let mut progress = [0.0_f64; 2];
            loop {
                std::thread::sleep(TICK);
                if stop.load(Ordering::Relaxed) {
                    return;
                }
                for (p, r) in progress.iter_mut().zip(RATES) {
                    *p = (*p + r).min(1.0);
                }
                let complete = progress.iter().all(|p| *p >= 1.0);
                let _ = app.emit(
                    "calibration",
                    CalibrationProgress {
                        vehicle_id: vehicle_id.clone(),
                        progress: progress.to_vec(),
                        fit: complete.then_some("good"),
                        state: if complete {
                            CalibrationState::Complete
                        } else {
                            CalibrationState::Sampling
                        },
                    },
                );
                if complete {
                    return;
                }
            }
        });
    }

    pub fn cancel_calibration(&self, app: &AppHandle, vehicle_id: &str) {
        if let Some(stop) = lock(&self.cancel).take() {
            stop.store(true, Ordering::Relaxed);
        }
        let _ = app.emit(
            "calibration",
            CalibrationProgress {
                vehicle_id: vehicle_id.to_owned(),
                progress: vec![0.0, 0.0],
                fit: None,
                state: CalibrationState::Cancelled,
            },
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalogue_parses_and_has_the_battery_group() {
        let params = catalogue();
        assert!(params.len() > 90);
        assert_eq!(params.iter().filter(|p| p.group == "BATT_").count(), 16);
        let crt = params.iter().find(|p| p.name == "BATT_FS_CRT_ACT").unwrap();
        assert_eq!(crt.options.as_ref().map(Vec::len), Some(6));
    }

    #[test]
    fn writes_update_values_and_only_the_rotorcraft_is_configurable() {
        let svc = ConfigService::default();
        assert!(svc.params("rover-03").is_none());
        let after = svc.write(CONFIGURABLE, &seed_draft());
        let cap = after.iter().find(|p| p.name == "BATT_CAPACITY").unwrap();
        assert!((cap.value - 5200.0).abs() < f64::EPSILON);
    }

    #[test]
    fn accepting_calibration_clears_the_compass_issue() {
        let svc = ConfigService::default();
        let s = svc.accept_calibration(CONFIGURABLE, 0.0).unwrap();
        assert!(s.compass_calibrated);
        let compass = s.sensors.iter().find(|x| x.id == "compass").unwrap();
        assert_eq!(compass.state, "available");
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(json["compassInterferencePct"], 12);
    }
}
