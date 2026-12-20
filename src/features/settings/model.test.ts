import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, mergeSettings } from '@/services/settings';
import { applyPreset, searchSections, setQuantity, settingsSection, unitsExample } from './model';

const units = DEFAULT_SETTINGS.units;

describe('units', () => {
  it('a preset sets every quantity; changing one marks Custom', () => {
    const imperial = applyPreset(units, 'imperial');
    expect(imperial).toMatchObject({
      preset: 'imperial',
      altitude: 'ft',
      speed: 'mph',
      temperature: 'f',
    });
    const custom = setQuantity(imperial, 'speed', 'kn');
    expect(custom.preset).toBe('custom');
    expect(setQuantity(custom, 'speed', 'mph').preset).toBe('imperial');
  });

  it('shows the example in the chosen units', () => {
    expect(unitsExample(units)).toBe('ALT 58.2 m · GS 12.4 m/s · 14 °C · 1013 hPa');
    expect(unitsExample(applyPreset(units, 'imperial'))).toBe(
      'ALT 191 ft · GS 27.7 mph · 57 °F · 29.91 inHg',
    );
  });
});

describe('settings', () => {
  it('merges saved sections over defaults (new keys keep defaults)', () => {
    const s = mergeSettings({ general: { ...DEFAULT_SETTINGS.general, theme: 'dark' } });
    expect(s.general.theme).toBe('dark');
    expect(s.alerts.holdS).toBe(1.5);
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('search matches labels and keywords; unknown sections fall back to General', () => {
    expect(searchSections('h265').map((s) => s.value)).toEqual(['video']);
    expect(searchSections('hold').map((s) => s.value)).toEqual(['alerts']);
    expect(searchSections('')).toHaveLength(10);
    expect(settingsSection('nope')).toBe('general');
  });
});
