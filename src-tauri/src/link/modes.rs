//! Flight/drive modes per autopilot (OPS-09 mode selector). ArduPilot reports
//! a vehicle-specific `custom_mode` number; PX4 packs main and sub mode into
//! bytes 2 and 3 of it.

use crate::vehicle::types::VehicleMode;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Firmware {
    ArduCopter,
    ArduPlane,
    ArduRover,
    ArduSub,
    Px4,
    Other,
}

/// (custom mode, label, group)
type Row = (u32, &'static str, &'static str);

const COPTER: &[Row] = &[
    (3, "Auto", "AUTO"),
    (4, "Guided", "AUTO"),
    (6, "RTL", "RETURN · HOLD"),
    (21, "Smart RTL", "RETURN · HOLD"),
    (9, "Land", "RETURN · HOLD"),
    (5, "Loiter", "RETURN · HOLD"),
    (17, "Brake", "RETURN · HOLD"),
    (16, "PosHold", "ASSISTED"),
    (2, "AltHold", "ASSISTED"),
    (7, "Circle", "ASSISTED"),
    (0, "Stabilize", "MANUAL"),
    (1, "Acro", "MANUAL"),
];

const PLANE: &[Row] = &[
    (10, "Auto", "AUTO"),
    (15, "Guided", "AUTO"),
    (13, "Takeoff", "AUTO"),
    (11, "RTL", "RETURN · HOLD"),
    (12, "Loiter", "RETURN · HOLD"),
    (1, "Circle", "RETURN · HOLD"),
    (7, "Cruise", "ASSISTED"),
    (5, "FBWA", "ASSISTED"),
    (6, "FBWB", "ASSISTED"),
    (18, "QHover", "VTOL"),
    (19, "QLoiter", "VTOL"),
    (20, "QLand", "VTOL"),
    (21, "QRTL", "VTOL"),
    (2, "Stabilize", "MANUAL"),
    (0, "Manual", "MANUAL"),
];

const ROVER: &[Row] = &[
    (10, "Auto", "AUTO"),
    (15, "Guided", "AUTO"),
    (11, "RTL", "RETURN · HOLD"),
    (12, "Smart RTL", "RETURN · HOLD"),
    (4, "Hold", "RETURN · HOLD"),
    (5, "Loiter", "RETURN · HOLD"),
    (3, "Steering", "ASSISTED"),
    (1, "Acro", "MANUAL"),
    (0, "Manual", "MANUAL"),
];

const SUB: &[Row] = &[
    (3, "Auto", "AUTO"),
    (4, "Guided", "AUTO"),
    (9, "Surface", "RETURN · HOLD"),
    (16, "PosHold", "RETURN · HOLD"),
    (2, "Depth hold", "ASSISTED"),
    (0, "Stabilize", "MANUAL"),
    (19, "Manual", "MANUAL"),
];

const fn px4(main: u32, sub: u32) -> u32 {
    (main << 16) | (sub << 24)
}

const PX4: &[Row] = &[
    (px4(4, 4), "Mission", "AUTO"),
    (px4(4, 2), "Takeoff", "AUTO"),
    (px4(6, 0), "Offboard", "AUTO"),
    (px4(4, 5), "Return", "RETURN · HOLD"),
    (px4(4, 6), "Land", "RETURN · HOLD"),
    (px4(4, 3), "Hold", "RETURN · HOLD"),
    (px4(3, 0), "Position", "ASSISTED"),
    (px4(2, 0), "Altitude", "ASSISTED"),
    (px4(7, 0), "Stabilized", "MANUAL"),
    (px4(5, 0), "Acro", "MANUAL"),
    (px4(1, 0), "Manual", "MANUAL"),
];

fn table(fw: Firmware) -> &'static [Row] {
    match fw {
        Firmware::ArduCopter => COPTER,
        Firmware::ArduPlane => PLANE,
        Firmware::ArduRover => ROVER,
        Firmware::ArduSub => SUB,
        Firmware::Px4 => PX4,
        Firmware::Other => &[],
    }
}

/// PX4 reports sub mode 0 for main modes without one, and extra AUTO sub
/// modes (ready, RTGS…) that we show as their main mode.
fn normalise(fw: Firmware, custom: u32) -> u32 {
    if fw == Firmware::Px4 {
        let main = (custom >> 16) & 0xff;
        let sub = (custom >> 24) & 0xff;
        if main == 4 {
            px4(main, sub)
        } else {
            px4(main, 0)
        }
    } else {
        custom
    }
}

/// Label of the mode the autopilot reports ("Loiter"), or its number.
pub fn label(fw: Firmware, custom: u32) -> String {
    let c = normalise(fw, custom);
    table(fw)
        .iter()
        .find(|r| r.0 == c)
        .map_or_else(|| format!("Mode {custom}"), |r| r.1.to_owned())
}

/// Custom mode number for a label sent by the mode selector.
pub fn number(fw: Firmware, label: &str) -> Option<u32> {
    table(fw)
        .iter()
        .find(|r| r.1.eq_ignore_ascii_case(label))
        .map(|r| r.0)
}

/// Modes for the selector, in display order.
pub fn list(fw: Firmware) -> Vec<VehicleMode> {
    table(fw)
        .iter()
        .map(|r| VehicleMode {
            id: r.1.to_owned(),
            label: r.1.to_owned(),
            group: r.2.to_owned(),
            available: true,
            reason: None,
        })
        .collect()
}

/// Mode used to hold position / stop.
pub fn hold(fw: Firmware) -> Option<&'static str> {
    match fw {
        Firmware::ArduCopter => Some("Brake"),
        Firmware::ArduPlane => Some("Loiter"),
        Firmware::ArduRover | Firmware::Px4 => Some("Hold"),
        Firmware::ArduSub => Some("PosHold"),
        Firmware::Other => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn labels_round_trip_and_px4_sub_modes_decode() {
        assert_eq!(label(Firmware::ArduCopter, 5), "Loiter");
        assert_eq!(number(Firmware::ArduCopter, "loiter"), Some(5));
        assert_eq!(label(Firmware::Px4, px4(4, 4)), "Mission");
        // Position mode with a stray sub mode still reads as Position.
        assert_eq!(label(Firmware::Px4, px4(3, 0) | (1 << 24)), "Position");
        assert_eq!(label(Firmware::ArduPlane, 99), "Mode 99");
        assert!(list(Firmware::ArduRover).iter().any(|m| m.id == "Hold"));
    }
}
