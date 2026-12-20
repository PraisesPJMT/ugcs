import { expect, test, type Page } from '@playwright/test';

/**
 * Vehicles: fleet roster VEH-01 (104:2726 / 111:35690), links + discovery
 * VEH-02/04 (52:404 / 111:36076), device manager VEH-07 (104:4196 / 111:35900),
 * link editor VEH-03 (53:897) and identify wizard VEH-05 (53:1183).
 */
const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
};

for (const theme of ['light', 'dark'] as const) {
  test(`fleet roster · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/vehicles`);
    await expect(page.getByRole('table', { name: 'Fleet roster' })).toBeVisible();
    await page.locator('.maplibregl-canvas').first().waitFor();
    await settle(page);
    await expect(page).toHaveScreenshot(`veh01-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`links and discovery · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/vehicles/links`);
    await expect(page.getByRole('table', { name: 'Links' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`veh02-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`devices · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/vehicles/devices`);
    await expect(page.getByRole('complementary', { name: 'Device details' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`veh07-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`link editor and identify wizard · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/vehicles/links`);
    await page.getByRole('button', { name: 'New link' }).click();
    const editor = page.getByRole('dialog', { name: 'New link' });
    await editor.getByRole('button', { name: 'Test link' }).click();
    await expect(editor.getByText('Heartbeat from SYS 1 in 0.4 s')).toBeVisible();
    await settle(page);
    await expect(editor).toHaveScreenshot(`veh03-${theme}.png`, { maxDiffPixelRatio: 0.02 });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Identify vehicle…' }).click();
    const wizard = page.getByRole('dialog', { name: 'Identify new vehicle · SYS 7' });
    await expect(wizard.getByRole('radio', { name: /Wheeled UGV/ })).toBeChecked();
    await settle(page);
    await expect(wizard).toHaveScreenshot(`veh05-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('roster: Open makes the vehicle active in Operate; offline vehicles connect via Links', async ({
  page,
}) => {
  await page.goto('/#/vehicles');
  const table = page.getByRole('table', { name: 'Fleet roster' });
  await table
    .getByRole('row', { name: /Rover-03/ })
    .getByRole('button', { name: 'Open' })
    .click();
  // Survey-01 is armed: switching away asks first (DLG-07).
  await page.getByRole('button', { name: 'Switch to Rover-03' }).click();
  await expect(page).toHaveURL(/#\/operate$/);
  await expect(page.getByRole('button', { name: /Rover-03/ }).first()).toBeVisible();

  await page.goto('/#/vehicles');
  await table
    .getByRole('row', { name: /Heron-VT/ })
    .getByRole('button', { name: 'Connect' })
    .click();
  await expect(page).toHaveURL(/#\/vehicles\/links$/);
});

test('roster list view hides the fleet map', async ({ page }) => {
  await page.goto('/#/vehicles');
  await expect(page.getByRole('region', { name: 'Fleet map' })).toBeVisible();
  await page.getByRole('radio', { name: 'List' }).click();
  await expect(page.getByRole('region', { name: 'Fleet map' })).toBeHidden();
});

test('links: auto-connect toggles; a new link is saved; taken ports fail the test', async ({
  page,
}) => {
  await page.goto('/#/vehicles/links');
  const sik = page.getByRole('switch', { name: 'Auto-connect Serial · SiK radio' });
  await expect(sik).not.toBeChecked();
  await sik.check({ force: true });
  await expect(sik).toBeChecked();
  await expect(page.getByText('4 auto-connect')).toBeVisible();

  await page.getByRole('button', { name: 'New link' }).click();
  const editor = page.getByRole('dialog', { name: 'New link' });
  const port = editor.getByRole('spinbutton', { name: 'Port' });
  await port.fill('14550');
  await port.press('Enter');
  await editor.getByRole('button', { name: 'Test link' }).click();
  await expect(editor.getByText('Port 14550 is already used by UDP 14550')).toBeVisible();
  await port.fill('14552');
  await port.press('Enter');
  await editor.getByRole('button', { name: 'Save and connect' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole('row', { name: 'UDP 14552' })).toBeVisible();
});

test('discovery: Make active switches vehicle; Ignore removes the unknown system', async ({
  page,
}) => {
  await page.goto('/#/vehicles/discovery');
  const panel = page.getByRole('region', { name: 'Discovery' });
  await expect(page.getByRole('button', { name: 'Discovery', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await panel
    .getByRole('region', { name: 'Ranger-FW' })
    .getByRole('button', { name: 'Make active' })
    .click();
  await page.getByRole('button', { name: 'Switch to Ranger-FW' }).click();
  await expect(
    panel.getByRole('region', { name: 'Ranger-FW' }).getByText('Active', { exact: true }),
  ).toBeVisible();
  await panel.getByRole('button', { name: 'Ignore' }).click();
  await expect(panel.getByText('Unknown system')).toBeHidden();
  // With no unidentified system left, Add vehicle on the roster is unavailable.
  await page.getByRole('button', { name: 'Fleet roster' }).click();
  await expect(page.getByRole('button', { name: 'Add vehicle' })).toBeDisabled();
});

test('devices: selecting a row opens it in the inspector; Reconnect restores the stream', async ({
  page,
}) => {
  await page.goto('/#/vehicles/devices');
  const inspector = page.getByRole('complementary', { name: 'Device details' });
  await expect(inspector.getByRole('heading', { name: 'Thermal · FLIR Boson 640' })).toBeVisible();
  await expect(inspector.getByText(/Frame rate dropped after link change/)).toBeVisible();
  await inspector.getByRole('button', { name: 'Reconnect' }).click();
  await expect(inspector.getByText(/Frame rate dropped after link change/)).toBeHidden();
  await expect(inspector.getByRole('button', { name: 'Reconnect' })).toBeDisabled();
  await expect(page.getByRole('row', { name: /Thermal/ }).getByText('Available')).toBeVisible();

  await page.getByRole('row', { name: /Gimbal/ }).click();
  await expect(
    inspector.getByRole('heading', { name: 'Gimbal · 3-axis · Gremsy T7' }),
  ).toBeVisible();
});
