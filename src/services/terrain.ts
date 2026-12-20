import { terrainAmsl } from './sim/plan';

/**
 * Terrain elevation service (m AMSL). Backed by the simulator's synthetic
 * model until the offline SRTM 30 m tiles are bundled; the source label is
 * what the elevation profile names.
 */
export const terrain = {
  source: 'SRTM 30 m',
  at: (lon: number, lat: number): number => terrainAmsl(lon, lat),
};
