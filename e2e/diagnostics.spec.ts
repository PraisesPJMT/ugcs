import { expect, test, type Page } from '@playwright/test';

/** Diagnostics: overview DIA-01 (107:2949 / 111:40818), event log DIA-06 (107:3501 / 111:40987). */
const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
};

for (const theme of ['light', 'dark'] as const) {
  test(`diagnostics overview · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/diagnostics`);
    await expect(page.getByRole('table', { name: 'Subsystems' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`dia01-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`event log · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/diagnostics/events`);
    await expect(page.getByRole('heading', { name: 'Guided go-to sent' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`dia06-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('event log filters and shows the selected event', async ({ page }) => {
  await page.goto('/#/diagnostics/events');
  const table = page.getByRole('table', { name: 'Events' });
  await page.getByRole('radio', { name: 'Alerts' }).click();
  await expect(table.getByRole('row')).toHaveCount(4);
  await page.getByRole('radio', { name: 'All' }).click();
  await page.getByRole('searchbox', { name: 'Search events' }).fill('gas');
  await table.getByRole('row', { name: /Gas sensor/ }).click();
  const detail = page.getByRole('complementary', { name: 'Event details' });
  await expect(detail.getByRole('heading', { name: 'No data for 30 s' })).toBeVisible();
  await expect(detail.getByText('Command trail')).toBeHidden();
});

test('a command sent in Operate appears in the event log', async ({ page }) => {
  await page.goto('/#/operate');
  await page.getByRole('button', { name: 'Hold position' }).click();
  await expect(page.getByText('Holding position').first()).toBeVisible();
  await page.goto('/#/diagnostics/events');
  // Same page session: hash navigation keeps the recorded command.
  await expect(page.getByRole('row', { name: /Holding position/ })).toBeVisible();
});

test('pause stops updates and export downloads the CSV', async ({ page }) => {
  await page.goto('/#/diagnostics');
  await page.getByRole('button', { name: 'Pause updates' }).click();
  await expect(page.getByRole('button', { name: 'Resume updates' })).toBeVisible();
  await page.getByRole('button', { name: 'Event log' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^ugcs-events-.*\.csv$/);
});
