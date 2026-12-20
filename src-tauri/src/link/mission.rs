//! Mission items ↔ MAVLink `MISSION_ITEM_INT` (mission protocol).

// Superseded MAVLink messages and frames (REQUEST_DATA_STREAM, MISSION_REQUEST,
// *_INT frames) are still what autopilots in the field send and honour.
#![allow(deprecated)]

use mavlink::dialects::ardupilotmega::{MISSION_ITEM_INT_DATA, MavCmd, MavFrame};
use num_traits::FromPrimitive;

use crate::vehicle::geo;
use crate::vehicle::types::{Mission, MissionItem, MissionItemKind, MissionSync};

const E7: f64 = 1e7;

#[allow(clippy::cast_possible_truncation)]
fn deg_e7(v: f64) -> i32 {
    (v * E7).round() as i32
}

fn cmd(kind: MissionItemKind) -> MavCmd {
    match kind {
        MissionItemKind::Takeoff => MavCmd::MAV_CMD_NAV_TAKEOFF,
        MissionItemKind::Land | MissionItemKind::Surface => MavCmd::MAV_CMD_NAV_LAND,
        MissionItemKind::Rtl => MavCmd::MAV_CMD_NAV_RETURN_TO_LAUNCH,
        MissionItemKind::Loiter => MavCmd::MAV_CMD_NAV_LOITER_TIME,
        MissionItemKind::Roi => MavCmd::MAV_CMD_DO_SET_ROI_LOCATION,
        MissionItemKind::ChangeSpeed => MavCmd::MAV_CMD_DO_CHANGE_SPEED,
        MissionItemKind::CameraTrigger => MavCmd::MAV_CMD_DO_SET_CAM_TRIGG_DIST,
        MissionItemKind::VtolTakeoff => MavCmd::MAV_CMD_NAV_VTOL_TAKEOFF,
        MissionItemKind::VtolLand => MavCmd::MAV_CMD_NAV_VTOL_LAND,
        MissionItemKind::TransitionFw | MissionItemKind::TransitionMc => {
            MavCmd::MAV_CMD_DO_VTOL_TRANSITION
        }
        MissionItemKind::LandingApproach => MavCmd::MAV_CMD_NAV_LOITER_TO_ALT,
        MissionItemKind::Waypoint | MissionItemKind::Dive => MavCmd::MAV_CMD_NAV_WAYPOINT,
    }
}

/// Number in the item's `param` text ("40 m" → 40).
fn param_num(i: &MissionItem) -> Option<f32> {
    let s = i.param.as_deref()?;
    let n: String = s
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.' || *c == '-')
        .collect();
    n.parse().ok()
}

/// One item as sent to the vehicle (`seq` already in vehicle numbering).
#[allow(clippy::cast_possible_truncation)]
pub fn to_mav(i: &MissionItem, seq: u16, target: (u8, u8)) -> MISSION_ITEM_INT_DATA {
    let command = cmd(i.kind);
    let (mut p1, mut p2, mut p3) = (0.0_f32, 0.0_f32, 0.0_f32);
    match i.kind {
        MissionItemKind::Waypoint => {
            p1 = i.hold_s.unwrap_or(0.0) as f32;
            p2 = i.radius_m.unwrap_or(0.0) as f32;
        }
        MissionItemKind::Loiter => {
            p1 = i.hold_s.unwrap_or(30.0) as f32;
            p3 = i.radius_m.unwrap_or(0.0) as f32;
        }
        MissionItemKind::ChangeSpeed => {
            p1 = 1.0; // ground speed
            p2 = i
                .speed
                .or_else(|| param_num(i).map(f64::from))
                .unwrap_or(5.0) as f32;
            p3 = -1.0;
        }
        MissionItemKind::CameraTrigger => p1 = param_num(i).unwrap_or(0.0),
        MissionItemKind::TransitionFw => p1 = 4.0,
        MissionItemKind::TransitionMc => p1 = 3.0,
        _ => {}
    }
    let positional = i.position().is_some();
    MISSION_ITEM_INT_DATA {
        param1: p1,
        param2: p2,
        param3: p3,
        param4: 0.0,
        x: i.lat.map_or(0, deg_e7),
        y: i.lon.map_or(0, deg_e7),
        z: i.alt.unwrap_or(0.0) as f32,
        seq,
        command,
        target_system: target.0,
        target_component: target.1,
        frame: if positional || matches!(i.kind, MissionItemKind::Takeoff) {
            MavFrame::MAV_FRAME_GLOBAL_RELATIVE_ALT_INT
        } else {
            MavFrame::MAV_FRAME_MISSION
        },
        current: 0,
        autocontinue: 1,
    }
}

/// ArduPilot keeps home in slot 0: a placeholder it overwrites.
pub fn home_item(home: (f64, f64), target: (u8, u8)) -> MISSION_ITEM_INT_DATA {
    MISSION_ITEM_INT_DATA {
        x: deg_e7(home.1),
        y: deg_e7(home.0),
        seq: 0,
        command: MavCmd::MAV_CMD_NAV_WAYPOINT,
        target_system: target.0,
        target_component: target.1,
        frame: MavFrame::MAV_FRAME_GLOBAL,
        autocontinue: 1,
        ..MISSION_ITEM_INT_DATA::DEFAULT
    }
}

