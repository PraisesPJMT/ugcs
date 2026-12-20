import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Map as MlMap, MapMouseEvent } from 'maplibre-gl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { FeatureCollection } from 'geojson';
import { cx } from '@/ui/cx';
import { applyTheme, buildStyle } from './style';
import { REF_ZOOM, pxToLngLat } from './projection';
import { MapContext, useMap } from './context';
import { Attribution, OperatorGlyph } from './elements';
import { liveBasemap, registerTileProtocol } from '@/services/mapTiles';
import { useOperatorLocation } from '@/services/geolocation';
import styles from './Map.module.css';

// Bundled worker (offline; Vite serves it as an asset). Module worker in MapLibre 5.
maplibregl.setWorkerUrl(workerUrl);

export interface MapViewProps {
  /** Initial centre in Operate design px (defaults to the Figma frame centre). */
  centerPx?: [number, number] | undefined;
  zoom?: number | undefined;
  /**
   * Live basemap only: initial centre [lon, lat] (the vehicle, a mission…).
   * Without it the map opens on the operator's location.
   */
  center?: [number, number] | undefined;
  /** Live basemap only: draw the tile credit (false when the screen places its own). */
  attribution?: boolean | undefined;
  /** GeoJSON for the overlay sources. */
  geofence?: FeatureCollection | undefined;
  paths?: FeatureCollection | undefined;
  footprint?: FeatureCollection | undefined;
  onPointer?: ((lngLat: [number, number] | null) => void) | undefined;
  className?: string | undefined;
  /** Markers and HTML overlays rendered on top of the map. */
  children?: ReactNode;
  label?: string | undefined;
}

/**
 * MapLibre map with the offline, token-styled basemap (OPS-03). Interactive
 * (pan/zoom/rotate); overlays (vitals, PFD…) sit on top and never block it.
 */
export function MapView({
  centerPx = [776, 464],
  zoom = REF_ZOOM,
  center,
  attribution = true,
  geofence,
  paths,
  footprint,
  onPointer,
  className,
  children,
  label = 'Map',
}: MapViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);
  const live = liveBasemap();
  const operator = useOperatorLocation();
  const target = live ? (center ?? operator ?? undefined) : undefined;
  // Opened without a position: the first one to arrive (vehicle fix, else the
  // operator's location) centres the map, unless the user already moved it.
  const centred = useRef(!!target);
  const touched = useRef(false);
  const pointer = useRef(onPointer);
  useEffect(() => {
    pointer.current = onPointer;
  }, [onPointer]);

  useEffect(() => {
    const el = host.current;
    if (!el) return undefined;
    registerTileProtocol();
    const start = live ? target : pxToLngLat(...centerPx);
    const m = new maplibregl.Map({
      container: el,
      style: buildStyle(el, REF_ZOOM, live),
      // Live with no vehicle and no location fix yet: the whole world.
      center: start ?? [0, 20],
      zoom: start ? zoom : 1.5,
      attributionControl: false,
      fadeDuration: 0,
      maxZoom: 20,
      minZoom: live ? 1 : 10,
      dragRotate: true,
      pitchWithRotate: false,
    });
    m.on('load', () => setMap(m));
    m.on('mousemove', (e: MapMouseEvent) => pointer.current?.([e.lngLat.lng, e.lngLat.lat]));
    m.on('mouseout', () => pointer.current?.(null));
    const touch = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) touched.current = true;
    };
    m.on('movestart', touch);
    // Theme switch flips data-theme on an ancestor; re-read tokens, no React render.
    const themed = el.closest('[data-theme]') ?? document.documentElement;
    const mo = new MutationObserver(() => applyTheme(m, el));
    mo.observe(themed, { attributes: true, attributeFilter: ['data-theme'] });
    if (themed !== document.documentElement) {
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    return () => {
      mo.disconnect();
      m.remove();
      setMap(null);
    };
    // Initial view only; later changes go through the map instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map || !target || centred.current) return;
    centred.current = true;
    if (!touched.current) map.jumpTo({ center: target, zoom });
  }, [map, target, zoom]);

  useEffect(() => {
    if (!map) return;
    const set = (id: string, data: FeatureCollection | undefined) => {
      const src = map.getSource(id);
      if (src && 'setData' in src && data) (src as maplibregl.GeoJSONSource).setData(data);
    };
    set('geofence', geofence);
    set('paths', paths);
    set('footprint', footprint);
  }, [map, geofence, paths, footprint]);

  return (
    <div className={cx(styles.map, className)}>
      <div ref={host} className={styles.canvas} role="region" aria-label={label} />
      <MapContext.Provider value={map}>
        {map && live && operator && (
          <MapMarker lngLat={operator}>
            <OperatorGlyph />
          </MapMarker>
        )}
        {map && children}
      </MapContext.Provider>
      {live && attribution && (
        <div className={styles.liveAttribution}>
          <Attribution />
        </div>
      )}
    </div>
  );
}

export interface MapMarkerProps {
  lngLat: [number, number];
  /** Degrees clockwise; rotates with the map bearing (map-aligned). */
  rotation?: number | undefined;
  anchor?: maplibregl.PositionAnchor | undefined;
  offset?: [number, number] | undefined;
  children: ReactNode;
}

/** An HTML marker whose content is rendered by React through a portal. */
export function MapMarker({
  lngLat,
  rotation = 0,
  anchor = 'center',
  offset,
  children,
}: MapMarkerProps) {
  const map = useMap();
  const [el] = useState(() => document.createElement('div'));
  const marker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    if (!map) return undefined;
    const mk = new maplibregl.Marker({
      element: el,
      anchor,
      ...(offset ? { offset } : {}),
      rotationAlignment: 'map',
    })
      .setLngLat(lngLat)
      .addTo(map);
    marker.current = mk;
    return () => {
      mk.remove();
      marker.current = null;
    };
    // Position/rotation are updated below without re-creating the marker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, el, anchor]);
  useEffect(() => {
    marker.current?.setLngLat(lngLat);
  }, [lngLat]);
  useEffect(() => {
    marker.current?.setRotation(rotation);
  }, [rotation]);
  return createPortal(children, el);
}
