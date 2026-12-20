import { useRef, useState } from 'react';
import { GimbalPad, RibbonGauge, VitalsStack, VitalsTile } from '@/ui/instruments';
import { MapMarker, MapView, VehicleMarker, knownPosition, lngLatToPx } from '@/ui/map';
import { Button } from '@/ui/primitives';
import { Pane } from '@/ui/shell';
import { Icon } from '@/ui/icons';
import { CameraControlBar, FeedToolbar, VideoTile, type VideoLayout } from '@/ui/video';
import { cx } from '@/ui/cx';
import { footprintFor } from '@/features/operate/model';
import { utc } from '@/features/operate/format';
import { videoBackend } from '@/services/video';
import { focusWindow, mapWindow } from '@/services/window';
import type { CameraCommand, CameraState, Telemetry, VehicleInfo } from '@/services/types';
import { usePayloadStore, type VideoFeed } from '@/state/payload';
import { cameraHud, feedMeta, payloadVitals, recordingElapsed } from './model';
import styles from './Payload.module.css';

export interface PayloadStageProps {
  vehicle: VehicleInfo;
  telemetry: Telemetry | undefined;
  feeds: VideoFeed[];
  feed: VideoFeed;
  camera: CameraState | undefined;
  /** Payload window (can dock out) or the undocked video window. */
  host: 'payload' | 'window';
  onDockOut?: (() => void) | undefined;
  onDockBack?: (() => void) | undefined;
  onBringToFront?: (() => void) | undefined;
  /** "Display 2 · 1440 × 900" for the docked-out placeholder. */
  windowInfo?: string | undefined;
  /** Feed picker in the feed toolbar. */
  onFeed?: ((id: string) => void) | undefined;
}

/**
 * Camera bar "Exposure" / "Settings": jump to the setting in the payload
 * window's camera panel (in the video window, bring the payload window up).
 */
function revealSetting(id: string) {
  const el = document.querySelector<HTMLElement>(`#camera-${id} button`);
  if (el) {
    el.scrollIntoView({ block: 'nearest' });
    el.focus();
    el.click();
  } else void focusWindow('payload');
}

const signedDeg = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}°`;
const pan3 = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1).padStart(5, '0')}°`;

/**
 * Video stage (PAY-02 v2, Figma 79:3682): black stage pinned to the dark token
 * set (D-68) with vitals, feed toolbar, gimbal cluster, camera bar and
 * mini-map. Docked out, the payload window keeps the gimbal and mini-map and
 * shows the placeholder (Figma 115:6023); the video and its overlays travel.
 */
