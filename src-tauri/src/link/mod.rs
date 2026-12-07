//! MAVLink links (VEH-02/03/04): the operator's configured UDP/TCP/serial
//! links, a reader thread per open link, the GCS heartbeat, discovery of the
//! systems heard, and a [`vehicle::MavlinkVehicle`] for each autopilot found.
//! The simulator is one more "link" the operator starts and stops.

// Superseded MAVLink messages and frames (REQUEST_DATA_STREAM, MISSION_REQUEST,
// *_INT frames) are still what autopilots in the field send and honour.
#![allow(deprecated)]

pub mod mission;
pub mod modes;
pub mod transport;
pub mod vehicle;

#[cfg(test)]
mod e2e;

use std::collections::{BTreeMap, HashMap};
use std::io;
use std::net::UdpSocket;
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU32, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use mavlink::dialects::ardupilotmega::{
    HEARTBEAT_DATA, MavAutopilot, MavCmd, MavDataStream, MavMessage, MavModeFlag, MavState,
    MavType, REQUEST_DATA_STREAM_DATA,
};
use mavlink::{MavHeader, MavlinkReader, MavlinkVersion, error::MessageReadError};
use tauri::{AppHandle, Emitter};

use crate::registry::{
    Component, DeviceInfo, DiscoveredSystem, DiscoveryStatus, LinkConfig, LinkInfo, LinkKind,
    LinkProtocol, LinkStatus, LinkTestResult, VehicleRecord, data,
};
use crate::storage::Storage;
use crate::vehicle::VehicleAdapter;
use crate::vehicle::service::VehicleService;
use crate::vehicle::sim::SimulatedVehicle;
use transport::{Endpoint, Writer};
use vehicle::{MavlinkVehicle, Shared, classify};

/// UGCS speaks as system 255, component 190 (the usual GCS ids).
pub const GCS_SYSID: u8 = 255;
const GCS_COMPID: u8 = 190;
const TICK: Duration = Duration::from_secs(1);
/// Closed auto-connect links are retried this often.
const RETRY: Duration = Duration::from_secs(5);
/// A link with nothing received for this long shows "no data".
const QUIET: Duration = Duration::from_secs(3);
/// Without position data for this long, ArduPilot is asked to stream again.
const STREAMS_AGAIN: Duration = Duration::from_secs(5);
const TEST_LISTEN: Duration = Duration::from_secs(3);
pub const SIM_LINK: &str = "sim";

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn epoch_ms() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |d| d.as_secs_f64() * 1000.0)
}

fn endpoint(c: &LinkConfig) -> Result<Endpoint, String> {
    match c.kind {
        LinkKind::Udp => Ok(Endpoint::Udp {
            address: c.address.clone(),
            port: c.port.ok_or("UDP needs a port")?,
        }),
        LinkKind::Tcp => Ok(Endpoint::Tcp {
            host: c.address.clone(),
            port: c.port.ok_or("TCP needs a port")?,
        }),
        LinkKind::Serial => Ok(Endpoint::Serial {
            device: c.address.clone(),
            baud: c.baud.unwrap_or(57_600),
        }),
        LinkKind::Sim => Err("The simulator is not a network link".into()),
    }
}

fn version(c: &LinkConfig) -> MavlinkVersion {
    if c.protocol == LinkProtocol::Mavlink1 {
        MavlinkVersion::V1
    } else {
        MavlinkVersion::V2
    }
}

/// An open link: where messages to its vehicles go.
pub struct OpenLink {
    pub id: String,
    pub name: String,
    writer: Writer,
    version: MavlinkVersion,
    seq: AtomicU8,
    stop: AtomicBool,
    received: AtomicU32,
    last_rx: Mutex<Option<Instant>>,
    rate: Mutex<f64>,
    forward: Option<UdpSocket>,
}

impl OpenLink {
    pub fn send(&self, msg: &MavMessage) -> io::Result<()> {
        let header = MavHeader {
            system_id: u32::from(GCS_SYSID),
            component_id: GCS_COMPID,
            sequence: self.seq.fetch_add(1, Ordering::Relaxed),
        };
        let mut buf = Vec::with_capacity(280);
        mavlink::write_versioned_msg(&mut buf, self.version, header, msg)
            .map_err(io::Error::other)?;
        self.writer.send(&buf)
    }

