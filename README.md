# UGCS — Universal Ground Control Station

Desktop ground control for aerial, ground, surface and underwater vehicles
(Tauri 2 + React). Talks MAVLink (ArduPilot, PX4) over UDP, TCP and serial;
a built-in simulator is available on request.

## Run

```sh
npm install
npm run tauri dev
```

On launch UGCS listens on **UDP 14550** and shows the welcome page until a
vehicle sends a heartbeat. To fly the simulator instead, choose **Start
simulator link** on the welcome page or **Start simulator** under
Vehicles › Links.

### Connecting a vehicle

| Setup                                 | Link                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Telemetry radio / USB autopilot       | Vehicles › Links › New link › Serial, pick the port (57 600 baud for SiK radios, 115 200 for USB) |
| Companion computer / MAVProxy / Wi-Fi | UDP 14550 is already listening                                                                    |
| ArduPilot SITL                        | Enable the TCP 5760 link                                                                          |
| Vehicle at a known address            | New link › UDP with the vehicle's IP and port                                                     |

Vehicles appear as soon as they are heard; modes, commands, missions
(download and upload) and parameters go to the autopilot. Compass and
accelerometer calibration are still only available for the simulator.

### Simulating at AFIT Kaduna

The built-in simulator flies from the Air Force Institute of Technology,
Kaduna (10.60990° N, 7.44748° E, field elevation about 615 m).

To start ArduPilot SITL there too, give it the same location, then enable the
TCP 5760 link (or let SITL's MAVProxy output reach UDP 14550):

```sh
sim_vehicle.py -v ArduCopter --custom-location=10.60990,7.44748,615,0
```

Or add `AFIT=10.60990,7.44748,615,0` to `~/.config/ardupilot/locations.txt`
and run `sim_vehicle.py -v ArduCopter -L AFIT`.

### Map

The live map uses OpenFreeMap vector tiles (OpenStreetMap data), cached on
disk so areas you have viewed keep working offline. With no vehicle it centres
on your location (allow location access when the OS asks; on Linux this needs
GeoClue, which most desktops run).

## Build installers

### On each OS (recommended)

```sh
npm run tauri build
```

Installers land in `src-tauri/target/release/bundle/`. Prerequisites:

- **Windows 10/11:** Visual Studio Build Tools ("Desktop development with
  C++"), Rust (`rustup`), Node 24. WebView2 is already on Windows 11; the
  installer fetches it on Windows 10 if missing. Produces `.msi` and `.exe`.
- **macOS:** Xcode command-line tools, Rust, Node. Produces `.app` / `.dmg`.
- **Linux:** `webkit2gtk4.1-devel` (Fedora) or `libwebkit2gtk-4.1-dev`
  (Debian/Ubuntu), plus Rust and Node. Produces `.deb`, `.rpm`, AppImage.

The GitHub workflow **Build desktop** (Actions › Run workflow) builds all
three and attaches the installers to the run.

### Windows installer from Linux

```sh
sudo dnf install clang lld llvm nsis      # Debian/Ubuntu: clang lld llvm nsis
rustup target add x86_64-pc-windows-msvc
cargo install --locked cargo-xwin
npm run tauri build -- --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
```

Result: `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/UGCS_0.1.0_x64-setup.exe`
(the `.msi` can only be built on Windows).

### Video

Real camera streams need GStreamer and `cargo build --features gstreamer`
(in `src-tauri/`). Without it the app builds everywhere and shows video as
unavailable.

## Develop

`npm run lint`, `npm run lint:rust`, `npm run typecheck`, `npm test`,
`npm run test:e2e`. Design rules and architecture: `CLAUDE.md`.
