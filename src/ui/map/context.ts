import { createContext, useContext } from 'react';
import type { Map as MlMap } from 'maplibre-gl';

export const MapContext = createContext<MlMap | null>(null);
/** The MapLibre instance of the enclosing MapView (null until loaded). */
export const useMap = () => useContext(MapContext);
