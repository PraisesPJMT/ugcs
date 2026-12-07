import { expect, test } from '@playwright/test';

/**
 * Operate overlays (Figma 76:14184 / 111:25292): tile detail popover (GLB-15),
 * mode selector (OPS-09), map context menu (OPS-16) with guided confirm (OPS-15).
 */
for (const theme of ['light', 'dark'] as const) {
  test(`overlays · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/`);
    await page.locator('.maplibregl-canvas').waitFor();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: /^Battery/ }).click();
    await expect(page.getByRole('dialog', { name: 'Power · Battery 1' })).toBeVisible();
    await page.mouse.click(860, 570, { button: 'right' });
    await page.getByRole('menuitemradio', { name: 'Go to here' }).click();
    await expect(page.getByRole('button', { name: 'Go to point' })).toBeVisible();
    await page.getByRole('button', { name: 'Change mode' }).click();
    await expect(page.getByRole('searchbox', { name: /Search modes/ })).toBeVisible();
    await page.getByRole('button', { name: /^Battery/ }).click();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    await expect(page).toHaveScreenshot(`ops-overlays-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('mode selector filters and reports unavailable modes', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Change mode' }).click();
  await page.getByRole('searchbox', { name: /Search modes/ }).fill('loi');
  await expect(page.getByRole('menuitemradio', { name: 'Loiter' })).toBeVisible();
  await expect(page.getByRole('menuitemradio', { name: 'Land' })).toHaveCount(0);
  await page.getByRole('menuitemradio', { name: 'Loiter' }).click();
  await expect(page.getByText('Mode Loiter accepted')).toBeVisible();
});
