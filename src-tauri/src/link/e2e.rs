//! End-to-end over UDP against a minimal fake autopilot: discovery,
//! commands with acknowledgements, mission download and upload.

use std::net::{SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use mavlink::dialects::ardupilotmega::{
    COMMAND_ACK_DATA, HEARTBEAT_DATA, MISSION_ACK_DATA, MISSION_COUNT_DATA, MISSION_ITEM_INT_DATA,
    MISSION_REQUEST_INT_DATA, MavAutopilot, MavCmd, MavFrame, MavMessage, MavMissionResult,
    MavModeFlag, MavResult, MavType,
};
use mavlink::{MavHeader, MavlinkVersion};

use super::LinkManager;
use crate::registry::{LinkConfig, LinkKind, LinkProtocol};
use crate::vehicle::service::VehicleService;
use crate::vehicle::types::{CommandKind, CommandState, MissionItem, MissionItemKind};

const SYS: u8 = 3;

fn encode(msg: &MavMessage, seq: u8) -> Vec<u8> {
    let mut buf = Vec::new();
    mavlink::write_versioned_msg(
        &mut buf,
        MavlinkVersion::V2,
        MavHeader {
            system_id: u32::from(SYS),
            component_id: 1,
            sequence: seq,
        },
        msg,
    )
    .unwrap();
    buf
}

fn decode(bytes: &[u8]) -> Option<MavMessage> {
    let mut r = mavlink::MavlinkReader::new(bytes);
    r.read_any_message::<MavMessage>().ok().map(|(_, m)| m)
}

/// Answers like a tiny ArduCopter: armed state, acks, a 2-item mission (+home).
#[allow(clippy::too_many_lines)]
fn fake_autopilot(port: u16, stop: Arc<AtomicBool>) -> Arc<Mutex<Vec<MISSION_ITEM_INT_DATA>>> {
    let sock = UdpSocket::bind("127.0.0.1:0").unwrap();
    sock.set_read_timeout(Some(Duration::from_millis(50)))
        .unwrap();
    let gcs: SocketAddr = ([127, 0, 0, 1], port).into();
    let item = |seq: u16, lat: i32| MISSION_ITEM_INT_DATA {
        seq,
        x: lat,
        y: -1_275_000,
        z: 40.0,
        command: MavCmd::MAV_CMD_NAV_WAYPOINT,
        frame: MavFrame::MAV_FRAME_GLOBAL_RELATIVE_ALT_INT,
        autocontinue: 1,
        ..MISSION_ITEM_INT_DATA::DEFAULT
    };
    let stored = Arc::new(Mutex::new(vec![
        item(0, 515_000_000),
        item(1, 515_010_000),
        item(2, 515_020_000),
    ]));
    let out = stored.clone();
    std::thread::spawn(move || {
        let mut seq = 0u8;
        let mut armed = false;
        let mut incoming: Vec<MISSION_ITEM_INT_DATA> = Vec::new();
        let mut expect = 0u16;
        let mut last_hb: Option<Instant> = None;
        let mut buf = [0u8; 600];
        while !stop.load(Ordering::Relaxed) {
            let mut send = |m: MavMessage| {
                seq = seq.wrapping_add(1);
                let _ = sock.send_to(&encode(&m, seq), gcs);
            };
            if last_hb.is_none_or(|t| t.elapsed() > Duration::from_millis(200)) {
                last_hb = Some(Instant::now());
                send(MavMessage::HEARTBEAT(HEARTBEAT_DATA {
                    custom_mode: 4,
                    mavtype: MavType::MAV_TYPE_QUADROTOR,
                    autopilot: MavAutopilot::MAV_AUTOPILOT_ARDUPILOTMEGA,
                    base_mode: if armed {
                        MavModeFlag::MAV_MODE_FLAG_SAFETY_ARMED
                    } else {
                        MavModeFlag::empty()
                    },
                    ..HEARTBEAT_DATA::DEFAULT
                }));
            }
            let Ok((n, _)) = sock.recv_from(&mut buf) else {
                continue;
            };
            let Some(msg) = decode(&buf[..n]) else {
                continue;
            };
            match msg {
                MavMessage::COMMAND_LONG(c) => {
                    if c.command == MavCmd::MAV_CMD_COMPONENT_ARM_DISARM {
                        armed = c.param1 > 0.5;
                    }
                    let result = if c.command == MavCmd::MAV_CMD_NAV_TAKEOFF && !armed {
                        MavResult::MAV_RESULT_DENIED
                    } else {
                        MavResult::MAV_RESULT_ACCEPTED
                    };
                    send(MavMessage::COMMAND_ACK(COMMAND_ACK_DATA {
                        command: c.command,
                        result,
                    }));
                }
                MavMessage::MISSION_REQUEST_LIST(_) => {
                    let count = u16::try_from(out.lock().unwrap().len()).unwrap();
                    send(MavMessage::MISSION_COUNT(MISSION_COUNT_DATA {
                        count,
                        target_system: 255,
                        target_component: 190,
                    }));
                }
                MavMessage::MISSION_REQUEST_INT(r) => {
                    let it = out.lock().unwrap()[usize::from(r.seq)].clone();
                    send(MavMessage::MISSION_ITEM_INT(it));
                }
                MavMessage::MISSION_COUNT(c) => {
                    incoming.clear();
                    expect = c.count;
                    send(MavMessage::MISSION_REQUEST_INT(MISSION_REQUEST_INT_DATA {
                        seq: 0,
                        target_system: 255,
                        target_component: 190,
                    }));
                }
                MavMessage::MISSION_ITEM_INT(i) => {
                    incoming.push(i);
                    let got = u16::try_from(incoming.len()).unwrap();
                    if got < expect {
                        send(MavMessage::MISSION_REQUEST_INT(MISSION_REQUEST_INT_DATA {
                            seq: got,
                            target_system: 255,
                            target_component: 190,
                        }));
                    } else {
                        *out.lock().unwrap() = incoming.clone();
                        send(MavMessage::MISSION_ACK(MISSION_ACK_DATA {
                            target_system: 255,
                            target_component: 190,
                            mavtype: MavMissionResult::MAV_MISSION_ACCEPTED,
                        }));
                    }
                }
                _ => {}
            }
        }
    });
    stored
}

#[test]
fn commands_and_missions_round_trip_with_an_autopilot() {
    let probe = UdpSocket::bind("127.0.0.1:0").unwrap();
    let port = probe.local_addr().unwrap().port();
    drop(probe);
    let vehicles = VehicleService::new();
    let links = LinkManager::new(vehicles.clone(), None);
    links.save_link(&LinkConfig {
        id: None,
        kind: LinkKind::Udp,
        name: "Bench".into(),
        address: "127.0.0.1".into(),
        port: Some(port),
        baud: None,
        protocol: LinkProtocol::Mavlink2,
        auto_connect: true,
        forward: false,
    });
    let stop = Arc::new(AtomicBool::new(false));
    let stored = fake_autopilot(port, stop.clone());
    let id = super::vehicle_id(SYS);

    // Heard, then the mission downloads in the background (home + 2 items).
    let deadline = Instant::now() + Duration::from_secs(10);
    while vehicles.mission(&id).ok().flatten().is_none() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(50));
    }
    let m = vehicles.mission(&id).unwrap().expect("mission downloaded");
    assert_eq!(m.items.len(), 2);
    assert!((m.items[0].lat.unwrap() - 51.501).abs() < 1e-6);
    assert_eq!(vehicles.telemetry(&id).unwrap().mode, "Guided");

    // Takeoff is refused while disarmed (by us, before the vehicle is asked).
    let r = vehicles.command(&id, CommandKind::Takeoff, None).unwrap();
    assert_eq!(r.state, CommandState::Rejected);
    let r = vehicles.command(&id, CommandKind::Arm, None).unwrap();
    assert_eq!(r.state, CommandState::Accepted, "{}", r.text);
    let deadline = Instant::now() + Duration::from_secs(2);
    while !vehicles.telemetry(&id).unwrap().armed && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(50));
    }
    assert!(vehicles.telemetry(&id).unwrap().armed);

    // Upload three items: the vehicle stores home + 3 and we read them back.
    let items: Vec<MissionItem> = (1..=3)
        .map(|k| {
            MissionItem::new(k, MissionItemKind::Waypoint)
                .at((-0.12, 51.5 + f64::from(k) * 0.001))
                .alt(50.0)
        })
        .collect();
    let job = vehicles
        .upload_job(&id, items)
        .unwrap()
        .expect("real upload");
    let progress = Mutex::new(Vec::new());
    let mission = job(&|done, total| progress.lock().unwrap().push((done, total))).unwrap();
    assert_eq!(stored.lock().unwrap().len(), 4);
    assert_eq!(mission.items.len(), 3);
    assert_eq!(progress.lock().unwrap().last(), Some(&(4, 4)));
    stop.store(true, Ordering::Relaxed);
}
