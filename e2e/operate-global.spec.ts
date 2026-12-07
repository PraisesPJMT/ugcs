import { expect, test } from '@playwright/test';

/**
 * Global Operate overlays: alert centre + vehicle switcher (GLB-06/08, Figma
 * 102:16839 / 111:25786), shortcut reference (GLB-14, 102:17849 / 111:25944),
 * pre-op checklist (OPS-14, 102:15901 / 111:25687).
 */
const settle = async (page: import('@playwright/test').Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
};

for (const theme of ['light', 'dark'] as const) {
  test(`alert centre and vehicle switcher · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/`);
    await page.getByRole('button', { name: /^Alert centre/ }).click();
    await expect(page.getByRole('complementary', { name: 'Alert centre' })).toBeVisible();
    await page.getByRole('button', { name: /^Active vehicle/ }).click();
    await expect(page.getByRole('listbox', { name: 'Vehicles' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`glb06-08-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`shortcut reference · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}#/`);
    await page.locator('.maplibregl-canvas').waitFor();
    await page.keyboard.press('Shift+Slash');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`glb14-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });

  test(`pre-op checklist · ${theme}`, async ({ page }) => {
    await page.goto(`/?theme=${theme}&state=preflight#/`);
    await expect(page.getByRole('complementary', { name: 'Pre-flight checklist' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(`ops14-${theme}.png`, { maxDiffPixelRatio: 0.02 });
  });
}

test('alert centre filters and acknowledges', async ({ page }) => {
  await page.goto('/#/');
  await page.locator('.maplibregl-canvas').waitFor();
  await page.keyboard.press('Control+Period');
  const sheet = page.getByRole('complementary', { name: 'Alert centre' });
  await expect(sheet.getByText('Wind exceeds planned limit')).toBeVisible();
  await sheet.getByRole('radio', { name: 'Acknowledged' }).click();
  await expect(sheet.getByText('No acknowledged alerts.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

test('vehicle switcher switches vehicle and asks while armed', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: /^Active vehicle/ }).click();
  await page.getByRole('option', { name: /Rover-03/ }).click();
  // Survey-01 is armed: leaving it needs a confirm (D-62).
  await page.getByRole('button', { name: 'Switch to Rover-03' }).click();
  await expect(page.getByRole('button', { name: /^Active vehicle Rover-03/ })).toBeVisible();
  await expect(page.getByRole('region', { name: /map/i }).first()).toBeVisible();
});

test('checklist gates arming until every check is cleared', async ({ page }) => {
  await page.goto('/?state=preflight#/');
  const panel = page.getByRole('complementary', { name: 'Pre-flight checklist' });
  const arm = panel.getByRole('button', { name: /Hold to arm/ });
  await expect(arm).toBeDisabled();
  // Payload check has 3 steps: step 2 → 3 → passed; then Airspace, Spotter.
  for (let i = 0; i < 4; i++) await panel.getByRole('button', { name: 'Mark done' }).click();
  // Wind fails: skip it with a reason.
  await panel.getByRole('button', { name: /Wind within limit/ }).click();
  await panel.getByRole('button', { name: 'Skip…' }).click();
  await panel.getByRole('textbox').fill('Gusts within airframe limit');
  await panel.getByRole('button', { name: 'Skip check' }).click();
  await expect(panel.getByText('skipped · Gusts within airframe limit')).toBeVisible();
  // RC link is an auto check still waiting: skip it too.
  await panel.getByRole('button', { name: /RC link & failsafe/ }).click();
  await panel.getByRole('button', { name: 'Skip…' }).click();
  await panel.getByRole('textbox').fill('Autonomous survey, no RC');
  await panel.getByRole('button', { name: 'Skip check' }).click();
  await expect(arm).toBeEnabled();
  await expect(panel.getByText('Ready')).toBeVisible();
});

test('safety shortcuts need a hold', async ({ page }) => {
  await page.goto('/#/');
  await page.locator('.maplibregl-canvas').waitFor();
  const rtl = page.getByRole('button', { name: /Hold to return/ });
  await page.keyboard.down('Control');
  await page.keyboard.down('KeyR');
  await expect(rtl).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('KeyR');
  await page.keyboard.up('Control');
  await expect(rtl).toHaveAttribute('aria-pressed', 'false');
});
