import { expect, test, type Page } from '@playwright/test';

/** Plugins: manager + detail PLG-01/03 (108:405 / 111:48349), update review PLG-02 (108:1204 / 111:48515). */
const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
};

for (const theme of ['light', 'dark'] as const) {
  test(`plugins · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/plugins`);
    await expect(page.getByRole('heading', { name: 'Dropper v2' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`plg01-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`plugin update review · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/plugins`);
    await page.getByRole('button', { name: 'Update Gas mapping to 1.2.0' }).click();
    await expect(
      page.getByRole('dialog', { name: /Install plugin Gas mapping 1\.2\.0/ }),
    ).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`plg02-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('updating without the new permission installs the update without it', async ({ page }) => {
  await page.goto('/#/plugins');
  await page.getByRole('button', { name: 'Update Gas mapping to 1.2.0' }).click();
  const dialog = page.getByRole('dialog', { name: /Install plugin Gas mapping/ });
  await expect(dialog.getByText(/a plugin can never bypass it/)).toBeVisible();
  await dialog.getByRole('checkbox', { name: /Send vehicle commands/ }).uncheck({ force: true });
  await expect(dialog.getByText(/a plugin can never bypass it/)).toBeHidden();
  await dialog.getByRole('button', { name: 'Install update' }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole('row', { name: /Gas mapping/ });
  await expect(row.getByText('1.2.0', { exact: true })).toBeVisible();
  await row.click();
  const detail = page.getByRole('complementary', { name: 'Plugin details' });
  await expect(detail.getByText('Send vehicle commands')).toBeHidden();
  await expect(detail.getByText('Read telemetry')).toBeVisible();
  await expect(page.getByLabel(/^Updates: 1/)).toBeVisible();
});

test('toggle enables a plugin; uninstall asks first', async ({ page }) => {
  await page.goto('/#/plugins');
  const airship = page.getByRole('switch', { name: 'Airship category enabled' });
  await airship.check({ force: true });
  await expect(page.getByLabel(/^Installed: 6, 6 enabled/)).toBeVisible();
  await page.getByRole('row', { name: /Sonar view/ }).click();
  const detail = page.getByRole('complementary', { name: 'Plugin details' });
  await expect(detail.getByText(/Restarted 3 times/)).toBeVisible();
  await detail.getByRole('button', { name: 'Uninstall' }).click();
  await page
    .getByRole('alertdialog', { name: 'Uninstall Sonar view?' })
    .getByRole('button', { name: 'Uninstall' })
    .click();
  await expect(page.getByRole('row', { name: /Sonar view/ })).toBeHidden();
  await expect(page.getByLabel(/^Faults: 0/)).toBeVisible();
});
