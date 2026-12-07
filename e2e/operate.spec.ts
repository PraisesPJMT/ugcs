import { expect, test } from '@playwright/test';

// OPS-01 Operate v2 · rotorcraft (Figma 63:10211 Light / 63:11028 Dark),
// driven by the deterministic web scenario backend.
for (const theme of ['light', 'dark'] as const) {
  test(`OPS-01 operate rotorcraft · ${theme}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/?theme=${theme}&scenario=rotorcraft#/`);
    await expect(page.getByRole('toolbar', { name: 'Vehicle commands' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800); // map tiles/style settle
    expect(errors).toEqual([]);
    await expect(page).toHaveScreenshot(`ops01-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}
