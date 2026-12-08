import { useEffect, useMemo, useState } from 'react';
import { Button, IconButton, StatePanel } from '@/ui/primitives';
import { LogoSlot, WindowControls } from '@/ui/shell';
import { useLogo } from '@/services/logo';
import {
  MapControlGroup,
  MapMarker,
  MapView,
  knownPosition,
  ScaleBar,
  VehicleMarker,
  WaypointGlyph,
  lngLatToPx,
  useMap,
} from '@/ui/map';
import { cx } from '@/ui/cx';
import { startDataFlow } from '@/app/dataFlow';
import { footprintFor, geofence, missionPaths, waypointMarkers } from '@/features/operate/model';
import { mapWindow, windowControls } from '@/services/window';
import { useMissionStore } from '@/state/mission';
import { useTelemetryStore } from '@/state/telemetry';
import { selectSelectedVehicle, useVehiclesStore } from '@/state/vehicles';
import styles from './MapWindow.module.css';

/** Keeps the vehicle in view while following. */
function Follow({ lngLat, on }: { lngLat: [number, number]; on: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (map && on) map.easeTo({ center: lngLat, duration: 300 });
  }, [map, on, lngLat]);
  return null;
}

/**
 * Detached map (Operate "Detach map", payload mini-map PAY-14): the active
 * vehicle with its mission, geofence and camera footprint in its own native
 * window, e.g. on a second display. Closing it or Dock back returns the map.
 */
export function MapWindow() {
  const vehicle = useVehiclesStore(selectSelectedVehicle);
  const t = useTelemetryStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const mission = useMissionStore((s) => (vehicle ? s.byVehicle[vehicle.id] : undefined));
  const [follow, setFollow] = useState(true);
  const [onTop, setOnTop] = useState(false);
  useEffect(() => {
    void startDataFlow('payload');
  }, []);
  const paths = useMemo(() => (mission ? missionPaths(mission) : undefined), [mission]);
  const fence = useMemo(() => (mission ? geofence(mission) : undefined), [mission]);
  const markers = useMemo(() => (mission ? waypointMarkers(mission) : []), [mission]);
  const camera = !!vehicle?.capabilities.includes('camera');
  const pos: [number, number] | null = t ? [t.lon, t.lat] : null;
  const logo = useLogo();
  // Initial view only; Follow keeps the vehicle centred afterwards.
  const centre = pos ? lngLatToPx(pos[0], pos[1]) : null;

  return (
    <div className={styles.window}>
      <header className={styles.title} data-tauri-drag-region>
        <LogoSlot src={logo ?? undefined} />
        <h1 className={cx(styles.name, 'ugcs-type-title-section')} data-tauri-drag-region>
          Map — {vehicle?.name ?? 'no vehicle'}
        </h1>
        <span className={cx(styles.muted, 'ugcs-type-readout-xs')} data-tauri-drag-region>
          {mission ? `${mission.name} · item ${mission.currentSeq} of ${mission.items.length}` : ''}
        </span>
        <span className={styles.grow} data-tauri-drag-region />
        <Button
          size="sm"
          icon="crosshair"
          aria-pressed={follow}
          onClick={() => setFollow((f) => !f)}
        >
          Follow vehicle
        </Button>
        <Button size="sm" icon="detach" onClick={() => void mapWindow.close()}>
          Dock back
        </Button>
        <IconButton
          icon="layers"
          label={onTop ? 'Always on top: on' : 'Always on top'}
          selected={onTop}
          onClick={() => {
            setOnTop(!onTop);
            void windowControls.setAlwaysOnTop(!onTop);
          }}
        />
        <span className={styles.divider} />
        <WindowControls closeLabel="Close and dock back" />
      </header>
      <div className={styles.stage}>
        {t && vehicle && centre && pos ? (
          <MapView
            className={styles.map}
            label="Detached map"
            centerPx={centre}
            center={knownPosition(pos)}
            {...(paths ? { paths } : {})}
            {...(fence ? { geofence: fence } : {})}
            {...(camera ? { footprint: footprintFor(t).fc } : {})}
          >
            {markers.map((w) => (
              <MapMarker key={w.seq} lngLat={w.lngLat}>
                <WaypointGlyph type={w.type} label={w.label} />
              </MapMarker>
            ))}
            <MapMarker lngLat={pos} anchor="top-left" offset={[-20, -20]}>
              <VehicleMarker heading={t.heading} state="active" label={vehicle.name} />
            </MapMarker>
            <Follow lngLat={pos} on={follow} />
            <div className={cx(styles.overlay, styles.controls)}>
              <MapControlGroup />
            </div>
            <div className={cx(styles.overlay, styles.scale)}>
              <ScaleBar />
            </div>
          </MapView>
        ) : (
          <div className={styles.empty}>
            <StatePanel
              type="loading"
              icon="map"
              title="Waiting for the vehicle"
              body="The map follows the active vehicle once it reports a position."
            />
          </div>
        )}
      </div>
    </div>
  );
}
