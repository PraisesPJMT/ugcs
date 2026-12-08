//! Mission planning (MIS-01…08): the GCS-side draft of each vehicle's mission,
//! item-by-item transfer to the vehicle and the mission library. Mirrors
//! `src/services/sim/plan.ts` and `src/services/estimate.ts` so the desktop and
//! web builds show the same plan.

pub mod service;

use serde::{Deserialize, Serialize};

use crate::vehicle::geo;
use crate::vehicle::types::{Mission, MissionItem, MissionItemKind, VehicleCategory, VehicleInfo};

/// Launch point elevation of the simulated field (AFIT Kaduna), m AMSL.
pub const HOME_AMSL: f64 = 615.0;
const CLIMB_MS: f64 = 2.5;
const DESCENT_MS: f64 = 1.0;
const CRUISE: f64 = 12.0;
const DAY_MS: f64 = 86_400_000.0;

/// The GCS copy of a vehicle's mission: `items` is what Plan edits,
/// `uploaded` what the vehicle holds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionDraft {
    pub vehicle_id: String,
    pub mission_id: String,
    pub name: String,
    pub items: Vec<MissionItem>,
    pub uploaded: Vec<MissionItem>,
    pub home: (f64, f64),
    pub home_amsl: f64,
    pub geofence: Option<Vec<(f64, f64)>>,
    pub rally: Vec<(f64, f64)>,
    /// Epoch ms of the last local save.
    pub saved_at: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum TransferDirection {
    Upload,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum TransferState {
    Running,
    Done,
    Cancelled,
    Failed,
}

/// Item-by-item transfer progress, emitted as `mission-transfer`.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionTransfer {
    pub vehicle_id: String,
    pub direction: TransferDirection,
    pub state: TransferState,
    pub done: u32,
    pub total: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum LibraryStatus {
    OnVehicle { vehicle: String },
    Modified { vehicle: String },
    Saved,
    Template,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum LibraryKind {
    Mission,
    Template,
}

#[derive(Debug, Clone, Serialize)]
pub struct SequenceStep {
    pub number: String,
    pub title: String,
    pub detail: String,
}

/// Mission library row (MIS-08).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryEntry {
    pub id: String,
    pub name: String,
    pub kind: LibraryKind,
    pub category: VehicleCategory,
    pub pattern: String,
    pub items: usize,
    pub dist_m: Option<f64>,
    pub duration_s: Option<f64>,
    pub status: LibraryStatus,
    pub modified_at: f64,
    pub used_this_week: bool,
    pub altitude: String,
    pub energy_pct: Option<f64>,
    pub geofence: String,
    /// Route in a 0–1 box (x right, y down).
    pub preview: Vec<(f64, f64)>,
    pub sequence: Vec<SequenceStep>,
}

/// Distance (m) and duration (s) of a route; see `estimateRoute` in TS.
pub fn estimate(items: &[MissionItem], home: (f64, f64)) -> (f64, f64) {
    let (mut pos, mut alt, mut speed, mut d, mut s) = (home, 0.0_f64, CRUISE, 0.0, 0.0);
    for i in items {
        match i.kind {
            MissionItemKind::ChangeSpeed => speed = i.speed.unwrap_or(speed),
            MissionItemKind::Takeoff | MissionItemKind::VtolTakeoff => {
                pos = i.position().unwrap_or(pos);
                s += i.alt.unwrap_or(0.0) / CLIMB_MS;
                alt = i.alt.unwrap_or(alt);
            }
            MissionItemKind::Rtl => {
                let leg = geo::distance(pos, home);
                return (d + leg, s + leg / speed + alt / DESCENT_MS);
            }
            _ => {
                if let Some(next) = i.position() {
                    let leg = geo::distance(pos, next);
                    d += leg;
                    s += leg / i.speed.unwrap_or(speed);
                    if matches!(i.kind, MissionItemKind::Land | MissionItemKind::VtolLand) {
                        s += alt / DESCENT_MS;
                        alt = 0.0;
                    } else {
                        alt = i.alt.unwrap_or(alt);
                    }
                    pos = next;
                }
            }
        }
        if matches!(i.kind, MissionItemKind::Loiter | MissionItemKind::Waypoint) {
            s += i.hold_s.unwrap_or(0.0);
        }
    }
    (d, s)
}

/// The saved plan for a vehicle. The survey's draft carries three local edits
/// (items 7, 9, 10) not yet uploaded, as in Figma 78:3395 / 78:4326.
pub fn simulated_draft(vehicle_id: &str, m: &Mission, saved_at: f64) -> MissionDraft {
    let mut items = m.items.clone();
    let mut rally = Vec::new();
    if m.id == "survey-north-field" {
        for i in &mut items {
            match i.seq {
                7 => {
                    i.radius_m = Some(2.0);
                    i.speed = Some(8.0);
                }
                9 => i.alt = Some(45.0),
                10 => {
                    *i = MissionItem::new(10, MissionItemKind::Loiter);
                    i.hold_s = Some(30.0);
                    i.radius_m = Some(25.0);
                }
                _ => {}
            }
        }
        rally = vec![geo::px(574.0, 694.0), geo::px(1394.0, 114.0)];
    }
    MissionDraft {
        vehicle_id: vehicle_id.to_owned(),
        mission_id: m.id.clone(),
        name: m.name.clone(),
        items,
        uploaded: m.items.clone(),
        home: m.home,
        home_amsl: HOME_AMSL,
        geofence: m.geofence.clone(),
        rally,
        saved_at,
    }
}

fn kind_title(k: MissionItemKind) -> String {
    let s = serde_json::to_value(k)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_default();
    if s == "rtl" {
        return "Return to launch".into();
    }
    let s = s.replace('-', " ");
    let mut c = s.chars();
    c.next()
        .map(|f| f.to_uppercase().chain(c).collect())
        .unwrap_or_default()
}

fn fmt_num(v: f64) -> String {
    if v.fract() == 0.0 {
        format!("{v:.0}")
    } else {
        format!("{v}")
    }
}

/// Route in a 0–1 box for the library preview.
fn normalise(pts: &[(f64, f64)]) -> Vec<(f64, f64)> {
    let px: Vec<_> = pts.iter().map(|&(lon, lat)| geo::to_px(lon, lat)).collect();
    let (mut x0, mut x1, mut y0, mut y1) = (f64::MAX, f64::MIN, f64::MAX, f64::MIN);
    for &(x, y) in &px {
        x0 = x0.min(x);
        x1 = x1.max(x);
        y0 = y0.min(y);
        y1 = y1.max(y);
    }
    let s = (x1 - x0).max(y1 - y0);
    let s = if s > 0.0 { s } else { 1.0 };
    px.iter()
        .map(|&(x, y)| ((x - x0) / s, (y - y0) / s))
        .collect()
}

/// One fleet vehicle's loaded mission, as the library lists it.
pub struct FleetMission<'a> {
    pub vehicle: &'a VehicleInfo,
    pub mission: &'a Mission,
    /// The GCS draft differs from the vehicle copy.
    pub modified: bool,
}

