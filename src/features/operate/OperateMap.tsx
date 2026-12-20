import { useEffect, useMemo, useRef, useState } from 'react';
import { FlightData, PfdCluster, StatePlate, VitalsStack, VitalsTile } from '@/ui/instruments';
import {
  FLIGHT_DATA,
  ResizablePanel,
  flightDataConstrain,
  flightDataReadout,
  pfdReadout,
  pfdScaleFrom,
  pfdSizeFor,
  useElementSize,
} from '@/ui/layout';
import {
  Attribution,
  CoordinateReadout,
  FootprintDot,
  HomeGlyph,
  MapControlGroup,
  MapMarker,
  MapView,
  ScaleBar,
  VehicleMarker,
  WaypointGlyph,
  knownPosition,
  useMap,
} from '@/ui/map';
import { Button, Checkbox, IconButton } from '@/ui/primitives';
import { cx } from '@/ui/cx';
import { mapWindow } from '@/services/window';
import { defaultLayoutFor, useLayoutStore } from '@/state/layout';
import { VideoTile } from '@/ui/video';
import { feedsFor, gimbalHud, usePayloadStore } from '@/state/payload';
import type {
  Alert,
  CommandKind,
  DiveLog,
  Mission,
  Telemetry,
  VehicleInfo,
} from '@/services/types';
import { navigate } from '@/app/router';
import { MAP_REQUEST, isTyping, plain, type MapRequest } from '@/app/hotkeys';
import { utc } from './format';
import { FailsafePanel } from './FailsafePanel';
import { AlertCentre } from '@/features/alerts';
import { useAlertsStore } from '@/state/alerts';
import { MapContextLayer, OperateToasts, TileDetailPopover } from './Overlays';
import { LocalPositionView } from './LocalPositionView';
import { PROFILES } from './profiles';
import {
  flightData,
  geofence,
  footprintFor,
  has,
  missionPaths,
  speedRibbon,
  verticalRibbon,
  vitals,
  tileDetail,
  waypointMarkers,
  type VitalSpec,
} from './model';
import styles from './Operate.module.css';

export interface OperateMapProps {
  vehicle: VehicleInfo;
  telemetry: Telemetry;
  mission: Mission | undefined;
  diveLog?: DiveLog | undefined;
  alerts: Alert[];
  /** Failsafe panel actions (DLG-04); the panel shows until its alert is acknowledged. */
  onLandHere?: () => void;
  onAcknowledgeAlert?: (id: string) => void;
  /** Point commands from the map context menu (guided go-to, ROI, set home). */
  onCommand?: (command: CommandKind, arg?: string) => void;
}

/**
 * Operate stage with every overlay (OPS-03 map, or OPS-04 local view when the
 * vehicle has no global position) + vitals, payload inset, PFD and flight data.
 */
