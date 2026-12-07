import { expect, test, type Page } from '@playwright/test';

/**
 * Configure: overview CFG-01 (105:1578 / 111:40385), calibration CFG-05
 * (105:2237 / 111:40513), safety & failsafe CFG-07 (105:3082 / 111:40733),
 * parameter editor + pending changes CFG-02/03 (54:404 / 111:41160).
 */
const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
};

for (const theme of ['light', 'dark'] as const) {
  test(`overview · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&state=preflight#/configure`);
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`cfg01-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`calibration · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&state=preflight&calibration=hold#/configure/calibration`);
    const dialog = page.getByRole('dialog', { name: 'Calibration · Compass' });
    await expect(dialog.getByText('Step 3 of 6')).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`cfg05-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`safety & failsafe · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&state=preflight#/configure/safety`);
    await expect(page.getByRole('heading', { name: 'Safety & failsafe' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`cfg07-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`parameters · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/configure/parameters`);
    await expect(page.getByRole('table', { name: 'Parameters' })).toBeVisible();
    await page.getByRole('row', { name: /BATT_FS_LOW_ACT/ }).click();
    await settle(page);
    await expect(page).toHaveScreenshot(`cfg02-${theme}.png`, {
      maxDiffPixelRatio: 0.02,
      // "Last refresh" counts up in real time.
      mask: [page.getByLabel(/^Last refresh/)],
    });
  });
}

test('safety edits queue as pending writes and are reviewed in Parameters', async ({ page }) => {
  await page.goto('/?state=preflight#/configure/safety');
  const gcs = page.getByRole('region', { name: 'GCS loss' });
  await expect(gcs.getByText('pending write')).toBeHidden();
  await gcs.getByRole('button', { name: /Action/ }).click();
  await page.getByRole('option', { name: 'Return to launch' }).click();
  await expect(gcs.getByText('pending write')).toBeVisible();
  await expect(page.getByLabel(/^GCS loss: 5\.0 s/)).toBeVisible();
  await page.getByRole('button', { name: 'Review 4 changes' }).click();
  await expect(page).toHaveURL(/#\/configure\/parameters\/modified$/);
  const pending = page.getByRole('region', { name: 'Pending changes' });
  await expect(pending.getByText('FS_GCS_ENABLE')).toBeVisible();
  await expect(pending.getByText('0 Disabled  →  1 RTL')).toBeVisible();
});

test('armed: failsafe fields are read-only and writes need hold-to-confirm', async ({ page }) => {
  await page.goto('/#/configure/safety');
  await expect(page.getByText(/Failsafe changes are blocked while armed/)).toBeVisible();
  await expect(page.getByRole('spinbutton', { name: 'Low voltage' })).toBeDisabled();

  await page.goto('/#/configure/parameters');
  const pending = page.getByRole('region', { name: 'Pending changes' });
  const hold = pending.getByRole('button', { name: 'Hold to write 3 parameters' });
  await expect(hold).toBeVisible();
  await hold.hover();
  await page.mouse.down();
  await page.waitForTimeout(1700);
  await page.mouse.up();
  // Failsafe actions are locked while armed: that one is rejected and stays pending (DLG-06).
  const failed = page.getByRole('dialog', { name: 'Parameter write failed' });
  await expect(failed.getByText(/rejected 1 of 3/)).toBeVisible();
  await failed.getByRole('button', { name: 'Retry when disarmed' }).click();
  await expect(pending.getByText('BATT_FS_CRT_ACT')).toBeVisible();
  await expect(page.getByRole('row', { name: /BATT_CAPACITY/ }).getByText('5200')).toBeVisible();
});

test('disarmed: write, revert and discard pending parameters', async ({ page }) => {
  await page.goto('/?state=preflight#/configure/parameters');
  const pending = page.getByRole('region', { name: 'Pending changes' });
  await pending.getByRole('button', { name: 'Revert BATT_CAPACITY' }).click();
  await expect(pending.getByText('BATT_CAPACITY')).toBeHidden();
  await page.getByRole('row', { name: /BATT_LOW_VOLT/ }).click();
  const value = page
    .getByRole('region', { name: 'BATT_LOW_VOLT' })
    .getByRole('spinbutton', { name: 'Value' });
  await value.fill('21.5');
  await value.press('Enter');
  await expect(pending.getByText('21.0  →  21.5 V')).toBeVisible();
  await pending.getByRole('button', { name: 'Write 3 parameters' }).click();
  await expect(pending.getByText('No pending changes')).toBeVisible();
  await expect(page.getByRole('row', { name: /BATT_LOW_VOLT/ }).getByText('21.5')).toBeVisible();
});

test('calibration runs through to reboot and clears the compass issue', async ({ page }) => {
  await page.goto('/?state=preflight#/configure');
  await page.getByRole('button', { name: 'Calibration', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Calibration · Compass' });
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('Step 3 of 6')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Next' })).toBeEnabled({ timeout: 6000 });
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Write offsets', exact: true }).click();
  await dialog.getByRole('button', { name: 'Reboot', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('calibrated just now')).toBeVisible();
  await expect(page.getByLabel(/^Sensor issues: 0/)).toBeVisible();
});

test('calibration is blocked while armed', async ({ page }) => {
  await page.goto('/#/configure/calibration');
  const dialog = page.getByRole('dialog', { name: 'Calibration · Compass' });
  await expect(dialog.getByText('Calibration is blocked while armed.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/configure$/);
});