fn step(number: &str, title: &str, detail: &str) -> SequenceStep {
    SequenceStep {
        number: number.into(),
        title: title.into(),
        detail: detail.into(),
    }
}

/// Mission library (MIS-08): the fleet's loaded missions plus the saved plans
/// and templates of the local database.
#[allow(clippy::too_many_lines)] // static catalogue
pub fn library(fleet: &[FleetMission<'_>], now: f64) -> Vec<LibraryEntry> {
    let mut out: Vec<LibraryEntry> = fleet
        .iter()
        .enumerate()
        .map(|(k, f)| {
            let m = f.mission;
            let route: Vec<_> = m.items.iter().filter_map(MissionItem::position).collect();
            let dist = route.windows(2).map(|w| geo::distance(w[0], w[1])).sum();
            let vehicle = f.vehicle.name.clone();
            #[allow(clippy::cast_precision_loss)]
            let age = (k + 1) as f64 * 47.0 * 60_000.0;
            LibraryEntry {
                id: m.id.clone(),
                name: m.name.clone(),
                kind: LibraryKind::Mission,
                category: f.vehicle.category,
                pattern: "Waypoints".into(),
                items: m.items.len(),
                dist_m: Some(dist),
                duration_s: Some(estimate(&m.items, m.home).1),
                status: if f.modified {
                    LibraryStatus::Modified { vehicle }
                } else {
                    LibraryStatus::OnVehicle { vehicle }
                },
                modified_at: now - age,
                used_this_week: true,
                altitude: format!(
                    "{} m rel",
                    fmt_num(m.items.iter().filter_map(|i| i.alt).fold(0.0, f64::max))
                ),
                energy_pct: None,
                geofence: m.geofence.as_ref().map_or_else(
                    || "None".into(),
                    |g| format!("Inclusion polygon · {} vertices", g.len()),
                ),
                preview: normalise(&route),
                sequence: m
                    .items
                    .iter()
                    .take(5)
                    .map(|i| SequenceStep {
                        number: i.seq.to_string(),
                        title: kind_title(i.kind),
                        detail: i.alt.map_or_else(
                            || i.param.clone().unwrap_or_else(|| "—".into()),
                            |a| format!("{} m", fmt_num(a)),
                        ),
                    })
                    .collect(),
            }
        })
        .collect();

    let grid = vec![
        (0.02, 0.9),
        (0.15, 0.7),
        (0.95, 0.15),
        (0.15, 0.15),
        (0.15, 0.35),
        (0.95, 0.35),
        (0.95, 0.55),
        (0.15, 0.55),
        (0.15, 0.75),
        (0.95, 0.75),
    ];
    let orbit = (0..13)
        .map(|k| {
            let a = f64::from(k) / 12.0 * std::f64::consts::TAU;
            (0.5 + 0.4 * a.cos(), 0.5 + 0.4 * a.sin())
        })
        .collect();
    out.extend([
        LibraryEntry {
            id: "quarry-survey-north".into(),
            name: "Quarry survey north".into(),
            kind: LibraryKind::Mission,
            category: VehicleCategory::Multirotor,
            pattern: "Survey grid".into(),
            items: 14,
            dist_m: Some(4800.0),
            duration_s: Some(18.0 * 60.0),
            status: LibraryStatus::Saved,
            modified_at: now - 2.0 * DAY_MS,
            used_this_week: true,
            altitude: "60 m AGL · terrain follow".into(),
            energy_pct: Some(62.0),
            geofence: "Inclusion polygon · 4 vertices".into(),
            preview: grid,
            sequence: vec![
                step("1", "Takeoff", "60 m"),
                step("2", "Survey leg 1", "420 m · 8 m/s"),
                step("3", "Survey leg 2", "420 m"),
                step("4", "Survey legs 3 … 12", "3.4 km"),
                step("14", "Return to launch", "RTL"),
            ],
        },
        LibraryEntry {
            id: "hull-inspection-port".into(),
            name: "Hull inspection port".into(),
            kind: LibraryKind::Mission,
            category: VehicleCategory::Rov,
            pattern: "Inspection".into(),
            items: 11,
            dist_m: Some(400.0),
            duration_s: Some(32.0 * 60.0),
            status: LibraryStatus::Saved,
            modified_at: now - 3.0 * DAY_MS,
            used_this_week: false,
            altitude: "4 m depth · hold".into(),
            energy_pct: Some(35.0),
            geofence: "None".into(),
            preview: vec![(0.1, 0.5), (0.9, 0.5), (0.9, 0.6), (0.1, 0.6)],
            sequence: vec![
                step("1", "Dive", "4 m"),
                step("2", "Hull pass 1", "40 m"),
                step("11", "Surface", "—"),
            ],
        },
        LibraryEntry {
            id: "tower-inspection".into(),
            name: "Tower inspection".into(),
            kind: LibraryKind::Template,
            category: VehicleCategory::Multirotor,
            pattern: "Template · orbit".into(),
            items: 6,
            dist_m: None,
            duration_s: None,
            status: LibraryStatus::Template,
            modified_at: now - 9.0 * DAY_MS,
            used_this_week: false,
            altitude: "Set per site".into(),
            energy_pct: None,
            geofence: "None".into(),
            preview: orbit,
            sequence: vec![
                step("1", "Takeoff", "site altitude"),
                step("2", "Orbit", "radius 30 m"),
                step("6", "Return to launch", "RTL"),
            ],
        },
        LibraryEntry {
            id: "search-expanding-square".into(),
            name: "Search pattern (expanding square)".into(),
            kind: LibraryKind::Template,
            category: VehicleCategory::Multirotor,
            pattern: "Template".into(),
            items: 8,
            dist_m: None,
            duration_s: None,
            status: LibraryStatus::Template,
            modified_at: now - 16.0 * DAY_MS,
            used_this_week: false,
            altitude: "Set per search".into(),
            energy_pct: None,
            geofence: "None".into(),
            preview: vec![
                (0.5, 0.5),
                (0.6, 0.5),
                (0.6, 0.6),
                (0.4, 0.6),
                (0.4, 0.4),
                (0.8, 0.4),
                (0.8, 0.8),
                (0.2, 0.8),
                (0.2, 0.2),
            ],
            sequence: vec![
                step("1", "Takeoff", "search altitude"),
                step("2", "Expanding legs", "track spacing"),
                step("8", "Return to launch", "RTL"),
            ],
        },
    ]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vehicle::VehicleAdapter;
    use crate::vehicle::sim::SimulatedVehicle;

    fn survey() -> (VehicleInfo, Mission) {
        let v = SimulatedVehicle::rotorcraft();
        (v.info(), v.mission().unwrap())
    }

    #[test]
    fn survey_draft_has_three_local_edits() {
        let (info, m) = survey();
        let d = simulated_draft(&info.id, &m, 0.0);
        let changed: Vec<u32> = d
            .items
            .iter()
            .zip(&d.uploaded)
            .filter(|(a, b)| a != b)
            .map(|(a, _)| a.seq)
            .collect();
        assert_eq!(changed, vec![7, 9, 10]);
        assert_eq!(d.rally.len(), 2);
    }

    #[test]
    fn draft_round_trips_as_camel_case_json() {
        let (info, m) = survey();
        let d = simulated_draft(&info.id, &m, 1.0);
        let json = serde_json::to_string(&d).unwrap();
        assert!(json.contains("\"homeAmsl\":615"));
        assert!(json.contains("\"holdS\":30"));
        let back: MissionDraft = serde_json::from_str(&json).unwrap();
        assert_eq!(back, d);
    }

    #[test]
    fn estimate_stops_at_return_to_launch() {
        let (_, m) = survey();
        let (d, s) = estimate(&m.items, m.home);
        assert!(d > 1000.0 && s > 60.0, "{d} {s}");
        let before_rtl: Vec<_> = m
            .items
            .iter()
            .take_while(|i| i.kind != MissionItemKind::Rtl)
            .cloned()
            .collect();
        assert!(estimate(&before_rtl, m.home).0 < d);
    }

    #[test]
    fn library_lists_fleet_then_saved_and_templates() {
        let (info, m) = survey();
        let lib = library(
            &[FleetMission {
                vehicle: &info,
                mission: &m,
                modified: true,
            }],
            0.0,
        );
        assert_eq!(lib.len(), 5);
        assert!(matches!(lib[0].status, LibraryStatus::Modified { .. }));
        assert_eq!(lib[0].sequence[0].title, "Takeoff");
        let json = serde_json::to_value(&lib[0]).unwrap();
        assert_eq!(json["status"]["kind"], "modified");
        assert_eq!(json["kind"], "mission");
    }
}
