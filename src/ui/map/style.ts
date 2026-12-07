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
};

/**
 * Offline style: the bundled basemap (no network tiles) plus mission overlay
 * sources. Line widths are the Figma stroke weights at the reference zoom.
 */
export function buildStyle(el: Element, refZoom: number): StyleSpecification {
  const src = basemapSources();
  const t = (n: string) => token(el, n);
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
      geofence: { type: 'geojson', data: EMPTY },
      paths: { type: 'geojson', data: EMPTY },
      footprint: { type: 'geojson', data: EMPTY },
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
