import { expect, test } from '@playwright/test';

/** Welcome / no vehicle GLB-02 (Figma 56:5297). */
for (const theme of ['light', 'dark'] as const) {
  test(`welcome · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&state=novehicle#/operate`);
    await expect(page.getByRole('heading', { name: 'No vehicle connected' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await expect(page).toHaveScreenshot(`glb02-${theme}.png`, {
      maxDiffPixelRatio: 0.02,
      // Spinners animate.
      mask: [page.getByRole('region', { name: 'Listening' }).getByRole('status')],
    });
  });
}

test('welcome actions: links, offline planning, simulator', async ({ page }) => {
  await page.goto('/?state=novehicle#/operate');
  await expect(
    page.getByText('UGCS is listening on UDP 14550, TCP 5760 and UDP 14551.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /No vehicle/ })).toBeVisible();
  await page.getByRole('button', { name: 'Plan a mission offline' }).click();
  await expect(page).toHaveURL(/#\/plan\/library$/);
  await page.goto('/?state=novehicle#/operate');
  await page.getByRole('button', { name: 'Connect a vehicle' }).click();
  await expect(page).toHaveURL(/#\/vehicles\/links$/);
  await page.goto('/?state=novehicle#/operate');
  await page.getByRole('button', { name: 'Start simulator link' }).click();
  await expect(page.getByRole('button', { name: /Active vehicle Survey-01/ })).toBeVisible();
});

test('with Welcome turned off, Operate shows instead', async ({ page }) => {
  await page.goto('/?state=novehicle#/settings');
  await page
    .getByRole('switch', { name: 'Show Welcome when no vehicle is connected' })
    .click({ force: true });
  await page
    .getByRole('navigation', { name: 'Workspaces' })
    .getByRole('button', { name: 'Operate' })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'No vehicle connected' })).toBeHidden();
});
