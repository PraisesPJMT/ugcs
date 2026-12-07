import { create } from 'zustand';

/** Payload domain store. Shape is filled in when the payload feature is built. */
export type PayloadState = Record<string, never>;

export const usePayloadStore = create<PayloadState>()(() => ({}));
