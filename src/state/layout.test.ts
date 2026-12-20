import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LAYOUT, useLayoutStore } from './layout';

describe('layout store', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    await useLayoutStore.getState().load('operate', 'multirotor');
    await useLayoutStore.getState().reset();
  });

  it('persists per workspace × profile and restores on load', async () => {
    useLayoutStore.getState().setPfdScale(1.25);
    vi.runAllTimers();
    await useLayoutStore.getState().load('operate', 'rover');
    expect(useLayoutStore.getState().pfdScale).toBe(DEFAULT_LAYOUT.pfdScale);
    await useLayoutStore.getState().load('operate', 'multirotor');
    expect(useLayoutStore.getState().pfdScale).toBe(1.25);
  });

  it('reset restores defaults', async () => {
    useLayoutStore.getState().setFlightData({ w: 300, h: 200 });
    await useLayoutStore.getState().reset();
    expect(useLayoutStore.getState().flightData).toEqual(DEFAULT_LAYOUT.flightData);
  });
});