export function OperateMap({
  vehicle,
  telemetry: t,
  mission,
  diveLog,
  alerts,
  onLandHere,
  onAcknowledgeAlert,
  onCommand,
}: OperateMapProps) {
  const [detailId, setDetailId] = useState<string | null>(null);
  const centreOpen = useAlertsStore((s) => s.centreOpen);
  const setCentreOpen = useAlertsStore((s) => s.setCentreOpen);
  const detail = detailId ? tileDetail(detailId, t) : null;
  const fs = t.extra?.failsafe;
  const fsAlert = fs
    ? alerts.find(
        (a) => a.vehicleId === vehicle.id && a.source === fs.source && a.level === 'critical',
      )
    : undefined;
  const region = useRef<HTMLDivElement>(null);
  const avail = useElementSize(region);
  const profile = PROFILES[vehicle.profile];
  const tiles = vitals(vehicle, t, alerts);
  const speed = speedRibbon(vehicle, t);
  const vertical = verticalRibbon(vehicle, t);
  const localOnly = has(vehicle, 'local-position') && !t.gnss;
  const feed = usePayloadStore((s) => feedsFor(s.feeds, vehicle.id)[0]);
  const inset =
    has(vehicle, 'camera') && profile.inset && feed && !feed.undocked ? profile.inset : null;

  return (
    <div ref={region} className={styles.mapRegion}>
      {localOnly ? (
        <LocalPositionView
          vehicle={vehicle}
          telemetry={t}
          log={diveLog}
          width={avail.w}
          height={avail.h}
        />
      ) : (
        <MapStage
          vehicle={vehicle}
          telemetry={t}
          mission={mission}
          onCommand={(c, arg) => onCommand?.(c, arg)}
        />
      )}

      {tiles.length > 0 && (
        <div className={cx(styles.overlay, styles.vitals)}>
          <VitalsStack>
            {tiles.map(({ id, ...tile }) => (
              <VitalsTile
                key={id}
                {...tile}
                open={detailId === id}
                onOpen={
                  tileDetail(id, t) ? () => setDetailId((d) => (d === id ? null : id)) : undefined
                }
              />
            ))}
          </VitalsStack>
        </div>
      )}

      {detail && detailId && (
        <TileDetailPopover
          detail={detail}
          top={tileTop(tiles, detailId)}
          onAction={(route) => navigate(route)}
          onClose={() => setDetailId(null)}
        />
      )}

      <OperateToasts />

      {centreOpen && <AlertCentre vehicle={vehicle} onClose={() => setCentreOpen(false)} />}

      {inset && feed && (
        <div
          className={cx(styles.overlay, styles.inset, localOnly && styles.insetTop)}
          style={{ width: inset.w, height: inset.h }}
        >
          <VideoTile
            className={styles.insetTile}
            feedName={feed.name}
            state={feed.state}
            recordingS={feed.recordingS ?? undefined}
            latencyMs={feed.latencyMs}
            codec={feed.codec}
            hud={gimbalHud(feed)}
            timestamp={`${utc(t.time)}Z`}
          />
        </div>
      )}

      {fs && fsAlert && !fsAlert.acknowledged && (
        <FailsafePanel
          failsafe={fs}
          telemetry={t}
          onLandHere={() => onLandHere?.()}
          onAcknowledge={() => onAcknowledgeAlert?.(fsAlert.id)}
        />
      )}

      <Instruments
        vehicle={vehicle}
        telemetry={t}
        mission={mission}
        avail={avail}
        speed={speed}
        vertical={vertical}
      />
    </div>
  );
}

