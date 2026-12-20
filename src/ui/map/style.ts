import type { FeatureCollection } from 'geojson';
import type { Map as MlMap, StyleSpecification } from 'maplibre-gl';
import { basemapSources } from './basemap';

/** Reads a token from the element's computed style (resolves the active theme). */
export const token = (el: Element, name: string) =>
  getComputedStyle(el).getPropertyValue(`--ugcs-${name}`).trim();

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Layer id → [paint property, token] pairs; re-applied when the theme flips. */
type PaintProp = Parameters<MlMap['setPaintProperty']>[1];
const THEMED: Record<string, [PaintProp, string][]> = {
  background: [['background-color', 'map-land']],
  contours: [['line-color', 'map-contour']],
  parks: [['fill-color', 'map-park']],
  water: [['fill-color', 'map-water']],
  buildings: [['fill-color', 'map-building']],
  'roads-minor': [['line-color', 'map-road-minor']],
  'roads-major-casing': [['line-color', 'map-contour']],
  'roads-major': [['line-color', 'map-road']],
  geofence: [['line-color', 'map-geofence']],
  'path-completed': [['line-color', 'map-path-completed']],
  'path-planned': [['line-color', 'map-path-planned']],
  'path-active-halo': [['line-color', 'overlay-plate']],
  'path-active': [['line-color', 'nav-target']],
  footprint: [['line-color', 'nav-target']],
  landcover: [['fill-color', 'map-park']],
  waterway: [['line-color', 'map-water']],
  'place-labels': [
    ['text-color', 'text-muted'],
    ['text-halo-color', 'map-land'],
  ],
  'road-labels': [
    ['text-color', 'text-muted'],
    ['text-halo-color', 'map-land'],
  ],
};

const MINOR = ['minor', 'service', 'track', 'path'];
const MAJOR = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];
const zoomed = (...stops: number[]) =>
  ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as never;

/**
 * Live basemap (desktop): OpenFreeMap vector tiles in the OpenMapTiles schema,
 * served through the `ugcs://` protocol from the Rust tile cache. Same layer
 * ids and tokens as the drawn basemap, so theming is shared.
 */
