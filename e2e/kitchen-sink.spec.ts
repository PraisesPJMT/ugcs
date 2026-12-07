import { expect, test } from '@playwright/test';

// Stage 2 component gallery: every primitive in Light and Dark side by side.
test('kitchen sink renders both themes without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/kitchen-sink');
  await expect(page.locator('[data-theme="light"]').first()).toBeVisible();
  await expect(page.locator('[data-theme="dark"]').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(1920);
  expect(errors).toEqual([]);
  await expect(page).toHaveScreenshot('kitchen-sink.png', {
    fullPage: true,
    animations: 'disabled',
    maxDiffPixelRatio: 0.01,
  });
});