/** Full-bleed map with mission, vehicle and map chrome (OPS-03). */
function MapStage({
  vehicle,
  telemetry: t,
  mission,
  onCommand,
}: {
  vehicle: VehicleInfo;
  telemetry: Telemetry;
  mission: Mission | undefined;
  onCommand: (command: CommandKind, arg?: string) => void;
}) {
  const ll = ([lon, lat]: [number, number]) => `${lat.toFixed(7)},${lon.toFixed(7)}`;
  const [follow, setFollow] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [layers, setLayers] = useState({ route: true, fence: true, footprint: true });
  const lost = t.link.state === 'lost';
  const paths = useMemo(
    () => (mission && layers.route ? missionPaths(mission) : undefined),
    [mission, layers.route],
  );
  const fence = useMemo(
    () => (mission && layers.fence ? geofence(mission) : undefined),
    [mission, layers.fence],
  );
  const hasFootprint = has(vehicle, 'camera') && !!PROFILES[vehicle.profile].footprint;
  const camera = hasFootprint && layers.footprint ? footprintFor(t) : null;
  const layerRows = [
    ...(mission ? [{ key: 'route' as const, label: 'Mission route' }] : []),
    ...(mission?.geofence ? [{ key: 'fence' as const, label: 'Geofence' }] : []),
    ...(hasFootprint ? [{ key: 'footprint' as const, label: 'Camera footprint' }] : []),
  ];
  return (
    <>
      <MapView
        className={styles.map}
        label="Operate map"
        center={knownPosition([t.lon, t.lat])}
        attribution={false}
        paths={paths}
        geofence={fence}
        footprint={camera?.fc}
      >
        {mission && (
          <MapMarker lngLat={mission.home}>
            <HomeGlyph />
          </MapMarker>
        )}
        {mission &&
          layers.route &&
          waypointMarkers(mission).map((w) => (
            <MapMarker key={w.seq} lngLat={w.lngLat}>
              <WaypointGlyph type={w.type} label={w.label} />
            </MapMarker>
          ))}
        {camera && (
          <MapMarker lngLat={camera.apex}>
            <FootprintDot />
          </MapMarker>
        )}
        <MapMarker lngLat={[t.lon, t.lat]} anchor="top-left" offset={[-20, -20]}>
          <VehicleMarker
            heading={t.heading}
            state={lost ? 'lost' : 'active'}
            label={lost ? `${vehicle.name} · lost ${Math.round(t.link.lostForS)} s` : vehicle.name}
          />
        </MapMarker>
        <FollowVehicle on={follow} lngLat={[t.lon, t.lat]} />
        <MapShortcuts
          home={mission?.home}
          onFollow={() => setFollow((f) => !f)}
          onUnfollow={() => setFollow(false)}
        />
        <MapContextLayer
          vehicle={vehicle}
          telemetry={t}
          mission={mission}
          onGoto={(p) => onCommand('goto', ll(p))}
          onRoi={(p) => onCommand('set-roi', ll(p))}
          onSetHome={(p) => onCommand('set-home', ll(p))}
        />
        <div className={cx(styles.overlay, styles.controls)}>
          <MapControlGroup
            onCentre={() => setFollow(true)}
            onLayers={layerRows.length ? () => setLayersOpen((o) => !o) : undefined}
          />
        </div>
        <div className={cx(styles.overlay, styles.scale)}>
          <ScaleBar />
        </div>
      </MapView>

      <div className={cx(styles.overlay, styles.toolbar)}>
        <Button
          variant="secondary"
          size="sm"
          icon="crosshair"
          aria-pressed={follow}
          onClick={() => setFollow((f) => !f)}
        >
          Follow vehicle
        </Button>
        {layerRows.length > 0 && (
          <IconButton
            variant="secondary"
            size="sm"
            icon="layers"
            label="Map layers"
            aria-expanded={layersOpen}
            onClick={() => setLayersOpen((o) => !o)}
          />
        )}
        <IconButton
          variant="secondary"
          size="sm"
          icon="detach"
          label="Detach map (Ctrl+Shift+M)"
          onClick={() => void mapWindow.open()}
        />
      </div>

      {layersOpen && (
        <LayersPopover onClose={() => setLayersOpen(false)}>
          {layerRows.map((r) => (
            <Checkbox
              key={r.key}
              label={r.label}
              checked={layers[r.key]}
              onChange={(on) => setLayers((l) => ({ ...l, [r.key]: on }))}
            />
          ))}
        </LayersPopover>
      )}

      <div className={cx(styles.overlay, styles.coords)}>
        <CoordinateReadout lat={t.lat} lon={t.lon} amsl={t.altAmsl} />
      </div>
      <div className={cx(styles.overlay, styles.attribution)}>
        <Attribution />
      </div>
    </>
  );
}

/** Map layers (Map controls → Layers): what the Operate map draws. */
function LayersPopover({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (
        !ref.current?.contains(el) &&
        !el.closest('[aria-label="Map layers"],[aria-label="Layers"]')
      )
        onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      role="group"
      aria-label="Layers shown"
      className={cx(styles.overlay, styles.layers)}
    >
      <span className={cx(styles.subtle, 'ugcs-type-label-micro')}>LAYERS</span>
      {children}
    </div>
  );
}

/**
 * F follows the vehicle, H centres on home (GLB-14); the same requests can
 * come from elsewhere via `requestMap`.
 */
function MapShortcuts({
  home,
  onFollow,
  onUnfollow,
}: {
  home: [number, number] | undefined;
  onFollow: () => void;
  onUnfollow: () => void;
}) {
  const map = useMap();
  useEffect(() => {
    const act = (r: MapRequest) => {
      if (r === 'follow') onFollow();
      if (r === 'home' && map && home) {
        onUnfollow();
        map.easeTo({ center: home, duration: 300 });
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.repeat || !plain(e) || e.shiftKey) return;
      if (e.code === 'KeyF') act('follow');
      else if (e.code === 'KeyH') act('home');
      else return;
      e.preventDefault();
    };
    const onReq = (e: Event) => act((e as CustomEvent<MapRequest>).detail);
    window.addEventListener('keydown', onKey);
    window.addEventListener(MAP_REQUEST, onReq);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(MAP_REQUEST, onReq);
    };
  }, [map, home, onFollow, onUnfollow]);
  return null;
}

