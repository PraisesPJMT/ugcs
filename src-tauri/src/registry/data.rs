//! Simulated registry contents (mirrors `src/services/sim/registry.ts`).

use super::{
    Component, DeviceInfo, DeviceMetric, DeviceState, DeviceType, DiscoveredSystem,
    DiscoveryStatus, LinkConfig, LinkInfo, LinkKind, LinkProtocol, LinkStatus, MetricLevel,
    VehicleRecord,
};
use crate::vehicle::types::{VehicleCategory, VehicleInfo};

const DAY_MS: f64 = 86_400_000.0;

/// Where a simulated vehicle is heard: vehicle id, SYS id, link id, link label,
/// `MAV_TYPE`, note shown instead of the SYS id.
type Known = (
    &'static str,
    u8,
    &'static str,
    &'static str,
    u8,
    Option<&'static str>,
);

const KNOWN: &[Known] = &[
    ("survey-01", 1, "udp-14550", "UDP 14550", 2, None),
    ("ranger-fw", 2, "tcp-sitl", "TCP SITL", 1, None),
    ("rover-03", 3, "udp-14550", "UDP 14550", 10, None),
    ("reef-rov", 4, "udp-14551", "UDP 14551", 12, Some("tether")),
];

fn s(v: &str) -> String {
    v.to_owned()
}

/// The running fleet plus the vehicles kept by their profile while offline.
pub fn records(fleet: &[VehicleInfo], now: f64) -> Vec<VehicleRecord> {
    let mut out: Vec<VehicleRecord> = fleet
        .iter()
        .map(|v| {
            let k = KNOWN.iter().find(|k| k.0 == v.id);
            VehicleRecord {
                vehicle_id: v.id.clone(),
                name: v.name.clone(),
                category: v.category,
                firmware: v.firmware.clone(),
                sys_id: k.map(|k| k.1),
                link_id: k.map(|k| s(k.2)),
                note: k.and_then(|k| k.5.map(s)),
                connected: true,
                last_seen: Some(now),
                mission_name: None,
            }
        })
        .collect();
    out.push(VehicleRecord {
        vehicle_id: s("heron-vt"),
        name: s("Heron-VT"),
        category: VehicleCategory::Vtol,
        firmware: s("ArduPlane 4.5.7"),
        sys_id: None,
        link_id: None,
        note: None,
        connected: false,
        last_seen: Some(now - 3.0 * DAY_MS),
        mission_name: Some(s("Pipeline survey")),
    });
    out
}

#[allow(clippy::too_many_arguments)]
fn link(
    id: &str,
    name: &str,
    short: &str,
    detail: &str,
    kind: LinkKind,
    address: &str,
    status: LinkStatus,
    traffic: Option<(f64, f64, u32)>,
    auto_connect: bool,
) -> LinkInfo {
    LinkInfo {
        id: s(id),
        name: s(name),
        short: s(short),
        detail: s(detail),
        kind,
        address: s(address),
        status,
        latency_ms: traffic.map(|t| t.0),
        msg_per_s: traffic.map(|t| t.1),
        vehicles: traffic.map_or(0, |t| t.2),
        idle_s: None,
        auto_connect,
    }
}

pub fn links() -> Vec<LinkInfo> {
    vec![
        link(
            "udp-14550",
            "UDP 14550",
            "UDP 14550",
            "Telemetry radio bridge · MAVLink 2",
            LinkKind::Udp,
            "udp://0.0.0.0:14550",
            LinkStatus::Connected,
            Some((42.0, 312.0, 2)),
            true,
        ),
        link(
            "serial-sik",
            "Serial · SiK radio",
            "COM3",
            "/dev/ttyUSB0 · 57 600 baud",
            LinkKind::Serial,
            "COM3 · 57600 8N1",
            LinkStatus::Standby,
            None,
            false,
        ),
        link(
            "tcp-sitl",
            "TCP SITL",
            "TCP 5760",
            "Simulator on this computer",
            LinkKind::Tcp,
            "tcp://127.0.0.1:5760",
            LinkStatus::Connected,
            Some((1.0, 118.0, 1)),
            true,
        ),
        link(
            "udp-14551",
            "UDP 14551 · ROV tether",
            "UDP 14551",
            "Fathom-X tether interface",
            LinkKind::Udp,
            "udp://192.168.2.1:14551",
            LinkStatus::Connected,
            Some((42.0, 96.0, 1)),
            true,
        ),
    ]
}