    /// Copies a received message to another GCS on UDP 14560 (link option).
    fn forward(&self, header: MavHeader, msg: &MavMessage) {
        if let Some(sock) = &self.forward {
            let mut buf = Vec::with_capacity(280);
            if mavlink::write_versioned_msg(&mut buf, MavlinkVersion::V2, header, msg).is_ok() {
                let _ = sock.send_to(&buf, ("127.0.0.1", 14560));
            }
        }
    }
}

struct Entry {
    config: LinkConfig,
    /// The operator wants it open (auto-connect, or "Connect now").
    want_open: bool,
    open: Option<Arc<OpenLink>>,
    error: Option<String>,
    last_try: Option<Instant>,
}

/// A system heard on a link (discovery, VEH-04).
struct System {
    mav_type: MavType,
    autopilot: MavAutopilot,
    link_name: String,
    components: BTreeMap<u8, MavType>,
}

struct Inner {
    vehicles: VehicleService,
    db: Option<Storage>,
    app: OnceLock<AppHandle>,
    links: Mutex<Vec<Entry>>,
    systems: Mutex<BTreeMap<u8, System>>,
    ignored: Mutex<Vec<u8>>,
    shared: Mutex<HashMap<String, Arc<Shared>>>,
    seen: Mutex<BTreeMap<String, VehicleRecord>>,
    sim: AtomicBool,
}

/// Owns links and discovery; managed by Tauri, shared with the link threads.
#[derive(Clone)]
pub struct LinkManager {
    inner: Arc<Inner>,
}

fn default_links() -> Vec<LinkConfig> {
    vec![
        LinkConfig {
            id: Some("udp-14550".into()),
            kind: LinkKind::Udp,
            name: "UDP 14550".into(),
            address: "0.0.0.0".into(),
            port: Some(14550),
            baud: None,
            protocol: LinkProtocol::Mavlink2,
            auto_connect: true,
            forward: false,
        },
        LinkConfig {
            id: Some("tcp-5760".into()),
            kind: LinkKind::Tcp,
            name: "TCP SITL".into(),
            address: "127.0.0.1".into(),
            port: Some(5760),
            baud: None,
            protocol: LinkProtocol::Mavlink2,
            auto_connect: false,
            forward: false,
        },
    ]
}

impl LinkManager {
    /// `db` keeps links and the vehicles seen; `None` (tests) keeps them in memory.
    pub fn new(vehicles: VehicleService, db: Option<Storage>) -> Self {
        let configs: Vec<LinkConfig> = db
            .as_ref()
            .and_then(|d| d.links_load().ok())
            .map(|rows| {
                rows.iter()
                    .filter_map(|j| serde_json::from_str(j).ok())
                    .collect::<Vec<LinkConfig>>()
            })
            .filter(|l| !l.is_empty())
            .unwrap_or_else(default_links);
        let seen = db
            .as_ref()
            .and_then(|d| d.vehicles_seen_load().ok())
            .unwrap_or_default()
            .iter()
            .filter_map(|j| serde_json::from_str::<VehicleRecord>(j).ok())
            .map(|r| {
                let mut r = r;
                r.connected = false;
                (r.vehicle_id.clone(), r)
            })
            .collect();
        let links = configs
            .into_iter()
            .map(|config| Entry {
                want_open: config.auto_connect,
                config,
                open: None,
                error: None,
                last_try: None,
            })
            .collect();
        Self {
            inner: Arc::new(Inner {
                vehicles,
                db,
                app: OnceLock::new(),
                links: Mutex::new(links),
                systems: Mutex::new(BTreeMap::new()),
                ignored: Mutex::new(Vec::new()),
                shared: Mutex::new(HashMap::new()),
                seen: Mutex::new(seen),
                sim: AtomicBool::new(false),
            }),
        }
    }

    /// Opens auto-connect links and runs the 1 Hz supervisor.
    pub fn start(&self, app: AppHandle) {
        let _ = self.inner.app.set(app);
        let me = self.clone();
        std::thread::spawn(move || {
            loop {
                me.supervise();
                std::thread::sleep(TICK);
            }
        });
    }

    fn emit<S: serde::Serialize + Clone>(&self, event: &str, payload: S) {
        if let Some(app) = self.inner.app.get() {
            let _ = app.emit(event, payload);
        }
    }

