import { expect, test, type Page } from '@playwright/test';

/**
 * Payload window WIN-01 (Figma 79:3672 / 111:46883), video docked out
 * (115:6023 / 115:6297) and the undocked video window WIN-03 (115:6571 / 115:6781).
 */
const settle = async (page: Page) => {
  await page.locator('.maplibregl-canvas').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
};

for (const theme of ['light', 'dark'] as const) {
  test(`payload window · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/payload`);
    await expect(page.getByRole('complementary', { name: 'Payload controls' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`win01-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`video docked out · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&docked=out#/payload`);
    await expect(page.getByText('EO · Main is in its own window')).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`win01-docked-out-${theme}.png`, {
      maxDiffPixelRatio: 0.02,
    });
  });

  test(`video window · ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?theme=${theme}#/video/eo-main`);
    await expect(page.getByRole('heading', { name: 'Video — EO · Main' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`win03-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('camera actions update the stage, panel and capture log', async ({ page }) => {
  await page.goto('/#/payload');
  const log = page.getByRole('region', { name: 'Capture log' });
  await expect(page.getByText('142 stills · 2 clips')).toBeVisible();

  await page.getByRole('button', { name: 'Capture still' }).first().click();
  await expect(page.getByText('143 stills · 2 clips')).toBeVisible();
  await expect(log.getByText('Still 0143')).toBeVisible();

  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible();
  await expect(log.getByText('Clip 02 · 4K30')).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Camera' }).getByText('Record')).toBeVisible();

  const zoom = page.getByRole('slider', { name: 'Zoom' }).first();
  await zoom.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(zoom).toHaveAttribute('aria-valuenow', '5');
});

test('Ctrl+Shift+D docks the feed out and back; gimbal stays usable', async ({ page }) => {
  await page.goto('/#/payload');
  await expect(page.getByRole('toolbar', { name: 'Video feed' })).toBeVisible();
  await page.keyboard.press('Control+Shift+D');
  await expect(page.getByText('EO · Main is in its own window')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Gimbal' })).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Camera' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Dock back' }).click();
  await expect(page.getByRole('toolbar', { name: 'Video feed' })).toBeVisible();
});

test('video window docks back to the payload window', async ({ page }) => {
  await page.goto('/#/video/eo-main');
  await page.getByRole('button', { name: 'Dock back', exact: true }).click();
  await expect(page).toHaveURL(/#\/payload$/);
  await expect(page.getByRole('toolbar', { name: 'Video feed' })).toBeVisible();
});

test('splitter keeps the controls column within 360–560 px', async ({ page }) => {
  await page.goto('/#/payload');
  const sep = page.getByRole('separator', { name: 'Resize payload controls' });
  await sep.focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowLeft');
  const panel = page.getByRole('complementary', { name: 'Payload controls' });
  expect(Math.round((await panel.boundingBox())?.width ?? 0)).toBeLessThanOrEqual(560);
  for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowRight');
  expect(Math.round((await panel.boundingBox())?.width ?? 0)).toBeGreaterThanOrEqual(360);
});
