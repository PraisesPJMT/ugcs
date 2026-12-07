import { describe, expect, it } from 'vitest';
import { flightDataConstrain, pfdReadout, pfdScaleFrom, pfdSizeFor } from './sizing';
import { flightDataLayout } from '@/ui/instruments';

describe('PFD sizing (D-82)', () => {
  it('scales uniformly from either axis and clamps 80–160 %', () => {
    expect(pfdScaleFrom({ w: 837, h: 0 }, 'x')).toBe(1.35);
    expect(pfdScaleFrom({ w: 0, h: 276 * 1.4 }, 'y')).toBe(1.4);
    expect(pfdScaleFrom({ w: 100, h: 100 }, 'xy')).toBe(0.8);
    expect(pfdScaleFrom({ w: 5000, h: 5000 }, 'xy')).toBe(1.6);
  });
  it('snaps at 100/125/150 %', () => {
    expect(pfdScaleFrom({ w: 620 * 1.02, h: 0 }, 'x')).toBe(1);
    expect(pfdScaleFrom({ w: 620 * 1.27, h: 0 }, 'x')).toBe(1.25);
    expect(pfdScaleFrom({ w: 620 * 1.48, h: 0 }, 'x')).toBe(1.5);
  });
  it('clamps to the free map area', () => {
    expect(pfdScaleFrom({ w: 2000, h: 2000 }, 'xy', { w: 744, h: 400 })).toBe(1.2);
  });
  it('formats the readout like Figma', () => {
    expect(pfdReadout(pfdSizeFor(1.35))).toBe('135 % · 837 × 373');
  });
});

describe('Flight data sizing (D-82)', () => {
  it('clamps width 140–360 and height to 60 % of the map', () => {
    expect(flightDataConstrain({ w: 50, h: 50 }, 900)).toEqual({ w: 140, h: 96 });
    expect(flightDataConstrain({ w: 900, h: 900 }, 900)).toEqual({ w: 360, h: 540 });
  });
  it('reflows to two columns at 220 px and shows more fields with height', () => {
    expect(flightDataLayout(172, 276, 9)).toEqual({ cols: 1, visible: 4 });
    expect(flightDataLayout(280, 373, 9)).toEqual({ cols: 2, visible: 9 });
    expect(flightDataLayout(280, 373, 7).visible).toBe(7);
  });
});
