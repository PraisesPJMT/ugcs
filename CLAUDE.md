# UGCS — Universal Ground Control Station

Cross-platform desktop GCS for aerial, ground, surface and underwater vehicles.
Tauri 2 (Rust) + React + TypeScript (strict) + Vite. Front end is built to match
the approved Figma design exactly; vehicles are simulated until protocol adapters land.

## Sources of truth

- **Figma** file key `JxEwM6fNimpZn1kWDjSuO7` ("UGCS — Design System"), read via the Figma MCP.
  `get_design_context` (primary), `get_variable_defs` (tokens), `get_metadata` (frame lists),
  `get_screenshot` (compare). Node IDs: hyphen in URLs (`63-10211`), colon in tool calls (`63:10211`).
- Pages: Foundations `1:202`, Variables & Themes `1:203`, Components `1:204`, Instrument Library `1:205`,
  Charts `1:206`, Map Elements `1:207`, PRI `39:404`, MAP `39:405`, VEH `39:406`, CFG `39:407`,
  PAY `39:408`, SET `39:409`, PLG `108:404`.
- Every screen has a **Light** frame and a **Dark** twin 200 px below. Build from Light, verify both.
  **Ignore the "Archive · Operate v1" section.**
- `docs/`: PRODUCT-VISION, SYSTEM-ARCHITECTURE, CAPABILITY-AND-DEVICE-MODEL, INFORMATION-ARCHITECTURE,
  UX-UI-DESIGN-BRIEF, DESIGN-DECISIONS (binding D-01…D-82), SCREEN-INVENTORY, FEATURE-REQUIREMENTS,
  VEHICLE-SUPPORT.
- Conflicts: **Figma wins for visuals, DESIGN-DECISIONS.md wins for behaviour.** If genuinely
  ambiguous, ask — never invent product behaviour.

### Key frames (Light → Dark)

| Screen                                                              | Light                                                                              | Dark                                                  |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Operate v2 · rotorcraft (OPS-01, reference)                         | `63:10211`                                                                         | `63:11028`                                            |
| Operate v2 · PFD + flight data resized                              | `114:25122`                                                                        | `114:25216`                                           |
| Resizable panels & docking spec (D-82)                              | `116:25922`                                                                        | `116:26042`                                           |
| Operate v2 · UGV / ROV / fixed-wing / VTOL                          | `74:11513` / `77:14123` / `77:15254` / `77:16149`                                  | `111:25016` / `111:25422` / `111:25501` / `111:25594` |
| Operate v2 · link lost (DLG-03) / failsafe (DLG-04) / overlays      | `76:12130` / `76:13147` / `76:14184`                                               | `111:25100` / `111:25191` / `111:25292`               |
| Pre-op checklist OPS-14 / Alert centre GLB-06+08 / Shortcuts GLB-14 | `102:15901` / `102:16839` / `102:17849`                                            | `111:25687` / `111:25786` / `111:25944`               |
| Plan v2 / Mission transfer v2 / Mission library MIS-08              | `78:3395` / `78:4326` / `110:4794`                                                 | `111:5336` / `111:5452` / `111:5584`                  |
| Payload window WIN-01 / video docked out / video window WIN-03      | `79:3672` / `115:6023` / `115:6571`                                                | `111:46883` / `115:6297` / `115:6781`                 |
| Vehicles VEH-01 / VEH-07 / VEH-02                                   | `104:2726` / `104:4196` / `52:404`                                                 | `111:35690` / `111:35900` / `111:36076`               |
| Config CFG-01 / CFG-05 / CFG-07 / CFG-02                            | `105:1578` / `105:2237` / `105:3082` / `54:404`                                    | `111:40385` / `111:40513` / `111:40733` / `111:41160` |
| Diagnostics DIA-01 / DIA-06                                         | `107:2949` / `107:3501`                                                            | `111:40818` / `111:40987`                             |
| Plugins PLG-01+03 / PLG-02                                          | `108:405` / `108:1204`                                                             | `111:48349` / `111:48515`                             |
| Dialog sheet DLG-05…09                                              | `109:6786`                                                                         | `111:55779`                                           |
| Settings SET-01…10, link manager, parameter editor, welcome         | `get_metadata` on SET/VEH/CFG/PRI pages, frames ending "· Light" (skip v1/archive) |                                                       |

Key components: `Panel/Resize handle` `114:1283`, `Panel/Size readout` `114:1284`, `Vitals/Tile` `62:497`,
`Instrument/Ribbon gauge` `62:484`, `Instrument/Attitude ring` `62:438`, `Instrument/Heading ring` `71:441`,
`Mission/Spine item` `62:552`, Title bar `10:638`, Navigation rail `10:421`, Status bar `10:569`,
Emergency control `41:1182`, Button `3:104`, Icon button `3:145`, Tooltip `8:383`, Alert bar `8:235`,
Icons `2:2`, `2:3`.

## Fixed stack (do not substitute)

Tauri 2 · React + TS strict · Vite · Zustand (one store per domain: vehicles, telemetry, mission,
payload, layout, alerts, settings) · MapLibre GL (style from `map/*` tokens, offline tile source) ·
SQLite via `rusqlite` · GStreamer (`gstreamer` crate, behind the `gstreamer` Cargo feature) ·
CSS Modules + CSS custom properties — **no Tailwind, no MUI/Chakra/AntD** · IBM Plex Sans/Mono bundled
via `@fontsource` (no CDN), `tabular-nums` everywhere · icons exported from Figma to `src/ui/icons/`
as React components using `currentColor` · `react-resizable-panels` for splitters only ·
Vitest + RTL, Playwright screenshot tests.

## Non-negotiable design rules

