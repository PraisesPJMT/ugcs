import * as maplibregl from 'maplibre-gl';
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './window';

/**
 * Live basemap: in the desktop app MapLibre asks for `ugcs://tiles/z/x/y` and
 * `ugcs://glyphs/<fontstack>/<range>`; Rust serves them from its SQLite tile
 * cache (fetching OpenFreeMap when online). The web build keeps the bundled,
 * drawn basemap so screenshots stay deterministic.
 */
export const liveBasemap = (): boolean => isTauri();

let registered = false;

export function registerTileProtocol(): void {
  if (registered || !liveBasemap()) return;
  registered = true;
  maplibregl.addProtocol('ugcs', async (params) => {
    const url = new URL(params.url);
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    let data: ArrayBuffer;
    if (url.host === 'tiles') {
      const [z, x, y] = parts.map(Number);
      data = await invoke<ArrayBuffer>('map_tile', { z, x, y });
    } else if (url.host === 'glyphs') {
      const [fontstack, file] = parts;
      data = await invoke<ArrayBuffer>('map_style_asset', {
        fontstack,
        range: (file ?? '').replace(/\.pbf$/, ''),
      });
    } else {
      throw new Error(`Unknown map resource ${params.url}`);
    }
    return { data };
  });
}