/// Link row for a saved configuration.
pub fn link_from_config(c: &LinkConfig, id: &str) -> LinkInfo {
    let (address, short) = match c.kind {
        LinkKind::Serial => (
            format!("{} · {} 8N1", c.address, c.baud.unwrap_or(57_600)),
            c.address.clone(),
        ),
        k => {
            let port = c.port.unwrap_or(0);
            (
                format!("{}://{}:{port}", k.scheme(), c.address),
                format!("{} {port}", k.scheme().to_uppercase()),
            )
        }
    };
    let protocol = match c.protocol {
        LinkProtocol::Mavlink2 => "MAVLink 2",
        LinkProtocol::Mavlink1 => "MAVLink 1",
        LinkProtocol::Mavlink2Only => "MAVLink 2 only",
    };
    LinkInfo {
        id: s(id),
        name: c.name.clone(),
        short,
        detail: if c.forward {
            format!("{protocol} · forwarding to UDP 14560")
        } else {
            s(protocol)
        },
        kind: c.kind,
        address,
        status: if c.auto_connect {
            LinkStatus::Connected
        } else {
            LinkStatus::Standby
        },
        latency_ms: None,
        msg_per_s: None,
        vehicles: 0,
        idle_s: None,
        auto_connect: c.auto_connect,
    }
}

fn comp(name: &str, comp_id: u8) -> Component {
    Component {
        name: s(name),
        comp_id,
    }
}

fn category_name(c: VehicleCategory) -> &'static str {
    match c {
        VehicleCategory::Multirotor => "Multirotor",
        VehicleCategory::Helicopter => "Helicopter",
        VehicleCategory::FixedWing => "Fixed-wing",
        VehicleCategory::Vtol => "VTOL",
        VehicleCategory::UgvWheeled | VehicleCategory::UgvTracked => "Ground vehicle",
        VehicleCategory::SurfaceVessel => "Surface vessel",
        VehicleCategory::Rov => "ROV",
        VehicleCategory::Submarine => "Submarine",
    }
}

/// Systems heard on the links: every fleet vehicle plus one unidentified system.
pub fn discovery(fleet: &[VehicleInfo]) -> Vec<DiscoveredSystem> {
    let mut out: Vec<DiscoveredSystem> = fleet
        .iter()
        .filter_map(|v| {
            let k = KNOWN.iter().find(|k| k.0 == v.id)?;
            let mut components = vec![comp("Autopilot", 1)];
            if v.capabilities.contains(&"camera") {
                components.push(comp("Camera · Sony FCB", 100));
            }
            if v.capabilities.contains(&"gimbal") {
                components.push(comp("Gimbal · 3-axis", 154));
            }
            let category = serde_json::to_value(v.category)
                .ok()
                .and_then(|c| c.as_str().map(s))
                .unwrap_or_else(|| s("generic"));
            Some(DiscoveredSystem {
                id: format!("sys-{}", k.1),
                name: v.name.clone(),
                category,
                description: format!("{} · {}", category_name(v.category), v.firmware),
                sys_id: k.1,
                mav_type: k.4,
                link: s(k.3),
                status: DiscoveryStatus::Known,
                vehicle_id: Some(v.id.clone()),
                components,
            })
        })
        .collect();
    out.push(DiscoveredSystem {
        id: s("sys-7"),
        name: s("Unknown system"),
        category: s("generic"),
        description: s("MAV_TYPE 10 · PX4 1.15"),
        sys_id: 7,
        mav_type: 10,
        link: s("UDP 14550"),
        status: DiscoveryStatus::New,
        vehicle_id: None,
        components: vec![comp("Autopilot", 1)],
    });
    out
}

#[allow(clippy::too_many_arguments)]
fn metric(
    id: &str,
    icon: &str,
    label: &str,
    meta: &str,
    value: &str,
    unit: &str,
    level: MetricLevel,
    bar: Option<f64>,
) -> DeviceMetric {
    DeviceMetric {
        id: s(id),
        icon: s(icon),
        label: s(label),
        meta: s(meta),
        value: s(value),
        unit: s(unit),
        level,
        bar,
    }
}

fn kv(rows: &[(&str, &str)]) -> Vec<(String, String)> {
    rows.iter().map(|(k, v)| (s(k), s(v))).collect()
}

