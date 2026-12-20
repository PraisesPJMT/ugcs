import { expect, test } from '@playwright/test';

/**
 * Operate v2 per vehicle profile, Light + Dark, driven by the deterministic
 * web scenario backend. Figma: rotorcraft OPS-01 63:10211, UGV 74:11513,
 * ROV 77:14123, fixed-wing 77:15254, VTOL 77:16149 (Dark twins 63:11028,
 * 111:25016, 111:25422, 111:25501, 111:25594).
 */
const PROFILES = [
  { scenario: 'rotorcraft', shot: 'ops01' },
  { scenario: 'ugv', shot: 'ops01-ugv' },
  { scenario: 'rov', shot: 'ops01-rov' },
  { scenario: 'fixed-wing', shot: 'ops01-fw' },
  { scenario: 'vtol', shot: 'ops01-vtol' },
] as const;

for (const { scenario, shot } of PROFILES) {
  for (const theme of ['light', 'dark'] as const) {
    test(`operate ${scenario} · ${theme}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`/?theme=${theme}&scenario=${scenario}#/`);
      await expect(page.getByRole('toolbar', { name: 'Vehicle commands' })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(800); // map style settles
      expect(errors).toEqual([]);
      await expect(page).toHaveScreenshot(`${shot}-${theme}.png`, { maxDiffPixelRatio: 0.02 });
    });
  }
}

test('ROV shows the local position view instead of the map', async ({ page }) => {
  await page.goto('/?scenario=rov#/');
  await expect(page.getByRole('region', { name: 'Local position view' })).toBeVisible();
  await expect(page.getByLabel('Operate map')).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Dive log' })).toBeVisible();
});