    fn changed(&self) {
        self.emit("registry-changed", ());
    }

    fn persist_links(&self) {
        let Some(db) = &self.inner.db else { return };
        let rows: Vec<(String, String)> = lock(&self.inner.links)
            .iter()
            .filter_map(|e| {
                let id = e.config.id.clone()?;
                Some((id, serde_json::to_string(&e.config).ok()?))
            })
            .collect();
        if let Err(e) = db.links_save(&rows) {
            log::warn!("saving links: {e}");
        }
    }

    /* ------------------------------------------------------------ Supervisor */

    fn supervise(&self) {
        // Open what should be open (auto-connect retries every few seconds).
        let to_open: Vec<LinkConfig> = lock(&self.inner.links)
            .iter_mut()
            .filter(|e| e.want_open && e.open.is_none())
            .filter(|e| e.last_try.is_none_or(|t| t.elapsed() >= RETRY))
            .map(|e| {
                e.last_try = Some(Instant::now());
                e.config.clone()
            })
            .collect();
        for c in to_open {
            self.open(&c);
        }
        let open: Vec<Arc<OpenLink>> = lock(&self.inner.links)
            .iter()
            .filter_map(|e| e.open.clone())
            .collect();
        for l in &open {
            let _ = l.send(&gcs_heartbeat());
            let n = l.received.swap(0, Ordering::Relaxed);
            *lock(&l.rate) = f64::from(n) / TICK.as_secs_f64();
        }
        self.request_streams();
        self.emit("links", self.links());
    }

    /// ArduPilot streams nothing on a fresh link until asked.
    fn request_streams(&self) {
        let shared: Vec<Arc<Shared>> = lock(&self.inner.shared).values().cloned().collect();
        for s in shared {
            let wanted = {
                let st = s.state();
                st.autopilot == MavAutopilot::MAV_AUTOPILOT_ARDUPILOTMEGA
                    && st.wants_streams(STREAMS_AGAIN)
            };
            if !wanted {
                continue;
            }
            for (stream, hz) in [
                (MavDataStream::MAV_DATA_STREAM_EXTENDED_STATUS, 2),
                (MavDataStream::MAV_DATA_STREAM_POSITION, 4),
                (MavDataStream::MAV_DATA_STREAM_EXTRA1, 10),
                (MavDataStream::MAV_DATA_STREAM_EXTRA2, 4),
                (MavDataStream::MAV_DATA_STREAM_EXTRA3, 2),
                (MavDataStream::MAV_DATA_STREAM_RAW_SENSORS, 2),
            ] {
                let _ = s.send(&MavMessage::REQUEST_DATA_STREAM(REQUEST_DATA_STREAM_DATA {
                    req_message_rate: hz,
                    target_system: s.sysid,
                    target_component: s.compid,
                    req_stream_id: stream,
                    start_stop: 1,
                }));
            }
            s.state().mark_streams_requested();
        }
    }

    /* ----------------------------------------------------------------- Links */

    fn open(&self, c: &LinkConfig) {
        let id = c.id.clone().unwrap_or_default();
        let result = endpoint(c).and_then(|e| transport::open(&e).map_err(|e| e.to_string()));
        let mut links = lock(&self.inner.links);
        let Some(entry) = links
            .iter_mut()
            .find(|e| e.config.id.as_deref() == Some(id.as_str()))
        else {
            return;
        };
        match result {
            Ok(opened) => {
                let link = Arc::new(OpenLink {
                    id: id.clone(),
                    name: c.name.clone(),
                    writer: opened.writer,
                    version: version(c),
                    seq: AtomicU8::new(0),
                    stop: AtomicBool::new(false),
                    received: AtomicU32::new(0),
                    last_rx: Mutex::new(None),
                    rate: Mutex::new(0.0),
                    forward: c
                        .forward
                        .then(|| UdpSocket::bind("0.0.0.0:0").ok())
                        .flatten(),
                });
                entry.open = Some(link.clone());
                entry.error = None;
                drop(links);
                let me = self.clone();
                let reader = opened.reader;
                std::thread::spawn(move || me.read_loop(&link, reader));
                log::info!("link {id} open");
            }
            Err(e) => {
                if entry.error.as_deref() != Some(e.as_str()) {
                    log::warn!("link {id}: {e}");
                }
                entry.error = Some(e);
            }
        }
    }

