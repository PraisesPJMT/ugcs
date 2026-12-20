import { useEffect, useMemo, useState } from 'react';
import type { MapMouseEvent } from 'maplibre-gl';
import {
  CoordinateReadout,
  GeofenceVertexGlyph,
  HomeGlyph,
  MapControlGroup,
  MapMarker,
  MapView,
  knownPosition,
  RallyGlyph,
  ScaleBar,
  WaypointGlyph,
  useMap,
} from '@/ui/map';
import { cx } from '@/ui/cx';
import { geofence, missionPaths, waypointMarkers } from '@/features/operate/model';
import type { Mission, MissionDraft } from '@/services/types';
import { terrain } from '@/services/terrain';
import styles from './Plan.module.css';

export type PlanTool = 'select' | 'waypoint' | 'survey';

/** Plan's map view: the Operate geography framed for the narrower Plan map (Figma 78:3431). */
const PLAN_CENTRE: [number, number] = [1076, 487];

/** The draft in the shape the Operate map helpers draw (everything planned). */
const asMission = (d: MissionDraft): Mission => ({
  id: d.missionId,
  name: d.name,
  items: d.items,
  geofence: d.geofence,
  home: d.home,
  currentSeq: 0,
  sync: 'modified',
  totalDistM: 0,
  remainingS: 0,
});

export interface PlanMapProps {
  draft: MissionDraft;
  view: 'mission' | 'fence';
  tool: PlanTool;
  selected: number | null;
  onSelect: (seq: number) => void;
  /** Click on the map with the waypoint tool; `insert` with Shift held. */
  onPlace: (lngLat: [number, number], insert: boolean) => void;
  children?: React.ReactNode;
}

/**
 * Mission map (MIS-01): planned path, numbered waypoints, home, rally points,
 * geofence. Markers select their item; the waypoint tool places items.
 */
export function PlanMap({
  draft,
  view,
  tool,
  selected,
  onSelect,
  onPlace,
  children,
}: PlanMapProps) {
  const m = useMemo(() => asMission(draft), [draft]);
  const paths = useMemo(() => missionPaths(m), [m]);
  const fence = useMemo(() => geofence(m), [m]);
  const markers = useMemo(() => waypointMarkers(m), [m]);
  const [pointer, setPointer] = useState<[number, number] | null>(null);
  const sel = markers.find((w) => w.seq === selected);
  const coord = pointer ?? draft.home;

  return (
    <MapView
      className={cx(styles.map, tool === 'waypoint' && view === 'mission' && styles.placing)}
      label="Plan map"
      centerPx={PLAN_CENTRE}
      center={knownPosition(draft.home)}
      paths={paths}
      geofence={fence}
      onPointer={setPointer}
    >
      <MapMarker lngLat={draft.home}>
        <HomeGlyph />
      </MapMarker>
      {draft.rally.map((r) => (
        <MapMarker key={`${r[0]},${r[1]}`} lngLat={r}>
          <RallyGlyph />
        </MapMarker>
      ))}
      {view === 'fence' &&
        draft.geofence?.map((v, k) => (
          <MapMarker key={`${v[0]},${v[1]}`} lngLat={v}>
            <span aria-label={`Fence vertex ${k + 1}`}>
              <GeofenceVertexGlyph />
            </span>
          </MapMarker>
        ))}
      {sel && (
        <MapMarker lngLat={sel.lngLat}>
          <span className={styles.selectionRing} aria-hidden />
        </MapMarker>
      )}
      {markers.map((w) => (
        <MapMarker key={w.seq} lngLat={w.lngLat}>
          <button
            type="button"
            className={styles.marker}
            aria-label={`Item ${w.seq}`}
            aria-pressed={w.seq === selected}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(w.seq);
            }}
          >
            <WaypointGlyph type={w.type} label={w.label} />
          </button>
        </MapMarker>
      ))}
      <PlaceOnClick enabled={view === 'mission' && tool === 'waypoint'} onPlace={onPlace} />
      <div className={cx(styles.overlay, styles.controls)}>
        <MapControlGroup />
      </div>
      <div className={cx(styles.overlay, styles.scale)}>
        <ScaleBar />
      </div>
      <div className={cx(styles.overlay, styles.coords)}>
        <CoordinateReadout lat={coord[1]} lon={coord[0]} amsl={terrain.at(coord[0], coord[1])} />
      </div>
      {children}
    </MapView>
  );
}

/** Waypoint tool: a click on the map (not a marker) places an item. */
function PlaceOnClick({
  enabled,
  onPlace,
}: {
  enabled: boolean;
  onPlace: (lngLat: [number, number], insert: boolean) => void;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || !enabled) return undefined;
    const click = (e: MapMouseEvent) =>
      onPlace([e.lngLat.lng, e.lngLat.lat], e.originalEvent.shiftKey);
    map.on('click', click);
    return () => {
      map.off('click', click);
    };
  }, [map, enabled, onPlace]);
  return null;
}
