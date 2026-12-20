//! `SimulatedVehicle`: flies its mission with simple kinematics so every
//! screen can be exercised without hardware. Deterministic (no RNG).

use super::VehicleAdapter;
use super::geo;
use super::types::{
    Alert, AlertLevel, Battery, CommandKind, CommandResult, CommandState, Gnss, Home, Link,
    LinkStateKind, Mission, MissionItem, MissionItemKind, MissionSync, SessionEvent, Target,
    Telemetry, VehicleCategory, VehicleInfo, VehicleProfile, Wind,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Phase {
    Auto,
    Hold,
    Rtl,
    Land,
    Landed,
}

pub struct SimulatedVehicle {
    info: VehicleInfo,
    mission: Mission,
    pos: (f64, f64),
    alt: f64,
    heading: f64,
    speed: f64,
    roll: f64,
    armed: bool,
    phase: Phase,
    battery_pct: f64,
    dist_flown: f64,
    flight_time: f64,
    clock_ms: f64,
    link_lost_for: f64,
    alerts: Vec<Alert>,
}

const CRUISE: f64 = 12.0;

fn route_length(items: &[MissionItem]) -> f64 {
    items
        .iter()
        .filter_map(MissionItem::position)
        .collect::<Vec<_>>()
        .windows(2)
        .map(|w| geo::distance(w[0], w[1]))
        .sum()
}

fn survey_mission() -> Mission {
    let p = |x, y| geo::px(x, y);
    let mut items = vec![
        MissionItem::new(1, MissionItemKind::Takeoff)
            .at(p(680.0, 600.0))
            .alt(60.0),
    ];
    let wps = [
        (2, 680.0, 380.0),
        (3, 900.0, 260.0),
        (4, 1080.0, 380.0),
        (5, 1080.0, 600.0),
        (6, 1230.0, 660.0),
        (7, 1240.0, 430.0),
        (8, 1240.0, 210.0),
        (9, 1020.0, 120.0),
    ];
    for (seq, x, y) in wps {
        let mut it = MissionItem::new(seq, MissionItemKind::Waypoint)
            .at(p(x, y))
            .alt(60.0)
            .speed(CRUISE);
        it.hold_s = Some(0.0);
        items.push(it);
    }
    items.push(MissionItem::new(10, MissionItemKind::ChangeSpeed).speed(8.0));
    items.push(MissionItem::new(11, MissionItemKind::CameraTrigger).param("Distance 20 m"));
    let mut w12 = MissionItem::new(12, MissionItemKind::Waypoint)
        .at(p(800.0, 140.0))
        .alt(60.0)
        .speed(8.0);
    w12.hold_s = Some(0.0);
    items.push(w12);
    items.push(MissionItem::new(13, MissionItemKind::Rtl));
    items.push(
        MissionItem::new(14, MissionItemKind::Land)
            .at(p(800.0, 140.0))
            .alt(0.0),
    );
    let total = route_length(&items);
    Mission {
        id: "survey-north-field".into(),
        name: "Survey north field".into(),
        items,
        geofence: Some(vec![
            p(600.0, 70.0),
            p(1320.0, 70.0),
            p(1340.0, 740.0),
            p(600.0, 750.0),
        ]),
        home: p(718.0, 620.0),
        current_seq: 2,
        sync: MissionSync::InSync,
        total_dist_m: total,
        remaining_s: 0.0,
    }
}

impl SimulatedVehicle {
    /// The rotorcraft reference vehicle (OPS-01), airborne on its survey.
    pub fn rotorcraft() -> Self {
        let mission = survey_mission();
        let start = mission.items[0].position().unwrap_or(mission.home);
        Self {
            info: VehicleInfo {
                id: "survey-01".into(),
                name: "Survey-01".into(),
                category: VehicleCategory::Multirotor,
                profile: VehicleProfile::Rotorcraft,
                description: "Multirotor · ArduPilot".into(),
                firmware: "ArduCopter 4.5.7".into(),
                capabilities: vec![
                    "attitude",
                    "heading",
                    "groundspeed",
                    "airspeed",
                    "altitude",
                    "battery",
                    "gnss",
                    "link",
                    "wind",
                    "mission",
                    "camera",
                    "gimbal",
                    "cmd.arm",
                    "cmd.takeoff",
                    "cmd.land",
                    "cmd.rtl",
                    "cmd.hold",
                    "cmd.goto",
                ],
                modes: None,
            },
            mission,
            pos: start,
            alt: 60.0,
            heading: 0.0,
            speed: CRUISE,
            roll: 0.0,
            armed: true,
            phase: Phase::Auto,
            battery_pct: 88.0,
            dist_flown: 0.0,
            flight_time: 20.0,
            clock_ms: 1_796_632_866_000.0, // 2026-12-07 08:41:06 UTC
            link_lost_for: 0.0,
            alerts: vec![Alert {
                id: "wind".into(),
                vehicle_id: "survey-01".into(),
                level: AlertLevel::Caution,
                message: "Wind 9.8 m/s exceeds planned limit of 8.0 m/s".into(),
                source: "Weather".into(),
                time: 1_796_632_806_000.0,
                acknowledged: false,
                summary: Some("Wind exceeds planned limit".into()),
                detail: Some("9.8 > 8.0 m/s".into()),
            }],
        }
    }

    fn target(&self) -> Option<(f64, f64)> {
        match self.phase {
            Phase::Rtl => Some(self.mission.home),
            Phase::Auto => self
                .mission
                .items
                .iter()
                .find(|i| i.seq == self.mission.current_seq)
                .and_then(MissionItem::position),
            _ => None,
        }
    }

    fn advance_item(&mut self) {
        let t = self.flight_time;
        if let Some(it) = self
            .mission
            .items
            .iter_mut()
            .find(|i| i.seq == self.mission.current_seq)
        {
            it.passed_s = Some(t);
        }
        self.mission.current_seq += 1;
        // Non-positional items complete immediately.
        while let Some(it) = self
            .mission
            .items
            .iter_mut()
            .find(|i| i.seq == self.mission.current_seq)
        {
            match it.kind {
                MissionItemKind::ChangeSpeed | MissionItemKind::CameraTrigger => {
                    it.passed_s = Some(t);
                    self.mission.current_seq += 1;
                }
                MissionItemKind::Rtl => {
                    self.phase = Phase::Rtl;
                    break;
                }
                _ => break,
            }
        }
        if self
            .mission
            .items
            .iter()
            .all(|i| i.seq != self.mission.current_seq)
        {
            self.phase = Phase::Land;
        }
    }

    pub fn set_link_lost(&mut self, lost: bool) {
        self.link_lost_for = if lost { 0.001 } else { 0.0 };
    }
}

impl VehicleAdapter for SimulatedVehicle {
    fn id(&self) -> &str {
        &self.info.id
    }

    fn info(&self) -> VehicleInfo {
        self.info.clone()
    }

    fn mission(&self) -> Option<Mission> {
        Some(self.mission.clone())
    }

    fn load_mission(&mut self, items: Vec<MissionItem>) -> Result<Mission, String> {
        if self.link_lost_for > 0.0 {
            return Err("Link lost: the vehicle did not acknowledge the mission".into());
        }
        self.mission.total_dist_m = route_length(&items);
        self.mission.items = items;
        self.mission.sync = MissionSync::InSync;
        Ok(self.mission.clone())
    }

    fn alerts(&self) -> Vec<Alert> {
        self.alerts.clone()
    }

    fn events(&self) -> Vec<SessionEvent> {
        let at = |min: f64| self.clock_ms - min * 60_000.0;
        let ev = |id: &str, t: f64, title: &str, detail: &str| SessionEvent {
            id: id.into(),
            vehicle_id: self.info.id.clone(),
            time: t,
            title: title.into(),
            detail: detail.into(),
        };
        vec![
            ev("upload", at(10.0), "Mission uploaded", "verified"),
            ev("armed", at(30.0), "Armed", "checklist complete"),
            ev(
                "link",
                at(39.0),
                "Link established",
                "UDP 14550 · MAVLink 2",
            ),
        ]
    }

    fn acknowledge(&mut self, alert_id: &str) {
        for a in &mut self.alerts {
            if a.id == alert_id {
                a.acknowledged = true;
            }
        }
    }

    fn reconnect(&mut self) {
        self.set_link_lost(false);
    }

    fn step(&mut self, dt: f64) {
        self.clock_ms += dt * 1000.0;
        if self.link_lost_for > 0.0 {
            self.link_lost_for += dt;
            return; // Frozen from the ground station's point of view.
        }
        if !self.armed || self.phase == Phase::Landed {
            self.speed = 0.0;
            return;
        }
        self.flight_time += dt;
        self.battery_pct = (self.battery_pct - dt * 0.02).max(0.0);
        match self.phase {
            Phase::Hold => {
                self.speed = 0.0;
                self.roll *= 0.9;
            }
            Phase::Land | Phase::Landed => {
                self.speed = 0.0;
                self.alt = (self.alt - 1.5 * dt).max(0.0);
                if self.alt <= 0.0 {
                    self.phase = Phase::Landed;
                    self.armed = false;
                }
            }
            Phase::Auto | Phase::Rtl => {
                let Some(tgt) = self.target() else {
                    self.phase = Phase::Hold;
                    return;
                };
                let brg = geo::bearing(self.pos, tgt);
                let turn = ((brg - self.heading + 540.0) % 360.0) - 180.0;
                self.heading = (self.heading + turn.clamp(-45.0 * dt, 45.0 * dt) + 360.0) % 360.0;
                self.roll = (turn / 3.0).clamp(-25.0, 25.0);
                let cruise = self
                    .mission
                    .items
                    .iter()
                    .filter(|i| i.seq <= self.mission.current_seq)
                    .filter_map(|i| i.speed)
                    .next_back()
                    .unwrap_or(CRUISE);
                self.speed += (cruise - self.speed).clamp(-2.0 * dt, 2.0 * dt);
                let step = self.speed * dt;
                let d = geo::distance(self.pos, tgt);
                if d <= step.max(2.0) {
                    self.pos = tgt;
                    if self.phase == Phase::Rtl {
                        self.phase = Phase::Land;
                    } else {
                        self.advance_item();
                    }
                } else {
                    self.pos = geo::offset(self.pos, brg, step);
                }
                self.dist_flown += step;
            }
        }
    }

    fn telemetry(&self) -> Telemetry {
        let lost = self.link_lost_for > 0.0;
        let t = self.flight_time;
        let phase_mode = match self.phase {
            Phase::Auto => ("AUTO · Mission", "AUTO"),
            Phase::Hold => ("LOITER · Hold", "LOITER"),
            Phase::Rtl => ("RTL · Return", "RTL"),
            Phase::Land | Phase::Landed => ("LAND", "LAND"),
        };
        let tgt = self.target();
        Telemetry {
            vehicle_id: self.info.id.clone(),
            time: self.clock_ms,
            link: Link {
                state: if lost {
                    LinkStateKind::Lost
                } else {
                    LinkStateKind::Connected
                },
                transport: "UDP 14550".into(),
                latency_ms: 42,
                rssi_dbm: -62.0 + (t * 0.3).sin(),
                loss_pct: 0.4,
                quality_pct: 98,
                lost_for_s: self.link_lost_for,
            },
            armed: self.armed,
            mode: phase_mode.0.into(),
            mode_short: phase_mode.1.into(),
            lat: self.pos.1,
            lon: self.pos.0,
            alt_amsl: crate::plan::HOME_AMSL + self.alt,
            alt_rel: Some(self.alt + (t * 0.3).sin() * 0.4),
            depth: None,
            heading: self.heading,
            roll: Some(self.roll + (t * 0.7).sin() * 1.5),
            pitch: Some(-self.speed * 0.25 + (t * 0.5).sin()),
            ground_speed: self.speed,
            air_speed: Some(self.speed + 0.7),
            climb_rate: Some((t * 0.3).cos() * 0.12),
            course_over_ground: Some(self.heading),
            throttle_pct: 40.0 + self.speed * 0.5,
            battery: Some(Battery {
                pct: self.battery_pct,
                voltage: 19.8 + self.battery_pct * 0.04,
                remaining_s: self.battery_pct * 9.7,
            }),
            gnss: Some(Gnss {
                fix: "RTK fixed".into(),
                sats: 18,
                hdop: 0.7,
            }),
            wind: Some(Wind {
                speed: 9.8 + (t * 0.1).sin() * 0.4,
                gust: 12.1,
                dir: 250.0,
            }),
            target: Target {
                speed: Some(if self.phase == Phase::Auto {
                    CRUISE
                } else {
                    0.0
                }),
                alt: Some(60.0),
                heading: tgt.map(|p| geo::bearing(self.pos, p)),
            },
            home: Home {
                dist_m: geo::distance(self.pos, self.mission.home),
                bearing: geo::bearing(self.pos, self.mission.home),
            },
            dist_flown_m: self.dist_flown,
            flight_time_s: t,
            vtol_regime: None,
            extra: None,
        }
    }

    fn command(&mut self, cmd: CommandKind) -> CommandResult {
        let lost = self.link_lost_for > 0.0;
        let (ok, text) = if lost {
            (false, "No response")
        } else {
            match cmd {
                CommandKind::Arm => {
                    self.armed = true;
                    (true, "Armed")
                }
                CommandKind::Disarm if self.alt > 0.5 => (false, "Rejected: airborne"),
                CommandKind::Disarm => {
                    self.armed = false;
                    (true, "Disarmed")
                }
                CommandKind::Takeoff => {
                    self.phase = Phase::Auto;
                    (true, "Take off accepted")
                }
                CommandKind::Land => {
                    self.phase = Phase::Land;
                    (true, "Land accepted")
                }
                CommandKind::Rtl => {
                    self.phase = Phase::Rtl;
                    (true, "Return accepted")
                }
                CommandKind::Hold | CommandKind::Pause | CommandKind::Stop => {
                    self.phase = Phase::Hold;
                    (
                        true,
                        if cmd == CommandKind::Pause {
                            "Mission paused"
                        } else {
                            "Holding position"
                        },
                    )
                }
                CommandKind::Resume => {
                    self.phase = Phase::Auto;
                    (true, "Mission resumed")
                }
                CommandKind::EmergencyStop => {
                    self.armed = false;
                    self.phase = Phase::Landed;
                    (true, "Emergency stop sent")
                }
                CommandKind::Goto
                | CommandKind::SetMode
                | CommandKind::Surface
                | CommandKind::Start
                | CommandKind::Dive
                | CommandKind::Transition
                | CommandKind::SetRoi
                | CommandKind::SetHome => (true, "Accepted"),
            }
        };
        CommandResult {
            command: cmd,
            state: if lost {
                CommandState::TimedOut
            } else if ok {
                CommandState::Accepted
            } else {
                CommandState::Rejected
            },
            text: text.into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flies_the_mission_forward() {
        let mut v = SimulatedVehicle::rotorcraft();
        let start = v.mission.current_seq;
        for _ in 0..(60 * 10) {
            v.step(0.1);
        }
        assert!(v.mission.current_seq > start);
        assert!(v.telemetry().dist_flown_m > 400.0);
    }

    #[test]
    fn hold_stops_and_link_loss_freezes() {
        let mut v = SimulatedVehicle::rotorcraft();
        assert_eq!(v.command(CommandKind::Hold).state, CommandState::Accepted);
        for _ in 0..50 {
            v.step(0.1);
        }
        assert!(v.telemetry().ground_speed.abs() < 1e-9);
        v.set_link_lost(true);
        let before = v.telemetry().lat;
        v.step(1.0);
        assert!((v.telemetry().lat - before).abs() < 1e-12);
        assert_eq!(v.command(CommandKind::Rtl).state, CommandState::TimedOut);
    }

    #[test]
    fn disarm_is_rejected_in_flight() {
        let mut v = SimulatedVehicle::rotorcraft();
        assert_eq!(v.command(CommandKind::Disarm).state, CommandState::Rejected);
    }
}