    fn close(&self, id: &str) {
        let mut links = lock(&self.inner.links);
        if let Some(e) = links
            .iter_mut()
            .find(|e| e.config.id.as_deref() == Some(id))
            && let Some(l) = e.open.take()
        {
            l.stop.store(true, Ordering::Relaxed);
        }
    }

    fn read_loop(&self, link: &Arc<OpenLink>, reader: Box<dyn io::Read + Send>) {
        let mut r = MavlinkReader::new(reader);
        while !link.stop.load(Ordering::Relaxed) {
            match r.read_any_message::<MavMessage>() {
                Ok((h, msg)) => self.on_message(link, h, &msg),
                Err(MessageReadError::Io(e)) if transport::is_timeout(&e) => {}
                Err(MessageReadError::Io(e)) => {
                    // TCP closed, serial unplugged: drop it; auto-connect retries.
                    log::warn!("link {} lost: {e}", link.id);
                    let mut links = lock(&self.inner.links);
                    if let Some(entry) = links
                        .iter_mut()
                        .find(|x| x.open.as_ref().is_some_and(|o| Arc::ptr_eq(o, link)))
                    {
                        entry.open = None;
                        entry.error = Some(e.to_string());
                        entry.last_try = Some(Instant::now());
                    }
                    break;
                }
                Err(MessageReadError::Parse(_)) => {}
            }
        }
    }

    fn on_message(&self, link: &Arc<OpenLink>, h: MavHeader, msg: &MavMessage) {
        link.received.fetch_add(1, Ordering::Relaxed);
        *lock(&link.last_rx) = Some(Instant::now());
        link.forward(h, msg);
        let Ok(sysid) = u8::try_from(h.system_id) else {
            return;
        };
        if sysid == GCS_SYSID && h.component_id == GCS_COMPID {
            return; // our own messages echoed back by a router
        }
        if let MavMessage::HEARTBEAT(hb) = msg {
            self.heard(link, sysid, h.component_id, hb);
        }
        let shared = lock(&self.inner.shared).get(&vehicle_id(sysid)).cloned();
        if let Some(s) = shared
            && h.component_id == s.compid
        {
            // Follow the vehicle to another link when its current one closes.
            {
                let mut cur = lock(&s.link);
                if cur.as_ref().is_none_or(|c| c.stop.load(Ordering::Relaxed)) {
                    *cur = Some(link.clone());
                    s.state().link_name.clone_from(&link.name);
                }
            }
            s.deliver(msg);
        }
    }

    /// A heartbeat: discovery, and a new vehicle the first time an autopilot is heard.
    fn heard(&self, link: &Arc<OpenLink>, sysid: u8, compid: u8, hb: &HEARTBEAT_DATA) {
        let new_system = {
            let mut systems = lock(&self.inner.systems);
            let fresh = !systems.contains_key(&sysid);
            let sys = systems.entry(sysid).or_insert_with(|| System {
                mav_type: hb.mavtype,
                autopilot: hb.autopilot,
                link_name: link.name.clone(),
                components: BTreeMap::new(),
            });
            let fresh_comp = sys.components.insert(compid, hb.mavtype).is_none();
            if hb.autopilot != MavAutopilot::MAV_AUTOPILOT_INVALID {
                sys.mav_type = hb.mavtype;
                sys.autopilot = hb.autopilot;
            }
            sys.link_name.clone_from(&link.name);
            fresh || fresh_comp
        };
        let id = vehicle_id(sysid);
        let is_vehicle =
            hb.autopilot != MavAutopilot::MAV_AUTOPILOT_INVALID && classify(hb.mavtype).is_some();
        if is_vehicle && !lock(&self.inner.shared).contains_key(&id) {
            self.add_vehicle(link, sysid, compid, hb);
        } else if new_system {
            self.changed();
        }
    }

