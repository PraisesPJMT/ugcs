//! Byte transports under a MAVLink link: UDP (listen, or send to a remote
//! address), TCP client and serial. Reads time out so link threads can stop.

use std::io::{self, Read, Write};
use std::net::{IpAddr, SocketAddr, TcpStream, ToSocketAddrs, UdpSocket};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

pub const READ_TIMEOUT: Duration = Duration::from_millis(250);
const TCP_CONNECT: Duration = Duration::from_secs(3);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Endpoint {
    /// Listens when `address` is local (0.0.0.0, 127.0.0.1, an interface),
    /// otherwise sends to `address:port` from an ephemeral port.
    Udp {
        address: String,
        port: u16,
    },
    Tcp {
        host: String,
        port: u16,
    },
    Serial {
        device: String,
        baud: u32,
    },
}

pub struct Opened {
    pub reader: Box<dyn Read + Send>,
    pub writer: Writer,
}

pub enum Writer {
    /// Replies go to whoever spoke last (or the configured remote).
    Udp {
        socket: UdpSocket,
        peer: Arc<Mutex<Option<SocketAddr>>>,
    },
    Stream(Mutex<Box<dyn Write + Send>>),
}

impl Writer {
    pub fn send(&self, bytes: &[u8]) -> io::Result<()> {
        match self {
            Self::Udp { socket, peer } => {
                let to = *peer.lock().unwrap_or_else(PoisonError::into_inner);
                if let Some(to) = to {
                    socket.send_to(bytes, to)?;
                }
                Ok(())
            }
            Self::Stream(w) => {
                let mut w = w.lock().unwrap_or_else(PoisonError::into_inner);
                w.write_all(bytes)?;
                w.flush()
            }
        }
    }
}

/// Serves datagrams as a byte stream and remembers the sender.
struct UdpReader {
    socket: UdpSocket,
    peer: Arc<Mutex<Option<SocketAddr>>>,
    buf: Vec<u8>,
    pos: usize,
    len: usize,
}

impl Read for UdpReader {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        if self.pos >= self.len {
            let (n, from) = loop {
                match self.socket.recv_from(&mut self.buf) {
                    // Windows reports an earlier send to a closed port
                    // (vehicle rebooting) on the next receive: not fatal.
                    Err(e) if e.kind() == io::ErrorKind::ConnectionReset => {}
                    r => break r?,
                }
            };
            *self.peer.lock().unwrap_or_else(PoisonError::into_inner) = Some(from);
            self.pos = 0;
            self.len = n;
        }
        let n = out.len().min(self.len - self.pos);
        out[..n].copy_from_slice(&self.buf[self.pos..self.pos + n]);
        self.pos += n;
        Ok(n)
    }
}

/// True for errors that only mean "nothing arrived yet".
pub fn is_timeout(e: &io::Error) -> bool {
    matches!(
        e.kind(),
        io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut | io::ErrorKind::Interrupted
    )
}

pub fn open(e: &Endpoint) -> io::Result<Opened> {
    match e {
        Endpoint::Udp { address, port } => open_udp(address, *port),
        Endpoint::Tcp { host, port } => {
            let addr = (host.trim(), *port)
                .to_socket_addrs()?
                .next()
                .ok_or_else(|| {
                    io::Error::new(io::ErrorKind::NotFound, format!("{host} not found"))
                })?;
            let s = TcpStream::connect_timeout(&addr, TCP_CONNECT)?;
            s.set_nodelay(true)?;
            s.set_read_timeout(Some(READ_TIMEOUT))?;
            let w = s.try_clone()?;
            Ok(Opened {
                reader: Box::new(s),
                writer: Writer::Stream(Mutex::new(Box::new(w))),
            })
        }
        Endpoint::Serial { device, baud } => {
            let port = serialport::new(device.trim(), *baud)
                .timeout(READ_TIMEOUT)
                .open()
                .map_err(io::Error::other)?;
            let w = port.try_clone().map_err(io::Error::other)?;
            Ok(Opened {
                reader: Box::new(port),
                writer: Writer::Stream(Mutex::new(Box::new(w))),
            })
        }
    }
}

fn open_udp(address: &str, port: u16) -> io::Result<Opened> {
    let host = match address.trim() {
        "" => "0.0.0.0",
        h => h,
    };
    let ip: IpAddr = host.parse().map_err(|_| {
        io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("{host} is not an IP address"),
        )
    })?;
    let target = SocketAddr::new(ip, port);
    let (socket, peer) = match UdpSocket::bind(target) {
        Ok(s) => (s, None),
        // Not an address of this computer: talk to it instead.
        Err(e) if e.kind() == io::ErrorKind::AddrNotAvailable => {
            let any: IpAddr = if ip.is_ipv4() {
                [0, 0, 0, 0].into()
            } else {
                [0u16; 8].into()
            };
            (UdpSocket::bind((any, 0))?, Some(target))
        }
        Err(e) => return Err(e),
    };
    socket.set_read_timeout(Some(READ_TIMEOUT))?;
    let peer = Arc::new(Mutex::new(peer));
    Ok(Opened {
        reader: Box::new(UdpReader {
            socket: socket.try_clone()?,
            peer: peer.clone(),
            buf: vec![0; 65_536],
            pos: 0,
            len: 0,
        }),
        writer: Writer::Udp { socket, peer },
    })
}

/// Serial ports present on this computer.
pub fn serial_ports() -> Vec<String> {
    serialport::available_ports()
        .map(|ports| ports.into_iter().map(|p| p.port_name).collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn udp_listener_replies_to_the_last_sender() {
        let opened = open(&Endpoint::Udp {
            address: "127.0.0.1".into(),
            port: 0,
        });
        // Port 0 binds an ephemeral port; find it through a second socket pair instead.
        assert!(opened.is_ok());
        let listener = UdpSocket::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let Opened { mut reader, writer } = open(&Endpoint::Udp {
            address: "127.0.0.1".into(),
            port,
        })
        .unwrap();
        let vehicle = UdpSocket::bind("127.0.0.1:0").unwrap();
        vehicle.send_to(b"ping", ("127.0.0.1", port)).unwrap();
        let mut buf = [0u8; 4];
        reader.read_exact(&mut buf).unwrap();
        assert_eq!(&buf, b"ping");
        writer.send(b"pong").unwrap();
        vehicle.set_read_timeout(Some(READ_TIMEOUT)).unwrap();
        let mut back = [0u8; 4];
        let (n, _) = vehicle.recv_from(&mut back).unwrap();
        assert_eq!(&back[..n], b"pong");
    }

    #[test]
    fn bad_udp_address_is_an_error() {
        assert!(
            open(&Endpoint::Udp {
                address: "not-an-ip".into(),
                port: 14550
            })
            .is_err()
        );
    }
}