export function PayloadStage({
  vehicle,
  telemetry: t,
  feeds,
  feed,
  camera: c,
  host,
  onDockOut,
  onDockBack,
  onBringToFront,
  windowInfo,
  onFeed,
}: PayloadStageProps) {
  const mapOut = usePayloadStore((st) => st.mapWindowOpen);
  const stage = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<VideoLayout>('single');
  const [locked, setLocked] = useState(false);
  const docked = host === 'window' || !feed.undocked;
  const lost = t?.link.state === 'lost';
  const send = (cmd: CameraCommand) => {
    if (c) void videoBackend().cameraCommand(vehicle.id, cmd);
  };
  const rec = c ? recordingElapsed(c, t) : null;
  const g = c?.gimbal;

  return (
    <div
      ref={stage}
      className={cx(styles.stage, !docked && styles.stageDockedOut)}
      data-theme="dark"
      aria-label={`${feed.name} stage`}
      role="region"
    >
      {docked ? (
        <VideoTile
          className={styles.tile}
          feedName={feed.name}
          state={feed.state}
          {...(rec !== null ? { recordingS: rec } : {})}
          latencyMs={c?.link.latencyMs ?? feed.latencyMs}
          codec={feed.codec}
          hud={c ? cameraHud(c) : undefined}
          timestamp={t ? `${utc(t.time)}Z` : undefined}
        />
      ) : (
        <div className={styles.placeholder} role="status">
          <Icon name="detach" size="xl" className={styles.placeholderIcon} />
          <span className="ugcs-type-title-section">{feed.name} is in its own window</span>
          <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
            Video window{windowInfo ? ` · ${windowInfo}` : ''}. Video overlays and the capture bar
            travel with it; gimbal control and mini-map stay here.
          </span>
          <span className={styles.placeholderActions}>
            <Button variant="primary" size="sm" icon="detach" onClick={onDockBack}>
              Dock back
            </Button>
            <Button variant="secondary" size="sm" icon="maximize" onClick={onBringToFront}>
              Bring to front
            </Button>
          </span>
        </div>
      )}

      {docked && (
        <div className={styles.feedToolbar}>
          <FeedToolbar
            feeds={feeds.map((f) => ({ id: f.id, name: f.name, meta: feedMeta(f) }))}
            feedId={feed.id}
            onFeed={(id) => onFeed?.(id)}
            layout={layout}
            onLayout={setLayout}
            onDockOut={host === 'payload' ? onDockOut : undefined}
            onDragOut={host === 'payload' ? onDockOut : undefined}
            onFullscreen={() => void stage.current?.requestFullscreen?.().catch(() => undefined)}
          />
        </div>
      )}

      {docked && c && (
        <div className={styles.vitals}>
          <VitalsStack>
            {payloadVitals(c, t).map(({ id, ...tile }) => (
              <VitalsTile key={id} {...tile} stale={lost} />
            ))}
          </VitalsStack>
        </div>
      )}

      {c && g && (
        <div className={styles.gimbalCluster} role="group" aria-label="Gimbal">
          <RibbonGauge
            label="ZOOM"
            value={c.zoom.value}
            unit="×"
            min={1}
            max={c.zoom.max}
            target={c.zoom.cmd}
            targetLabel="cmd"
            secondary={`HFOV ${c.zoom.hfovDeg.toFixed(1)}°`}
            stale={lost}
          />
          <GimbalPad
            actual={{ tilt: g.tilt, pan: g.pan, roll: g.roll }}
            commanded={{ tilt: g.cmdTilt, pan: g.cmdPan, roll: g.cmdRoll }}
            onCommand={(a) => send({ kind: 'gimbal', ...a })}
            onCentre={() => send({ kind: 'gimbal', tilt: 0, pan: 0, roll: 0 })}
            onNadir={() => send({ kind: 'gimbal', tilt: -90, pan: g.cmdPan, roll: 0 })}
            onLock={() => setLocked((l) => !l)}
            locked={locked}
            disabled={lost || locked}
          />
          <RibbonGauge
            label="TILT"
            value={g.tilt}
            unit="°"
            min={-90}
            max={30}
            target={g.cmdTilt}
            targetLabel="cmd"
            secondary={`ROLL ${signedDeg(g.roll)}`}
            stale={lost}
          />
          <span className={styles.clusterDivider} />
          <dl className={styles.summary}>
            {(
              [
                ['PAN', pan3(g.panBearing)],
                ['MODE', locked ? 'Lock' : g.mode],
                ['EXPOSURE', c.exposure],
                ['FOCUS', c.focus],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className={cx(styles.muted, 'ugcs-type-label-micro')}>{k}</dt>
                <dd className="ugcs-type-readout-m">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {t && (
        <Pane
          className={styles.miniMap}
          title="Mini-map"
          meta="PAY-14 · camera footprint"
          {...(mapOut ? {} : { onDetach: () => void mapWindow.open() })}
        >
          {mapOut ? (
            <div className={styles.miniMapOut}>
              <span className={cx(styles.muted, 'ugcs-type-body-dense')}>
                The map is in its own window.
              </span>
              <span className={styles.miniMapActions}>
                <Button size="sm" icon="detach" onClick={() => void mapWindow.close()}>
                  Dock back
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void mapWindow.open()}>
                  Bring to front
                </Button>
              </span>
            </div>
          ) : (
            <MiniMap telemetry={t} vehicle={vehicle} />
          )}
        </Pane>
      )}

      {docked && c && (
        <div className={styles.cameraBar}>
          <CameraControlBar
            mode={c.mode === 'photo' ? 'photo' : 'video'}
            onMode={(mode) => send({ kind: 'mode', mode })}
            recordingS={rec}
            onRecord={() => send({ kind: c.recording ? 'record-stop' : 'record-start' })}
            onStill={() => send({ kind: 'capture-still' })}
            zoom={{
              value: c.zoom.cmd,
              max: c.zoom.max,
              opticalMax: c.zoom.opticalMax,
              onChange: (value) => send({ kind: 'zoom', value }),
            }}
            onFocus={() => send({ kind: 'autofocus' })}
            onExposure={() => revealSetting('exposure')}
            onSettings={() => revealSetting('resolution')}
            disabled={lost}
          />
        </div>
      )}
    </div>
  );
}

/** Mini-map (PAY-14): vehicle and camera footprint, north up, follows the vehicle. */
function MiniMap({ telemetry: t, vehicle }: { telemetry: Telemetry; vehicle: VehicleInfo }) {
  const fp = footprintFor(t);
  const [vx, vy] = lngLatToPx(t.lon, t.lat);
  return (
    <MapView
      className={styles.miniMapView}
      label="Mini-map"
      centerPx={[vx - 40, vy - 30]}
      center={knownPosition([t.lon, t.lat])}
      attribution={false}
      footprint={fp.fc}
    >
      <MapMarker lngLat={[t.lon, t.lat]} anchor="top-left" offset={[-20, -20]}>
        <VehicleMarker heading={t.heading} state="active" label={vehicle.name} />
      </MapMarker>
    </MapView>
  );
}
