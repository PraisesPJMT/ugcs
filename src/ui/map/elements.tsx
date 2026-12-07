import { liveBasemap } from '@/services/mapTiles';
import { useEffect, useState } from 'react';
import { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { useMap } from './context';
import { fmtDistance, fmtLatLon, niceScale } from './format';
import styles from './Map.module.css';

export type WaypointType =
  'planned' | 'target' | 'completed' | 'takeoff' | 'land' | 'loiter' | 'roi';

const CIRCLE26 = 'M29 16a13 13 0 1 1-26 0a13 13 0 1 1 26 0Z';

/** Map/Waypoint (Figma 14:72): 32 × 32, plate halo + ring + label. */
export function WaypointGlyph({ type, label }: { type: WaypointType; label: string }) {
  const cls =
    type === 'completed'
      ? styles.completed
      : type === 'target'
        ? styles.target
        : type === 'roi'
          ? styles.roi
          : undefined;
  return (
    <svg className={cx(styles.svg, cls)} width={32} height={32} viewBox="0 0 32 32" aria-hidden>
      {type === 'roi' ? (
        <>
          <path className={styles.plate} d="M16 3L29 16L16 29L3 16Z" />
          <path className={styles.wpRing} d="M16 6L26 16L16 26L6 16Z" />
        </>
      ) : (
        <>
          <path className={styles.plate} d={CIRCLE26} />
          <circle className={styles.wpRing} cx={16} cy={16} r={11} />
          {type === 'loiter' && <circle className={styles.loiter} cx={16} cy={16} r={15} />}
        </>
      )}
      <text
        className={styles.wpText}
        x={16}
        y={16.5}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {label}
      </text>
    </svg>
  );
}

/** Map/Home (14:31). */
export function HomeGlyph() {
  return (
    <svg className={styles.svg} width={28} height={28} viewBox="0 0 28 28" aria-hidden>
      <circle className={styles.plate} cx={14} cy={14} r={12} />
      <circle className={styles.home} cx={14} cy={14} r={10} />
      <path className={styles.homeIcon} d="M9 14.5L14 10L19 14.5M10.5 13.5V18H17.5V13.5" />
    </svg>
  );
}

/**
 * Operator / ground station position (from the OS location service). Not in
 * the Figma library: drawn in the Home glyph's language, solid centre.
 */
export function OperatorGlyph() {
  return (
    <svg
      className={styles.svg}
      width={20}
      height={20}
      viewBox="0 0 20 20"
      aria-label="Your location"
    >
      <circle className={styles.plate} cx={10} cy={10} r={9} />
      <circle className={styles.home} cx={10} cy={10} r={7} />
      <circle className={styles.operatorDot} cx={10} cy={10} r={3} />
    </svg>
  );
}

/** Map/Rally point (14:73). */
export function RallyGlyph() {
  return (
    <svg className={styles.svg} width={28} height={28} viewBox="0 0 28 28" aria-hidden>
      <path className={styles.plate} d="M14 2L26 14L14 26L2 14Z" />
      <path className={styles.rally} d="M14 5L23 14L14 23L5 14Z" />
      <path className={styles.rallyIcon} d="M11 18V9L17 11.5L11 14" />
    </svg>
  );
}

/** Map/Geofence vertex (14:86). */
export function GeofenceVertexGlyph({ selected }: { selected?: boolean }) {
  return (
    <svg className={styles.svg} width={20} height={20} viewBox="0 0 20 20" aria-hidden>
      <rect className={styles.plate} x={3} y={3} width={14} height={14} />
      <rect
        className={selected ? styles.fenceVertexSelected : styles.fenceVertex}
        x={5}
        y={5}
        width={10}
        height={10}
      />
    </svg>
  );
}

export type VehicleMarkerState = 'active' | 'selected' | 'stale' | 'lost';
const CHEVRON = 'M20 8L30 32L20 26.5L10 32Z';

/**
 * Map/Vehicle marker (14:30). The chevron shows heading (map-aligned, so it
 * compensates for map bearing); the label plate stays upright.
 */
export function VehicleMarker({
  heading,
  label,
  state = 'active',
}: {
  heading: number;
  label: string;
  state?: VehicleMarkerState;
}) {
  const map = useMap();
  const [bearing, setBearing] = useState(() => map?.getBearing() ?? 0);
  useEffect(() => {
    if (!map) return undefined;
    const on = () => setBearing(map.getBearing());
    map.on('rotate', on);
    return () => {
      map.off('rotate', on);
    };
  }, [map]);
  return (
    <div className={cx(styles.vehicle, styles[state])}>
      <svg
        className={cx(styles.svg, styles.vehicleGlyph)}
        width={40}
        height={40}
        viewBox="0 0 40 40"
        aria-hidden
      >
        {state === 'selected' && <circle className={styles.selectedRing} cx={20} cy={20} r={18} />}
        {state === 'lost' && <circle className={styles.lostRing} cx={20} cy={20} r={18.25} />}
        <g transform={`rotate(${heading - bearing} 20 20)`}>
          <path className={styles.chevronHalo} d={CHEVRON} />
          <path className={styles.chevron} d={CHEVRON} />
        </g>
      </svg>
      <span className={cx(styles.vehicleLabel, 'ugcs-type-label-micro')}>{label}</span>
    </div>
  );
}

/** Camera footprint apex dot (the outline is a map line layer). */
export function FootprintDot() {
  return (
    <svg className={styles.svg} width={8} height={8} viewBox="0 0 8 8" aria-hidden>
      <circle className={styles.footDot} cx={4} cy={4} r={4} />
    </svg>
  );
}

export interface MapControlGroupProps {
  onLayers?: () => void;
  onCentre?: () => void;
  /** Overrides for views that are not a MapLibre map (ROV local frame). */
  onZoomIn?: () => void;
  onZoomOut?: () => void;
}

/** Map/Control group (14:103): zoom in/out, reset north, centre on vehicle, layers. */
export function MapControlGroup({ onLayers, onCentre, onZoomIn, onZoomOut }: MapControlGroupProps) {
  const map = useMap();
  const items = [
    { label: 'Zoom in', icon: 'plus', run: () => (onZoomIn ? onZoomIn() : map?.zoomIn()) },
    { label: 'Zoom out', icon: 'minus', run: () => (onZoomOut ? onZoomOut() : map?.zoomOut()) },
    { label: 'Reset north', icon: 'compass', run: () => map?.resetNorthPitch() },
    { label: 'Centre on vehicle', icon: 'locate', run: () => onCentre?.() },
    { label: 'Layers', icon: 'layers', run: () => onLayers?.() },
  ] as const;
  return (
    <div
      className={styles.controlGroup}
      role="toolbar"
      aria-label="Map controls"
      aria-orientation="vertical"
    >
      {items.map((i) => (
        <button
          key={i.label}
          type="button"
          className={styles.control}
          aria-label={i.label}
          title={i.label}
          onClick={i.run}
        >
          <Icon name={i.icon} />
        </button>
      ))}
    </div>
  );
}

/** Map/Scale bar (14:127), live with zoom and latitude. */
export function ScaleBar() {
  const map = useMap();
  const [mpp, setMpp] = useState(2);
  useEffect(() => {
    if (!map) return undefined;
    const update = () => {
      const lat = map.getCenter().lat;
      setMpp((78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** map.getZoom());
    };
    update();
    map.on('move', update);
    return () => {
      map.off('move', update);
    };
  }, [map]);
  const { metres, px } = niceScale(mpp);
  return (
    <div
      className={cx(styles.overlayPlate, styles.scaleBar)}
      style={{ width: 108 }}
      aria-label={`Scale ${fmtDistance(metres)}`}
    >
      <span className="ugcs-type-readout-xs">{fmtDistance(metres)}</span>
      <div className={styles.scaleTrack} style={{ width: px }} />
    </div>
  );
}

/** Map/Coordinate readout (14:157), decimal format. */
export function CoordinateReadout({
  lat,
  lon,
  amsl,
}: {
  lat: number;
  lon: number;
  amsl?: number | undefined;
}) {
  return (
    <div className={cx(styles.overlayPlate, styles.coords)}>
      <Icon name="crosshair" size="sm" />
      <span className="ugcs-type-readout-xs">{fmtLatLon(lat, lon)}</span>
      {amsl !== undefined && (
        <span className="ugcs-type-readout-xs">AMSL {Math.round(amsl)} m</span>
      )}
    </div>
  );
}

/** Credit for the basemap in use (the live tiles carry OpenFreeMap's terms). */
const attributionText = () =>
  liveBasemap() ? 'OpenFreeMap © OpenMapTiles © OpenStreetMap' : '© OpenStreetMap contributors';

/** Map/Attribution (14:193). */
export function Attribution({ text = attributionText() }: { text?: string }) {
  return (
    <div className={cx(styles.overlayPlate, styles.attribution, 'ugcs-type-label-micro')}>
      {text}
    </div>
  );
}