- **Strict flat (D-71/72):** radius 0, no shadows/blur/gradients/translucency, no card shells —
  sections separated by 1 px hairlines, surface steps and type. Floating overlays (menu, popover,
  toast, dialog) = `surface/primary` + 1 px `border/strong`, no scrim.
- **Spacing scale only:** 4, 8, 12, 16, 24, 32, 48, 64.
- **Semantic tokens only:** every colour/size/type from a CSS variable named after the Figma
  variable (`--ugcs-surface-primary`, `--ugcs-text-muted`, `--ugcs-accent-solid` …), defined in
  `src/ui/tokens/tokens.css` under `[data-theme="light|dark"]` and `[data-density="compact|comfortable"]`.
  **No hex values in components** (ESLint enforces this for TS). Theme switch flips the attribute only,
  never re-renders.
- **Dark theme is graphite (D-79)**, not near-black. Video stage is black in both themes (D-68).
- **Colour grammar:** cyan = interactive, magenta = commanded/target, green/amber/orange/red =
  nominal/caution/warning/critical. Never decorative.
- **Operate v2 language everywhere (D-80/81):** full-bleed map or video stage; capability-driven
  Vitals tiles top-left; instruments docked bottom-left; sequences as a vertical spine.
- **Capability-driven UI:** never render an empty/broken section. Panels declare required
  capabilities; if missing, the panel is not rendered and the layout closes the gap.
- **Safety:** hold-to-confirm and slide-to-confirm exactly as designed; emergency control always
  reachable; link-lost freezes instruments under a LINK LOST plate and marks values Stale.

## Resizable panels & docking (D-82, spec frame `116:25922`)

- **PFD** and **Flight data** are separate floating panels bottom-left on the Operate map, resized
  from top edge, right edge or top-right corner.
  - PFD: uniform scale 80–160 % of 620 × 276, snaps at 100/125/150 %, via `--pfd-scale` (no re-layout).
  - Flight data reflows: 1 column < 220 px wide, 2 above; more fields as height allows.
    Min width 140, max 360 × 60 % of map height.
- **Payload window:** vertical splitter video ↔ controls (video ≥ 640, controls 360–560).
- **`<ResizeHandle orientation="edge-x|edge-y|corner" />`:** 8 px hit area straddling the edge
  (16 px at corners), 4 × 24 grip idle, 2 px accent rail on hover (80 ms delay), pressed rail while
  dragging + `SizeReadout` chip ("PFD 135 % · 837 × 373"). Cursors `ew-resize`/`ns-resize`/`nesw-resize`.
  Pointer events + `setPointerCapture`; Esc cancels; double-click resets; Alt+arrows ±8 px
  (Alt+Shift ±32) with ARIA live announcement. Panels clamp clear of vehicle control bar, alert bar,
  emergency control. Resizing disabled during a hold-to-confirm.
- **Video dock out/back:** Detach button, Ctrl+Shift+D, or dragging the feed toolbar out opens a
  native `WebviewWindow` label `video-<feedId>`, route `/#/video/<feedId>`, last-used bounds per display,
  optional always-on-top. Stream never restarts (Rust `VideoService` owns the pipeline; windows
  subscribe). Payload window shows the docked-out placeholder (`115:6023`) with Dock back / Bring to
  front; gimbal + mini-map stay usable. Closing the window, Dock back, or Ctrl+Shift+D re-docks.
  Docking never stops recording. Each feed undocks independently.
- All sizes, splitter positions and window bounds live in the `layout` store, saved to SQLite per
  workspace layout × vehicle profile; "Reset layout" restores defaults.

## Architecture

```
src-tauri/src/  commands/ (thin) · vehicle/ (VehicleAdapter + SimulatedVehicle) · capability/ ·
                telemetry/ (events 10–50 Hz) · video/ (VideoService) · storage/ (SQLite + migrations)
src-tauri/capabilities/  main.json · payload.json · video.json (video-*)
src/app/        hash routing per window: #/ (main), #/payload, #/video/<feedId>, #/kitchen-sink
src/ui/         tokens/ · primitives/ · shell/ · instruments/ · layout/ · icons/
src/features/   operate plan payload vehicles config diagnostics plugins settings alerts
src/state/      Zustand stores        src/services/  typed wrappers over invoke()/listen()
```

- Frontend ↔ Rust only via typed `invoke` commands and `listen` events, via `src/services/`;
  components never call `invoke` directly. Types defined once in Rust and mirrored to TS.
- Windows share state through Rust-side stores + events, never localStorage.

## Per-screen workflow

1. `get_design_context` on the frame. 2. Map each Figma instance to an existing React component —
   never re-create a component inline. 3. Tokens only. 4. Handle missing capabilities. 5. Screenshot-compare
   Light and Dark at 1920 × 1080 (usable at 1366 × 768). 6. Add a Playwright screenshot test.
2. Commit with a message naming the screen ID.

**Done =** matches Figma Light + Dark; no hard-coded colours/radii/shadows/off-scale spacing;
`npm run lint`, `npm run lint:rust`, `npm run typecheck`, `npm test` clean; keyboard reachable,
visible `border/focus` ring, ARIA labels on icon buttons, live regions for alerts and resize; works
with the simulator for every profile the screen supports.

## Commands

|                                                            |                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------ |
| `npm run tauri dev`                                        | run the desktop app (main + payload windows)           |
| `npm run dev`                                              | web build only, port 1420 (used by Playwright)         |
| `npm run typecheck` / `npm run lint` / `npm run lint:rust` | TS / ESLint / clippy (pedantic, `-D warnings`)         |
| `npm test` / `npm run test:e2e`                            | Vitest / Playwright                                    |
| `npm run format`                                           | Prettier + rustfmt                                     |
| `cargo build --features gstreamer` (in `src-tauri/`)       | enable real video pipelines (needs GStreamer dev pkgs) |
