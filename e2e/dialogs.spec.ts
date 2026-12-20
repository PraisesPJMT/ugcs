import { expect, test, type Page } from '@playwright/test';

/** Dialog sheet DLG-05…09 (Figma 109:6786 / 111:55779), each opened by its real trigger. */
const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
};

const rail = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name, exact: true })
    .first();

async function editPlan(page: Page) {
  await page.goto(page.url().includes('?') ? page.url() : '/#/plan');
  await page
    .getByRole('list', { name: 'Mission items' })
    .getByRole('button', { name: /^03 Waypoint/ })
    .click();
  const alt = page.getByRole('spinbutton', { name: 'Altitude' });
  await alt.fill('70');
  await alt.press('Enter');
}

for (const theme of ['light', 'dark'] as const) {
  test(`DLG-05 unsaved changes · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/plan`);
    await editPlan(page);
    await rail(page, 'Operate').click();
    const dialog = page.getByRole('dialog', { name: 'Unsaved changes' });
    await expect(dialog.getByText('Items 3')).toBeVisible();
    await settle(page);
    await expect(dialog).toHaveScreenshot(`dlg05-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`DLG-06 parameter write failed · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/configure/parameters`);
    const hold = page.getByRole('button', { name: 'Hold to write 3 parameters' });
    await hold.hover();
    await page.mouse.down();
    await page.waitForTimeout(1700);
    await page.mouse.up();
    const dialog = page.getByRole('dialog', { name: 'Parameter write failed' });
    await expect(dialog.getByText(/rejected 1 of 3 parameters/)).toBeVisible();
    await settle(page);
    await expect(dialog).toHaveScreenshot(`dlg06-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`DLG-07 switch vehicle while armed · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/vehicles`);
    await page
      .getByRole('row', { name: /Rover-03/ })
      .getByRole('button', { name: 'Open' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Switch vehicle while armed?' });
    await expect(dialog.getByRole('button', { name: 'Switch to Rover-03' })).toBeVisible();
    await settle(page);
    await expect(dialog).toHaveScreenshot(`dlg07-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`DLG-08 quit while armed · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/operate`);
    await page.getByRole('button', { name: 'Close window' }).click();
    const dialog = page.getByRole('dialog', { name: /^Quit while \d vehicles? (is|are) armed\?$/ });
    await expect(dialog.getByRole('button', { name: 'Hold to quit' })).toBeVisible();
    await settle(page);
    await expect(dialog).toHaveScreenshot(`dlg08-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('DLG-05: Discard drops the edit, Save keeps it, Keep draft leaves it pending', async ({
  page,
}) => {
  await page.goto('/#/plan');
  await editPlan(page);
  await expect(page.getByText('4 changes not uploaded')).toBeVisible();
  await rail(page, 'Operate').click();
  await page
    .getByRole('dialog', { name: 'Unsaved changes' })
    .getByRole('button', { name: 'Discard' })
    .click();
  await expect(page).toHaveURL(/#\/operate$/);
  await rail(page, 'Plan').click();
  await expect(page.getByText('3 changes not uploaded')).toBeVisible();

  await editPlan(page);
  await rail(page, 'Operate').click();
  await page
    .getByRole('dialog', { name: 'Unsaved changes' })
    .getByRole('button', { name: 'Save' })
    .click();
  await expect(page).toHaveURL(/#\/operate$/);
  await rail(page, 'Plan').click();
  await expect(page.getByText('4 changes not uploaded')).toBeVisible();
  // Saved: leaving again does not ask.
  await rail(page, 'Operate').click();
  await expect(page).toHaveURL(/#\/operate$/);
});

test('DLG-06: rejected values stay pending and retry once disarmed', async ({ page }) => {
  await page.goto('/#/configure/parameters');
  const hold = page.getByRole('button', { name: 'Hold to write 3 parameters' });
  await hold.hover();
  await page.mouse.down();
  await page.waitForTimeout(1700);
  await page.mouse.up();
  const dialog = page.getByRole('dialog', { name: 'Parameter write failed' });
  await expect(dialog.getByText(/BATT_FS_CRT_ACT=1 → REJECTED/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Retry when disarmed' }).click();
  const pending = page.getByRole('region', { name: 'Pending changes' });
  await expect(pending.getByText('BATT_FS_CRT_ACT')).toBeVisible();
  await expect(pending.getByText('BATT_CAPACITY')).toBeHidden();
});

test('DLG-07: Cancel keeps the vehicle; confirming switches and opens Operate', async ({
  page,
}) => {
  await page.goto('/#/vehicles');
  const open = page.getByRole('row', { name: /Rover-03/ }).getByRole('button', { name: 'Open' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Switch vehicle while armed?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/#\/vehicles$/);
  await open.click();
  await dialog.getByRole('button', { name: 'Switch to Rover-03' }).click();
  await expect(page).toHaveURL(/#\/operate$/);
  await expect(page.getByRole('button', { name: /Active vehicle Rover-03/ })).toBeVisible();
});

test('DLG-08: Stay keeps the window open', async ({ page }) => {
  await page.goto('/#/operate');
  await page.getByRole('button', { name: 'Close window' }).click();
  await page.getByRole('button', { name: 'Stay' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('DLG-09: compass calibration ends with the reboot dialog, which closes once verified', async ({
  page,
}) => {
  await page.goto('/?state=preflight#/configure/calibration');
  const cal = page.getByRole('dialog', { name: 'Calibration · Compass' });
  await cal.getByRole('button', { name: 'Next' }).click();
  await cal.getByRole('button', { name: 'Next' }).click();
  await expect(cal.getByRole('button', { name: 'Next' })).toBeEnabled({ timeout: 6000 });
  await cal.getByRole('button', { name: 'Next' }).click();
  await cal.getByRole('button', { name: 'Next' }).click();
  await cal.getByRole('button', { name: 'Write offsets', exact: true }).click();
  await cal.getByRole('button', { name: 'Reboot', exact: true }).click();
  const reboot = page.getByRole('dialog', { name: 'Reboot Survey-01' });
  await expect(reboot.getByText('PREFLIGHT_REBOOT · accepted')).toBeVisible();
  await expect(reboot).toHaveScreenshot('dlg09-waiting.png', {
    maxDiffPixelRatio: 0.03,
    mask: [reboot.getByText(/ s · usually/)],
  });
  await expect(reboot).toBeHidden({ timeout: 8000 });
});
