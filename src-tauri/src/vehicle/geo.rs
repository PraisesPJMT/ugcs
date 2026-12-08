//! Geodesy helpers and the design-pixel frame of the simulated operating area:
//! 2 m/px, the simulator's home (design (1236, 542)) at the Air Force Institute
//! of Technology, Kaduna — 10.60990° N, 7.44748° E (OpenStreetMap). The web
//! build's scenario keeps the Figma reference area (`src/ui/map/projection.ts`)
//! so its screenshots match the drawn basemap; only the frame's origin differs.

use std::f64::consts::PI;

const R: f64 = 6_378_137.0;
const ANCHOR: (f64, f64, f64, f64) = (1236.0, 542.0, 10.609_90, 7.447_48);
const METRES_PER_PX: f64 = 2.0;
const TILE: f64 = 512.0;

fn world_size() -> f64 {
    let z = ((2.0 * PI * R * ANCHOR.2.to_radians().cos()) / (TILE * METRES_PER_PX)).log2();
    TILE * 2f64.powf(z)
}

fn merc(lon: f64, lat: f64) -> (f64, f64) {
    let ws = world_size();
    let s = lat.to_radians().sin();
    (
        (lon + 180.0) / 360.0 * ws,
        (0.5 - ((1.0 + s) / (1.0 - s)).ln() / (4.0 * PI)) * ws,
    )
}

/// Design px (Operate map frame) → (lon, lat).
pub fn px(x: f64, y: f64) -> (f64, f64) {
    let ws = world_size();
    let (ax, ay) = merc(ANCHOR.3, ANCHOR.2);
    let wx = ax + (x - ANCHOR.0);
    let wy = ay + (y - ANCHOR.1);
    let lon = wx / ws * 360.0 - 180.0;
    let n = PI - 2.0 * PI * wy / ws;
    let lat = (0.5 * (n.exp() - (-n).exp())).atan().to_degrees();
    (lon, lat)
}

/// (lon, lat) → design px (inverse of [`px`]).
pub fn to_px(lon: f64, lat: f64) -> (f64, f64) {
    let (ax, ay) = merc(ANCHOR.3, ANCHOR.2);
    let (wx, wy) = merc(lon, lat);
    (ANCHOR.0 + (wx - ax), ANCHOR.1 + (wy - ay))
}

/// Metres between two (lon, lat) points.
pub fn distance(a: (f64, f64), b: (f64, f64)) -> f64 {
    let x = (b.0 - a.0).to_radians() * f64::midpoint(a.1, b.1).to_radians().cos();
    let y = (b.1 - a.1).to_radians();
    (x * x + y * y).sqrt() * R
}

/// Initial bearing a → b, degrees true.
pub fn bearing(a: (f64, f64), b: (f64, f64)) -> f64 {
    let x = (b.0 - a.0).to_radians() * f64::midpoint(a.1, b.1).to_radians().cos();
    let y = (b.1 - a.1).to_radians();
    (x.atan2(y).to_degrees() + 360.0) % 360.0
}

/// Moves `p` by `m` metres along `brg` degrees.
pub fn offset(from: (f64, f64), brg: f64, metres: f64) -> (f64, f64) {
    let ang = metres / R;
    let (sin, cos) = brg.to_radians().sin_cos();
    (
        from.0 + (ang * sin / from.1.to_radians().cos()).to_degrees(),
        from.1 + (ang * cos).to_degrees(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn anchor_round_trips() {
        let (lon, lat) = px(1236.0, 542.0);
        assert!((lat - 10.609_90).abs() < 1e-9);
        assert!((lon - 7.447_48).abs() < 1e-9);
    }

    #[test]
    fn to_px_inverts_px() {
        let (lon, lat) = px(321.0, 765.0);
        let (x, y) = to_px(lon, lat);
        assert!(
            (x - 321.0).abs() < 1e-6 && (y - 765.0).abs() < 1e-6,
            "{x} {y}"
        );
    }

    #[test]
    fn one_hundred_px_is_two_hundred_metres() {
        let d = distance(px(0.0, 0.0), px(100.0, 0.0));
        assert!((d - 200.0).abs() < 0.5, "{d}");
    }

    #[test]
    fn bearing_and_offset_agree() {
        let a = px(500.0, 500.0);
        let b = offset(a, 90.0, 100.0);
        assert!((bearing(a, b) - 90.0).abs() < 0.01);
        assert!((distance(a, b) - 100.0).abs() < 0.01);
    }
}