    fn add_vehicle(&self, link: &Arc<OpenLink>, sysid: u8, compid: u8, hb: &HEARTBEAT_DATA) {
        let id = vehicle_id(sysid);
        let state = vehicle::MavState::new(hb.mavtype, hb.autopilot, &link.name);
        let shared = Arc::new(Shared::new(id.clone(), sysid, compid, state, link.clone()));
        lock(&self.inner.shared).insert(id.clone(), shared.clone());
        let adapter = MavlinkVehicle::new(shared.clone());
        self.remember(&adapter.info(), Some(sysid), Some(link.id.clone()));
        self.inner.vehicles.add(Box::new(adapter));
        log::info!("vehicle {id} heard on {}", link.name);
        self.changed();
        // Version, home, mission, then parameters: in the background.
        let me = self.clone();
        std::thread::spawn(move || {
            for message in [148.0, 242.0] {
                // MAV_CMD_REQUEST_MESSAGE: AUTOPILOT_VERSION, HOME_POSITION
                let _ = shared.command_long(
                    MavCmd::MAV_CMD_REQUEST_MESSAGE,
                    [message, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
                );
            }
            match shared.refresh_mission() {
                Ok(m) => me.inner.vehicles.emit_mission(&shared.vehicle_id, m),
                Err(e) => log::warn!("{}: mission download: {e}", shared.vehicle_id),
            }
            if let Err(e) = shared.download_params() {
                log::warn!("{}: parameters: {e}", shared.vehicle_id);
            }
            me.inner.vehicles.notify();
        });
    }

    /// Keeps the vehicle in the roster across sessions.
    fn remember(
        &self,
        info: &crate::vehicle::types::VehicleInfo,
        sys_id: Option<u8>,
        link_id: Option<String>,
    ) {
        let now = epoch_ms();
        let record = VehicleRecord {
            vehicle_id: info.id.clone(),
            name: info.name.clone(),
            category: info.category,
            firmware: info.firmware.clone(),
            sys_id,
            link_id,
            note: None,
            connected: true,
            last_seen: Some(now),
            mission_name: None,
        };
        if let (Some(db), Ok(json)) = (&self.inner.db, serde_json::to_string(&record)) {
            #[allow(clippy::cast_possible_truncation)]
            let _ = db.vehicle_seen_save(&record.vehicle_id, &json, now as i64);
        }
        lock(&self.inner.seen).insert(record.vehicle_id.clone(), record);
    }

    /* ------------------------------------------------------ Registry queries */

    pub fn links(&self) -> Vec<LinkInfo> {
        let systems = lock(&self.inner.systems);
        let mut out: Vec<LinkInfo> = lock(&self.inner.links)
            .iter()
            .map(|e| {
                let id = e.config.id.clone().unwrap_or_default();
                let mut l = data::link_from_config(&e.config, &id);
                l.auto_connect = e.config.auto_connect;
                if let Some(o) = &e.open {
                    let idle = lock(&o.last_rx).map(|t| t.elapsed());
                    let receiving = idle.is_some_and(|d| d < QUIET);
                    l.status = if receiving {
                        LinkStatus::Connected
                    } else {
                        LinkStatus::NoData
                    };
                    l.msg_per_s = Some(*lock(&o.rate));
                    l.idle_s = (!receiving).then(|| idle.map_or(0.0, |d| d.as_secs_f64()));
                    l.vehicles = u32::try_from(
                        systems
                            .values()
                            .filter(|s| s.link_name == o.name && classify(s.mav_type).is_some())
                            .count(),
                    )
                    .unwrap_or(0);
                } else {
                    l.status = LinkStatus::Standby;
                    if let Some(err) = &e.error
                        && e.want_open
                    {
                        l.detail = format!("Cannot open: {err}");
                    }
                }
                l
            })
            .collect();
        if self.inner.sim.load(Ordering::Relaxed) {
            out.push(LinkInfo {
                id: SIM_LINK.into(),
                name: "Simulator".into(),
                short: "Simulator".into(),
                detail: "Simulated vehicle on this computer".into(),
                kind: LinkKind::Sim,
                address: "built-in".into(),
                status: LinkStatus::Connected,
                latency_ms: None,
                msg_per_s: Some(10.0),
                vehicles: 1,
                idle_s: None,
                auto_connect: false,
            });
        }
        out
    }

    pub fn set_auto_connect(&self, link_id: &str, on: bool) -> Vec<LinkInfo> {
        if let Some(e) = lock(&self.inner.links)
            .iter_mut()
            .find(|e| e.config.id.as_deref() == Some(link_id))
        {
            e.config.auto_connect = on;
        }
        self.persist_links();
        self.links()
    }

    /// Opens or closes a link now. The simulator link starts/stops the simulator.
    pub fn set_link_connected(&self, link_id: &str, on: bool) -> Vec<LinkInfo> {
        if link_id == SIM_LINK {
            if on {
                self.start_sim();
            } else {
                self.stop_sim();
            }
            return self.links();
        }
        let config = lock(&self.inner.links)
            .iter_mut()
            .find(|e| e.config.id.as_deref() == Some(link_id))
            .map(|e| {
                e.want_open = on;
                e.error = None;
                e.last_try = Some(Instant::now());
                e.config.clone()
            });
        match config {
            Some(c) if on => self.open(&c),
            Some(_) => self.close(link_id),
            None => {}
        }
        self.links()
    }

    pub fn remove_link(&self, link_id: &str) -> Vec<LinkInfo> {
        if link_id == SIM_LINK {
            self.stop_sim();
            return self.links();
        }
        self.close(link_id);
        lock(&self.inner.links).retain(|e| e.config.id.as_deref() != Some(link_id));
        self.persist_links();
        self.links()
    }

    pub fn save_link(&self, c: &LinkConfig) -> Vec<LinkInfo> {
        let mut c = c.clone();
        let reopen = {
            let mut links = lock(&self.inner.links);
            if let Some(id) = c.id.clone()
                && let Some(e) = links
                    .iter_mut()
                    .find(|e| e.config.id.as_deref() == Some(id.as_str()))
            {
                let was_open = e.open.is_some();
                e.config = c.clone();
                e.want_open = c.auto_connect || was_open;
                Some(id)
            } else {
                let base = format!(
                    "{}-{}",
                    c.kind.scheme(),
                    c.port.map_or_else(
                        || c.address
                            .chars()
                            .filter(char::is_ascii_alphanumeric)
                            .collect(),
                        |p| p.to_string()
                    )
                );
                let mut id = base.clone();
                let mut n = 2;
                while links
                    .iter()
                    .any(|e| e.config.id.as_deref() == Some(id.as_str()))
                {
                    id = format!("{base}-{n}");
                    n += 1;
                }
                c.id = Some(id);
                links.push(Entry {
                    want_open: c.auto_connect,
                    config: c.clone(),
                    open: None,
                    error: None,
                    last_try: None,
                });
                None
            }
        };
        if let Some(id) = reopen {
            self.close(&id);
        }
        self.persist_links();
        // Connect at once rather than on the next supervisor tick.
        if let Some(id) = &c.id
            && lock(&self.inner.links)
                .iter()
                .any(|e| e.config.id.as_ref() == Some(id) && e.want_open)
        {
            self.open(&c);
        }
        self.links()
    }

    /// Listens on the configured link for a heartbeat (VEH-03 "Test link").
    pub fn test_link(&self, c: &LinkConfig) -> LinkTestResult {
        // Already open with traffic: report what it hears.
        if let Some(id) = &c.id
            && let Some(o) = lock(&self.inner.links)
                .iter()
                .find(|e| e.config.id.as_ref() == Some(id))
                .and_then(|e| e.open.clone())
        {
            let heard = lock(&o.last_rx).is_some_and(|t| t.elapsed() < QUIET);
            return LinkTestResult {
                ok: heard,
                text: if heard {
                    format!("Open and receiving {:.0} msg/s", *lock(&o.rate))
                } else {
                    "Open, but nothing received yet".into()
                },
            };
        }
        let opened = match endpoint(c).and_then(|e| transport::open(&e).map_err(|e| e.to_string()))
        {
            Ok(o) => o,
            Err(e) => {
                return LinkTestResult {
                    ok: false,
                    text: if e.contains("in use") || e.contains("Address already") {
                        format!("Port {} is already in use", c.port.unwrap_or(0))
                    } else {
                        e
                    },
                };
            }
        };
        let started = Instant::now();
        let mut r = MavlinkReader::new(opened.reader);
        while started.elapsed() < TEST_LISTEN {
            if let Ok((h, MavMessage::HEARTBEAT(hb))) = r.read_any_message::<MavMessage>()
                && hb.mavtype != MavType::MAV_TYPE_GCS
            {
                return LinkTestResult {
                    ok: true,
                    text: format!(
                        "Heartbeat from SYS {} in {:.1} s",
                        h.system_id,
                        started.elapsed().as_secs_f64()
                    ),
                };
            }
        }
        LinkTestResult {
            ok: false,
            text: format!("No heartbeat in {} s", TEST_LISTEN.as_secs()),
        }
    }

    pub fn discovery(&self) -> Vec<DiscoveredSystem> {
        let ignored = lock(&self.inner.ignored).clone();
        let shared = lock(&self.inner.shared);
        let mut out: Vec<DiscoveredSystem> = lock(&self.inner.systems)
            .iter()
            .filter(|(sysid, _)| **sysid != GCS_SYSID && !ignored.contains(sysid))
            .map(|(sysid, s)| {
                let class = classify(s.mav_type);
                let vid = vehicle_id(*sysid);
                let known = shared.contains_key(&vid);
                DiscoveredSystem {
                    id: format!("sys-{sysid}"),
                    name: class
                        .map_or_else(|| format!("System {sysid}"), |c| format!("{} {sysid}", c.2)),
                    category: class
                        .and_then(|c| serde_json::to_value(c.0).ok())
                        .and_then(|v| v.as_str().map(str::to_owned))
                        .unwrap_or_else(|| "generic".into()),
                    description: format!("{:?}", s.mav_type)
                        .trim_start_matches("MAV_TYPE_")
                        .replace('_', " ")
                        .to_lowercase(),
                    sys_id: *sysid,
                    #[allow(clippy::cast_possible_truncation)]
                    mav_type: s.mav_type as u32 as u8,
                    link: s.link_name.clone(),
                    status: if known {
                        DiscoveryStatus::Known
                    } else {
                        DiscoveryStatus::New
                    },
                    vehicle_id: known.then_some(vid),
                    components: s
                        .components
                        .iter()
                        .map(|(id, t)| Component {
                            name: component_name(*id, *t),
                            comp_id: *id,
                        })
                        .collect(),
                }
            })
            .collect();
        if self.inner.sim.load(Ordering::Relaxed) {
            out.extend(
                data::discovery(&self.inner.vehicles.list())
                    .into_iter()
                    .filter(|d| d.vehicle_id.is_some()),
            );
        }
        out
    }

    pub fn ignore(&self, id: &str) -> Vec<DiscoveredSystem> {
        if let Some(n) = id.strip_prefix("sys-").and_then(|n| n.parse().ok()) {
            lock(&self.inner.ignored).push(n);
        }
        self.discovery()
    }

    /// The running fleet first, then vehicles seen before.
    pub fn records(&self) -> Vec<VehicleRecord> {
        let fleet = self.inner.vehicles.list();
        let now = epoch_ms();
        let shared = lock(&self.inner.shared);
        let mut out: Vec<VehicleRecord> = fleet
            .iter()
            .map(|v| {
                if let Some(s) = shared.get(&v.id) {
                    VehicleRecord {
                        vehicle_id: v.id.clone(),
                        name: v.name.clone(),
                        category: v.category,
                        firmware: v.firmware.clone(),
                        sys_id: Some(s.sysid),
                        link_id: lock(&s.link).as_ref().map(|l| l.id.clone()),
                        note: None,
                        connected: true,
                        last_seen: Some(now),
                        mission_name: None,
                    }
                } else {
                    let mut r = data::records(std::slice::from_ref(v), now).remove(0);
                    r.link_id = Some(SIM_LINK.into());
                    r
                }
            })
            .collect();
        for r in lock(&self.inner.seen).values() {
            if !out.iter().any(|x| x.vehicle_id == r.vehicle_id) {
                out.push(VehicleRecord {
                    connected: false,
                    ..r.clone()
                });
            }
        }
        out
    }

    pub fn devices(&self) -> Vec<DeviceInfo> {
        if self.inner.sim.load(Ordering::Relaxed) {
            data::devices()
        } else {
            Vec::new()
        }
    }

    /* ------------------------------------------------------------- Simulator */

    pub fn sim_running(&self) -> bool {
        self.inner.sim.load(Ordering::Relaxed)
    }

    pub fn start_sim(&self) {
        if !self.inner.sim.swap(true, Ordering::Relaxed) {
            self.inner
                .vehicles
                .add(Box::new(SimulatedVehicle::rotorcraft()));
            self.changed();
            self.emit("links", self.links());
        }
    }

    pub fn stop_sim(&self) {
        if self.inner.sim.swap(false, Ordering::Relaxed) {
            let ids: Vec<String> = self
                .inner
                .vehicles
                .list()
                .into_iter()
                .map(|v| v.id)
                .filter(|id| !lock(&self.inner.shared).contains_key(id))
                .collect();
            for id in ids {
                self.inner.vehicles.remove(&id);
            }
            self.changed();
            self.emit("links", self.links());
        }
    }
}

pub fn vehicle_id(sysid: u8) -> String {
    format!("mav-{sysid}")
}

fn component_name(id: u8, t: MavType) -> String {
    let kind = format!("{t:?}");
    let kind = kind
        .trim_start_matches("MAV_TYPE_")
        .replace('_', " ")
        .to_lowercase();
    match id {
        1 => "Autopilot".into(),
        100..=105 => format!("Camera {}", id - 99),
        154 | 171..=175 => "Gimbal".into(),
        _ => format!("{kind} ({id})"),
    }
}

fn gcs_heartbeat() -> MavMessage {
    MavMessage::HEARTBEAT(HEARTBEAT_DATA {
        custom_mode: 0,
        mavtype: MavType::MAV_TYPE_GCS,
        autopilot: MavAutopilot::MAV_AUTOPILOT_INVALID,
        base_mode: MavModeFlag::empty(),
        system_status: MavState::MAV_STATE_ACTIVE,
        mavlink_version: 3,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_start_with_udp_14550_and_ids_stay_unique() {
        let m = LinkManager::new(VehicleService::new(), None);
        let links = m.links();
        assert_eq!(links[0].id, "udp-14550");
        let mut c = default_links().remove(0);
        c.id = None;
        c.auto_connect = false;
        let after = m.save_link(&c);
        assert_eq!(after.len(), links.len() + 1);
        assert_eq!(after.last().unwrap().id, "udp-14550-2");
        assert_eq!(m.remove_link("udp-14550-2").len(), links.len());
    }

    #[test]
    fn simulator_starts_and_stops_on_request() {
        let v = VehicleService::new();
        let m = LinkManager::new(v.clone(), None);
        assert!(v.list().is_empty());
        m.start_sim();
        assert_eq!(v.list().len(), 1);
        assert!(m.links().iter().any(|l| l.id == SIM_LINK));
        m.set_link_connected(SIM_LINK, false);
        assert!(v.list().is_empty());
    }

    #[test]
    fn a_heartbeat_over_udp_creates_a_vehicle() {
        let probe = UdpSocket::bind("127.0.0.1:0").unwrap();
        let port = probe.local_addr().unwrap().port();
        drop(probe);
        let v = VehicleService::new();
        let m = LinkManager::new(v.clone(), None);
        m.save_link(&LinkConfig {
            id: None,
            kind: LinkKind::Udp,
            name: "Test".into(),
            address: "127.0.0.1".into(),
            port: Some(port),
            baud: None,
            protocol: LinkProtocol::Mavlink2,
            auto_connect: true,
            forward: false,
        });
        let drone = UdpSocket::bind("127.0.0.1:0").unwrap();
        let mut buf = Vec::new();
        mavlink::write_versioned_msg(
            &mut buf,
            MavlinkVersion::V2,
            MavHeader {
                system_id: 7,
                component_id: 1,
                sequence: 0,
            },
            &MavMessage::HEARTBEAT(HEARTBEAT_DATA {
                mavtype: MavType::MAV_TYPE_QUADROTOR,
                autopilot: MavAutopilot::MAV_AUTOPILOT_ARDUPILOTMEGA,
                custom_mode: 5,
                ..HEARTBEAT_DATA::DEFAULT
            }),
        )
        .unwrap();
        let deadline = Instant::now() + Duration::from_secs(3);
        while v.list().is_empty() && Instant::now() < deadline {
            drone.send_to(&buf, ("127.0.0.1", port)).unwrap();
            std::thread::sleep(Duration::from_millis(100));
        }
        let fleet = v.list();
        assert_eq!(fleet.len(), 1);
        assert_eq!(fleet[0].id, "mav-7");
        assert_eq!(fleet[0].name, "Copter 7");
        let t = v.telemetry("mav-7").unwrap();
        assert_eq!(t.mode, "Loiter");
        assert!(m.discovery().iter().any(|d| d.sys_id == 7));
    }
}