#[allow(clippy::too_many_lines)] // static catalogue
pub fn devices() -> Vec<DeviceInfo> {
    use MetricLevel::{Caution, Nominal, Warning};
    let on = Some(s("survey-01"));
    let dev = |id: &str, name: &str, model: &str, icon: &str, kind, source: &str, caps: &[&str]| {
        DeviceInfo {
            id: s(id),
            name: s(name),
            model: s(model),
            icon: s(icon),
            kind,
            source: s(source),
            capabilities: caps.iter().map(|c| s(c)).collect(),
            state: DeviceState::Available,
            plugin: false,
            vehicle_id: on.clone(),
            metrics: Vec::new(),
            details: Vec::new(),
            advice: None,
        }
    };
    vec![
        DeviceInfo {
            metrics: vec![
                metric(
                    "fps",
                    "video",
                    "Frame rate",
                    "expected 30",
                    "30",
                    "fps",
                    Nominal,
                    Some(1.0),
                ),
                metric(
                    "latency",
                    "clock",
                    "Latency",
                    "RTSP · H.265",
                    "120",
                    "ms",
                    Nominal,
                    None,
                ),
            ],
            details: kv(&[
                ("Stream", "rtsp://…:8554/main"),
                ("Bound to", "Survey-01 · Gimbal"),
                ("Controls shown", "Photo, video, zoom, focus"),
            ]),
            ..dev(
                "eo-main",
                "EO · Main",
                "Sony FCB-EV9520",
                "camera",
                DeviceType::Camera,
                "MAVLink camera v2",
                &["photo", "video", "zoom 30×", "focus"],
            )
        },
        DeviceInfo {
            state: DeviceState::Degraded,
            metrics: vec![
                metric(
                    "fps",
                    "video",
                    "Frame rate",
                    "expected 30",
                    "9",
                    "fps",
                    Caution,
                    Some(0.3),
                ),
                metric(
                    "latency",
                    "clock",
                    "Latency",
                    "RTSP · H.264",
                    "140",
                    "ms",
                    Nominal,
                    None,
                ),
                metric(
                    "temp",
                    "thermometer",
                    "Core temp",
                    "limit 70",
                    "48",
                    "°C",
                    Nominal,
                    Some(48.0 / 70.0),
                ),
            ],
            details: kv(&[
                ("Stream", "rtsp://…:8554/thermal"),
                ("Bound to", "Survey-01 · Gimbal"),
                ("Controls shown", "Palette, spot, FFC"),
                ("Hidden", "Zoom, focus, on-device rec"),
            ]),
            advice: Some(s(
                "Frame rate dropped after link change. Try the H.265 substream.",
            )),
            ..dev(
                "thermal",
                "Thermal",
                "FLIR Boson 640",
                "thermometer",
                DeviceType::Camera,
                "RTSP · 192.168.1.20",
                &["video", "palette", "spot meter"],
            )
        },
        DeviceInfo {
            metrics: vec![metric(
                "pitch",
                "move",
                "Pitch",
                "range −90 … 30",
                "−32",
                "°",
                Nominal,
                None,
            )],
            details: kv(&[
                ("Mount", "Survey-01 · COMP 154"),
                ("Controls shown", "Pitch, yaw, ROI, follow"),
            ]),
            ..dev(
                "gimbal",
                "Gimbal",
                "3-axis · Gremsy T7",
                "move",
                DeviceType::Gimbal,
                "MAVLink gimbal v2",
                &["pitch", "yaw", "roll", "ROI", "follow"],
            )
        },
        DeviceInfo {
            plugin: true,
            metrics: vec![metric(
                "bays",
                "puzzle",
                "Bays loaded",
                "of 2",
                "2",
                "",
                Nominal,
                Some(1.0),
            )],
            details: kv(&[
                ("Plugin", "Acme Payloads 1.2.0"),
                ("Output", "Servo 9"),
                ("Controls shown", "Arm, release"),
            ]),
            ..dev(
                "dropper",
                "Dropper v2",
                "Plugin · Acme Payloads",
                "puzzle",
                DeviceType::Payload,
                "Plugin · servo 9",
                &["arm", "release", "2 bays"],
            )
        },
        DeviceInfo {
            metrics: vec![metric(
                "rate",
                "scan",
                "Point rate",
                "k pts/s",
                "200",
                "k/s",
                Nominal,
                None,
            )],
            details: kv(&[("Source", "udp://…:56001"), ("Controls shown", "Status")]),
            ..dev(
                "lidar",
                "LiDAR",
                "Livox Mid-360",
                "scan",
                DeviceType::Sensor,
                "UDP · 56001",
                &["point rate", "status"],
            )
        },
        DeviceInfo {
            state: DeviceState::Stale,
            metrics: vec![metric(
                "age",
                "clock",
                "Last value",
                "expected 1 Hz",
                "14",
                "s ago",
                Caution,
                None,
            )],
            details: kv(&[
                ("Source", "NAMED_VALUE_FLOAT"),
                ("Controls shown", "Readouts only"),
            ]),
            ..dev(
                "gas",
                "Gas sensor",
                "SGX · 4 gas",
                "activity",
                DeviceType::Sensor,
                "MAVLink named float",
                &["CO", "H₂S", "O₂", "LEL"],
            )
        },
        DeviceInfo {
            state: DeviceState::Lost,
            vehicle_id: None,
            metrics: vec![metric(
                "age",
                "clock",
                "Last frame",
                "RTSP · H.264",
                "6",
                "min ago",
                Warning,
                None,
            )],
            details: kv(&[
                ("Stream", "rtsp://10.0.0.31/live"),
                ("Bound to", "None · direct device"),
            ]),
            advice: Some(s(
                "No frames since 08:35. Check power and network at the tripod.",
            )),
            ..dev(
                "ground-cam",
                "Ground cam",
                "Tripod · not on vehicle",
                "video",
                DeviceType::Camera,
                "RTSP · 10.0.0.31",
                &["video only"],
            )
        },
    ]
}
