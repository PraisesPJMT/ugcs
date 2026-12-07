import { expect, test } from '@playwright/test';

/**
 * Operate states, rotorcraft: link lost (DLG-03, Figma 76:12130 / 111:25100)
 * and failsafe (DLG-04, 76:13147 / 111:25191).
 */
for (const theme of ['light', 'dark'] as const) {
  test(`link lost · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&state=link-lost#/`);
    await expect(page.getByRole('status').filter({ hasText: 'LINK LOST' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reconnect' })).toBeVisible();
    // Commands are unavailable without a link; emergency control says why.
    await expect(page.getByRole('button', { name: /Hold to return/ })).toBeDisabled();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    await expect(page).toHaveScreenshot(`dlg03-link-lost-${theme}.png`, {
      maxDiffPixelRatio: 0.02,
    });
  });

  test(`failsafe · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&state=failsafe#/`);
    const panel = page.getByRole('alertdialog', { name: /Failsafe active/ });
    await expect(panel).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    await expect(page).toHaveScreenshot(`dlg04-failsafe-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('acknowledging the failsafe closes its panel but keeps the state', async ({ page }) => {
  await page.goto('/?state=failsafe#/');
  const panel = page.getByRole('alertdialog', { name: /Failsafe active/ });
  await panel.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByText('Failsafe · RTL')).toBeVisible();
});