/// An item read from the vehicle; `None` for commands UGCS cannot show.
pub fn from_mav(m: &MISSION_ITEM_INT_DATA, seq: u32) -> Option<MissionItem> {
    let kind = match m.command {
        MavCmd::MAV_CMD_NAV_WAYPOINT | MavCmd::MAV_CMD_NAV_SPLINE_WAYPOINT => {
            MissionItemKind::Waypoint
        }
        MavCmd::MAV_CMD_NAV_TAKEOFF => MissionItemKind::Takeoff,
        MavCmd::MAV_CMD_NAV_LAND => MissionItemKind::Land,
        MavCmd::MAV_CMD_NAV_RETURN_TO_LAUNCH => MissionItemKind::Rtl,
        MavCmd::MAV_CMD_NAV_LOITER_TIME
        | MavCmd::MAV_CMD_NAV_LOITER_UNLIM
        | MavCmd::MAV_CMD_NAV_LOITER_TURNS => MissionItemKind::Loiter,
        MavCmd::MAV_CMD_DO_SET_ROI_LOCATION | MavCmd::MAV_CMD_DO_SET_ROI => MissionItemKind::Roi,
        MavCmd::MAV_CMD_DO_CHANGE_SPEED => MissionItemKind::ChangeSpeed,
        MavCmd::MAV_CMD_DO_SET_CAM_TRIGG_DIST => MissionItemKind::CameraTrigger,
        MavCmd::MAV_CMD_NAV_VTOL_TAKEOFF => MissionItemKind::VtolTakeoff,
        MavCmd::MAV_CMD_NAV_VTOL_LAND => MissionItemKind::VtolLand,
        MavCmd::MAV_CMD_DO_VTOL_TRANSITION => {
            if m.param1 >= 4.0 {
                MissionItemKind::TransitionFw
            } else {
                MissionItemKind::TransitionMc
            }
        }
        MavCmd::MAV_CMD_NAV_LOITER_TO_ALT => MissionItemKind::LandingApproach,
        _ => return None,
    };
    let mut i = MissionItem::new(seq, kind);
    if m.x != 0 || m.y != 0 {
        i.lat = Some(f64::from(m.x) / E7);
        i.lon = Some(f64::from(m.y) / E7);
    }
    if !matches!(m.frame, MavFrame::MAV_FRAME_MISSION) {
        i.alt = Some(f64::from(m.z));
    }
    match kind {
        MissionItemKind::Waypoint => {
            if m.param1 > 0.0 {
                i.hold_s = Some(f64::from(m.param1));
            }
            if m.param2 > 0.0 {
                i.radius_m = Some(f64::from(m.param2));
            }
        }
        MissionItemKind::Loiter => {
            i.hold_s = Some(f64::from(m.param1));
            if m.param3.abs() > 0.0 {
                i.radius_m = Some(f64::from(m.param3.abs()));
            }
        }
        MissionItemKind::ChangeSpeed => {
            i.speed = Some(f64::from(m.param2));
            i.param = Some(format!("{:.1} m/s", m.param2));
        }
        MissionItemKind::CameraTrigger => i.param = Some(format!("{:.0} m", m.param1)),
        _ => {}
    }
    Some(i)
}

/// Mission as UGCS shows it, from items in UGCS numbering (1…n).
pub fn mission(
    vehicle_id: &str,
    items: Vec<MissionItem>,
    home: (f64, f64),
    current: u32,
) -> Mission {
    let mut total = 0.0;
    let mut last = home;
    for p in items.iter().filter_map(MissionItem::position) {
        total += geo::distance(last, p);
        last = p;
    }
    Mission {
        id: format!("{vehicle_id}-onboard"),
        name: "Mission on vehicle".into(),
        items,
        geofence: None,
        home,
        current_seq: current,
        sync: MissionSync::InSync,
        total_dist_m: total,
        remaining_s: 0.0,
    }
}

/// `MavCmd` from a raw command number (unknown numbers are `None`).
pub fn mav_cmd(n: u32) -> Option<MavCmd> {
    MavCmd::from_u32(n)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn items_survive_a_round_trip() {
        let mut wp = MissionItem::new(1, MissionItemKind::Waypoint)
            .at((-0.1275, 51.5072))
            .alt(60.0);
        wp.hold_s = Some(5.0);
        let back = from_mav(&to_mav(&wp, 1, (1, 1)), 1).unwrap();
        assert_eq!(back.kind, MissionItemKind::Waypoint);
        assert!((back.lat.unwrap() - 51.5072).abs() < 1e-6);
        assert!((back.lon.unwrap() + 0.1275).abs() < 1e-6);
        assert_eq!(back.alt, Some(60.0));
        assert_eq!(back.hold_s, Some(5.0));
        let rtl = from_mav(
            &to_mav(&MissionItem::new(2, MissionItemKind::Rtl), 2, (1, 1)),
            2,
        );
        assert_eq!(rtl.unwrap().kind, MissionItemKind::Rtl);
        assert_eq!(mav_cmd(16), Some(MavCmd::MAV_CMD_NAV_WAYPOINT));
    }
}
