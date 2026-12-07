import { expect, test, type Page } from '@playwright/test';

/**
 * Plan v2 MIS-01/02/03/06/10 (Figma 78:3395 / 111:5336), mission transfer
 * MIS-04 (78:4326 / 111:5452) and the mission library MIS-08 (110:4794 / 111:5584).
 */
const settle = async (page: Page) => {
  await page.locator('.maplibregl-canvas').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
};

const openUpload = async (page: Page) => {
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Upload mission to Survey-01' });
  await dialog.getByRole('button', { name: 'Upload', exact: true }).click();
  return dialog;
};

for (const theme of ['light', 'dark'] as const) {
  test(`plan · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/plan`);
    await expect(page.getByText('Item 7 · Waypoint')).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`mis01-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`mission transfer · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&transfer=9#/plan`);
    await settle(page);
    const dialog = await openUpload(page);
    await expect(dialog.getByText('Uploading · item 9 of 14')).toBeVisible();
    await expect(page.getByText('Transfer to Survey-01')).toBeVisible();
    await expect(page).toHaveScreenshot(`mis04-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`mission library · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/plan/library`);
    await expect(page.getByRole('heading', { name: 'Mission library' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await expect(page).toHaveScreenshot(`mis08-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('editing an item marks it changed; the waypoint tool places items', async ({ page }) => {
  await page.goto('/#/plan');
  const spine = page.getByRole('list', { name: 'Mission items' });
  await expect(page.getByText('3 changes not uploaded')).toBeVisible();

  await spine.getByRole('button', { name: /^03 Waypoint/ }).click();
  await expect(page.getByText('Item 3 · Waypoint')).toBeVisible();
  const alt = page.getByRole('spinbutton', { name: 'Altitude' });
  await alt.fill('70');
  await alt.press('Enter');
  await expect(page.getByText('4 changes not uploaded')).toBeVisible();
  await expect(spine.getByText('70 m · 501 m')).toBeVisible();

  await page.getByRole('radio', { name: 'Waypoint' }).click();
  await expect(page.getByText(/Click map to append a waypoint after 3/)).toBeVisible();
  await page.mouse.click(700, 600);
  await expect(page.getByText('Item 4 · Waypoint')).toBeVisible();
  await expect(spine.getByRole('button', { name: /^15 Land/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/Click map to append/)).toBeHidden();
});

test('upload runs to completion and clears the not-uploaded state', async ({ page }) => {
  await page.goto('/#/plan');
  await settle(page);
  const dialog = await openUpload(page);
  await expect(dialog).toBeHidden({ timeout: 10_000 });
  await expect(page.getByText(/changes not uploaded/)).toBeHidden();
  await expect(page.getByText('Mission items')).toBeVisible();
});

test('cancelling an upload keeps the vehicle mission', async ({ page }) => {
  await page.goto('/?transfer=5#/plan');
  await settle(page);
  const dialog = await openUpload(page);
  await dialog.getByRole('button', { name: 'Cancel upload' }).click();
  await expect(dialog.getByText(/Upload cancelled/)).toBeVisible();
  await expect(page.getByText('3 changes not uploaded')).toBeVisible();
});

test('library filters and opens a fleet mission in Plan', async ({ page }) => {
  await page.goto('/#/plan/library');
  const table = page.getByRole('table', { name: 'Missions' });
  await page.getByRole('radio', { name: 'Templates' }).click();
  await expect(table.getByRole('row')).toHaveCount(3);
  await page.getByRole('radio', { name: 'All' }).click();
  await page.getByRole('searchbox', { name: 'Search missions' }).fill('north field');
  await expect(table.getByRole('row')).toHaveCount(2);
  await table.getByText('Survey north field').click();
  await page.getByRole('button', { name: 'Open in Plan' }).click();
  await expect(page).toHaveURL(/#\/plan$/);
  await expect(page.getByRole('heading', { name: 'Survey north field' })).toBeVisible();
});
