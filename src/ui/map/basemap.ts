import type { FeatureCollection, Geometry } from 'geojson';
import { BASEMAP, BASEMAP_OFFSET, type BaseItem } from './basemapData';
import { pxToLngLat } from './projection';
import { flattenPath } from './svgPath';

type Kind = 'polygon' | 'line';

function collection(items: readonly BaseItem[], kind: Kind): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: items.flatMap(([ox, oy, , d]) =>
      flattenPath(d).map((ring) => {
        const coords = ring.map(([x, y]) =>
          pxToLngLat(x + ox + BASEMAP_OFFSET.x, y + oy + BASEMAP_OFFSET.y),
        );
        const geometry: Geometry =
          kind === 'polygon'
            ? { type: 'Polygon', coordinates: [coords] }
            : { type: 'LineString', coordinates: coords };
        return { type: 'Feature', properties: {}, geometry };
      }),
    ),
  };
}

let cache: Record<string, FeatureCollection> | null = null;

/** The offline basemap as GeoJSON, one collection per style layer. */
export function basemapSources(): Record<string, FeatureCollection> {
  cache ??= {
    contours: collection(BASEMAP.contours, 'line'),
    parks: collection(BASEMAP.parks, 'polygon'),
    water: collection(BASEMAP.water, 'polygon'),
    buildings: collection(BASEMAP.buildings, 'polygon'),
    roadsMinor: collection(BASEMAP.roadsMinor, 'line'),
    roadsMajor: collection(BASEMAP.roadsMajor, 'line'),
  };
  return cache;
}