function FollowVehicle({ on, lngLat }: { on: boolean; lngLat: [number, number] }) {
  const map = useMap();
  const [lon, lat] = lngLat;
  useEffect(() => {
    if (on && map) map.easeTo({ center: [lon, lat], duration: 0 });
  }, [on, map, lon, lat]);
  return null;
}

interface InstrumentsProps {
  vehicle: VehicleInfo;
  telemetry: Telemetry;
  mission: Mission | undefined;
  avail: { w: number; h: number };
  speed: ReturnType<typeof speedRibbon>;
  vertical: ReturnType<typeof verticalRibbon>;
}

/** PFD + Flight data, docked bottom-left, resizable (D-82). */
function Instruments({ vehicle, telemetry: t, mission, avail, speed, vertical }: InstrumentsProps) {
  const { pfdScale, flightData: fdSize, setPfdScale, setFlightData } = useLayoutStore();
  const lost = t.link.state === 'lost';
  const pfd = pfdSizeFor(pfdScale);
  const fd = { w: fdSize.w, h: fdSize.h ?? pfd.h };
  // Panels clamp clear of the vitals stack, the map controls and each other.
  const pfdAvail = { w: avail.w - 16 - 8 - FLIGHT_DATA.minW - 16 - 50, h: avail.h - 16 - 16 - 380 };
  const showPfd = has(vehicle, 'attitude') || has(vehicle, 'heading');
  const left = showPfd ? 16 + pfd.w + 8 : 16;
  return (
    <>
      {showPfd && (
        <ResizablePanel
          label="PFD"
          className={styles.panel}
          size={pfd}
          defaultSize={pfdSizeFor(1)}
          constrain={(s, axis) => pfdSizeFor(pfdScaleFrom(s, axis, pfdAvail))}
          readout={pfdReadout}
          onCommit={(s) => setPfdScale(pfdScaleFrom(s, 'x'))}
          style={{ left: 16, bottom: 16 }}
        >
          {(s) => (
            <PfdCluster
              scale={s.w / 620}
              speed={speed}
              vertical={vertical}
              attitude={
                has(vehicle, 'attitude') && t.roll !== null && t.pitch !== null
                  ? { roll: t.roll, pitch: t.pitch }
                  : undefined
              }
              heading={t.heading}
              commandedHeading={t.target.heading ?? undefined}
              courseOverGround={t.courseOverGround ?? undefined}
              stale={lost}
              overlay={
                lost ? (
                  <StatePlate
                    title="LINK LOST"
                    body={`Last data ${Math.round(t.link.lostForS)} s ago · instruments frozen`}
                  />
                ) : null
              }
            />
          )}
        </ResizablePanel>
      )}
      <ResizablePanel
        label="Flight data"
        className={styles.panel}
        size={fd}
        defaultSize={{ w: defaultLayoutFor(vehicle.profile).flightData.w, h: pfd.h }}
        constrain={(s) => flightDataConstrain(s, avail.h, avail.w - left - 16 - 50)}
        readout={flightDataReadout}
        onCommit={(s) => setFlightData({ w: s.w, h: s.h === pfd.h ? null : s.h })}
        style={{ left, bottom: 16 }}
      >
        {(s) => (
          <FlightData
            title={PROFILES[vehicle.profile].dataTitle}
            fields={flightData(vehicle, t, mission)}
            width={s.w}
            height={s.h}
            stale={lost}
          />
        )}
      </ResizablePanel>
    </>
  );
}

/** Top of a tile inside the stage: tiles are 94 px with a bar, 82 without, 8 px apart. */
function tileTop(tiles: VitalSpec[], id: string): number {
  let y = 16;
  for (const tile of tiles) {
    if (tile.id === id) return y;
    y += (tile.bar !== undefined ? 94 : 82) + 8;
  }
  return 16;
}