function liveBase(t: (n: string) => string): Pick<StyleSpecification, 'sources' | 'layers'> {
  const v = (id: string, layer: string) => ({ id, source: 'basemap', 'source-layer': layer });
  const label = {
    'text-color': t('text-muted'),
    'text-halo-color': t('map-land'),
    'text-halo-width': 1,
  };
  return {
    sources: {
      basemap: {
        type: 'vector',
        tiles: ['ugcs://tiles/{z}/{x}/{y}'],
        minzoom: 0,
        maxzoom: 14,
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': t('map-land') } },
      {
        ...v('landcover', 'landcover'),
        type: 'fill',
        filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'farmland']]],
        paint: { 'fill-color': t('map-park'), 'fill-antialias': false },
      },
      {
        ...v('parks', 'park'),
        type: 'fill',
        paint: { 'fill-color': t('map-park'), 'fill-antialias': false },
      },
      {
        ...v('water', 'water'),
        type: 'fill',
        paint: { 'fill-color': t('map-water'), 'fill-antialias': false },
      },
      {
        ...v('waterway', 'waterway'),
        type: 'line',
        paint: { 'line-color': t('map-water'), 'line-width': zoomed(10, 1, 18, 8) },
      },
      {
        ...v('contours', 'boundary'),
        type: 'line',
        filter: ['<=', ['get', 'admin_level'], 4],
        paint: { 'line-color': t('map-contour'), 'line-width': 1 },
      },
      {
        ...v('buildings', 'building'),
        type: 'fill',
        minzoom: 13,
        paint: { 'fill-color': t('map-building'), 'fill-antialias': false },
      },
      {
        ...v('roads-minor', 'transportation'),
        type: 'line',
        minzoom: 12,
        filter: ['in', ['get', 'class'], ['literal', MINOR]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': t('map-road-minor'), 'line-width': zoomed(12, 0.5, 16, 5, 20, 32) },
      },
      {
        ...v('roads-major-casing', 'transportation'),
        type: 'line',
        filter: ['in', ['get', 'class'], ['literal', MAJOR]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': t('map-contour'),
          'line-width': zoomed(6, 1, 12, 3, 16, 13, 20, 64),
        },
      },
      {
        ...v('roads-major', 'transportation'),
        type: 'line',
        filter: ['in', ['get', 'class'], ['literal', MAJOR]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': t('map-road'), 'line-width': zoomed(6, 0.5, 12, 2, 16, 9, 20, 48) },
      },
      {
        ...v('road-labels', 'transportation_name'),
        type: 'symbol',
        minzoom: 14,
        layout: {
          'symbol-placement': 'line',
          'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: label,
      },
      {
        ...v('place-labels', 'place'),
        type: 'symbol',
        layout: {
          'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['match', ['get', 'class'], ['city', 'country'], 14, 12],
        },
        paint: label,
      },
    ],
  };
}

/**
 * Offline style: the bundled basemap (no network tiles) plus mission overlay
 * sources. Line widths are the Figma stroke weights at the reference zoom.
 */
export function buildStyle(el: Element, refZoom: number, live = false): StyleSpecification {
  const t = (n: string) => token(el, n);
  const overlays = overlayLayers(t);
  if (live) {
    const base = liveBase(t);
    return {
      version: 8,
      glyphs: 'ugcs://glyphs/{fontstack}/{range}.pbf',
      sources: { ...base.sources, ...overlays.sources },
      layers: [...base.layers, ...overlays.layers],
    };
  }
  const src = basemapSources();
  // Scale widths with zoom so the basemap keeps its drawn proportions.
  const w = (px: number) =>
    [
      'interpolate',
      ['exponential', 2],
      ['zoom'],
      refZoom - 4,
      px / 16,
      refZoom,
      px,
      refZoom + 4,
      px * 16,
    ] as const;
  return {
    version: 8,
    sources: {
      contours: { type: 'geojson', data: src.contours ?? EMPTY },
      parks: { type: 'geojson', data: src.parks ?? EMPTY },
      water: { type: 'geojson', data: src.water ?? EMPTY },
      buildings: { type: 'geojson', data: src.buildings ?? EMPTY },
      roadsMinor: { type: 'geojson', data: src.roadsMinor ?? EMPTY },
      roadsMajor: { type: 'geojson', data: src.roadsMajor ?? EMPTY },
      ...overlays.sources,
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': t('map-land') } },
      {
        id: 'contours',
        type: 'line',
        source: 'contours',
        paint: { 'line-color': t('map-contour'), 'line-width': 1 },
      },
      {
        id: 'parks',
        type: 'fill',
        source: 'parks',
        paint: { 'fill-color': t('map-park'), 'fill-antialias': false },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'water',
        paint: { 'fill-color': t('map-water'), 'fill-antialias': false },
      },
      {
        id: 'buildings',
        type: 'fill',
        source: 'buildings',
        paint: { 'fill-color': t('map-building'), 'fill-antialias': false },
      },
      {
        id: 'roads-minor',
        type: 'line',
        source: 'roadsMinor',
        paint: { 'line-color': t('map-road-minor'), 'line-width': w(5) as never },
      },
      {
        id: 'roads-major-casing',
        type: 'line',
        source: 'roadsMajor',
        paint: { 'line-color': t('map-contour'), 'line-width': w(13) as never },
      },
      {
        id: 'roads-major',
        type: 'line',
        source: 'roadsMajor',
        paint: { 'line-color': t('map-road'), 'line-width': w(9) as never },
      },
      ...overlays.layers,
    ],
  };
}

/** Mission overlays shared by both basemaps (drawn above them). */
function overlayLayers(t: (n: string) => string): Pick<StyleSpecification, 'sources' | 'layers'> {
  return {
    sources: {
      geofence: { type: 'geojson', data: EMPTY },
      paths: { type: 'geojson', data: EMPTY },
      footprint: { type: 'geojson', data: EMPTY },
    },
    layers: [
      {
        id: 'geofence',
        type: 'line',
        source: 'geofence',
        paint: { 'line-color': t('map-geofence'), 'line-width': 2, 'line-dasharray': [4, 3] },
      },
      {
        id: 'path-completed',
        type: 'line',
        source: 'paths',
        filter: ['==', ['get', 'kind'], 'completed'],
        paint: { 'line-color': t('map-path-completed'), 'line-width': 2, 'line-dasharray': [2, 2] },
      },
      {
        id: 'path-planned',
        type: 'line',
        source: 'paths',
        filter: ['==', ['get', 'kind'], 'planned'],
        paint: { 'line-color': t('map-path-planned'), 'line-width': 3 },
      },
      {
        id: 'path-active-halo',
        type: 'line',
        source: 'paths',
        filter: ['==', ['get', 'kind'], 'active'],
        paint: { 'line-color': t('overlay-plate'), 'line-width': 0 },
      },
      {
        id: 'path-active',
        type: 'line',
        source: 'paths',
        filter: ['==', ['get', 'kind'], 'active'],
        paint: { 'line-color': t('nav-target'), 'line-width': 4 },
      },
      {
        id: 'footprint',
        type: 'line',
        source: 'footprint',
        paint: { 'line-color': t('nav-target'), 'line-width': 1, 'line-dasharray': [4, 3] },
      },
    ],
  };
}

/** Re-reads every themed token (theme switch flips an attribute; no React re-render). */
export function applyTheme(map: MlMap, el: Element) {
  for (const [layer, props] of Object.entries(THEMED)) {
    if (!map.getLayer(layer)) continue;
    for (const [prop, name] of props) map.setPaintProperty(layer, prop, token(el, name));
  }
}
