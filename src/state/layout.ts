import { create } from 'zustand';

/** Layout domain store. Shape is filled in when the layout feature is built. */
export type LayoutState = Record<string, never>;

export const useLayoutStore = create<LayoutState>()(() => ({}));
