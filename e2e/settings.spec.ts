import { expect, test, type Page } from '@playwright/test';

/** Settings SET-01…10 (55:404, 65:1416, 65:1805, 65:2290, 66:2323, 66:2754, 66:3252, 67:3271, 67:3690, 67:4036). */
const PAGES = [
  'general',
  'units',
  'alerts',
  'windows',
  'connection',
  'maps',
  'video',
  'input',
  'privacy',
  'data',
];

const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
};

for (const theme of ['light', 'dark'] as const) {
  PAGES.forEach((p, k) => {
    test(`SET-${String(k + 1).padStart(2, '0')} ${p} · ${theme}`, async ({ page }) => {
      await page.goto(`/?theme=${theme}#/settings/${p}`);
      await expect(page.getByRole('navigation', { name: 'Settings' })).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`set${String(k + 1).padStart(2, '0')}-${theme}.png`, {
        maxDiffPixelRatio: 0.02,
      });
    });
  });
}

test('theme and density apply immediately', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('radio', { name: 'Comfortable' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'comfortable');
});

test('search narrows the section list; Enter opens the first match', async ({ page }) => {
  await page.goto('/#/settings');
  const nav = page.getByRole('navigation', { name: 'Settings' });
  await nav.getByRole('searchbox', { name: 'Search settings' }).fill('codec');
  await expect(nav.getByRole('list').getByRole('button')).toHaveCount(1);
  await nav.getByRole('searchbox', { name: 'Search settings' }).press('Enter');
  await expect(page).toHaveURL(/#\/settings\/video$/);
});

test('turning off critical audio asks first and is logged', async ({ page }) => {
  await page.goto('/#/settings/alerts');
  // The switch does not flip by itself: it asks first.
  await page.getByRole('switch', { name: 'Critical sound' }).click({ force: true });
  const dialog = page.getByRole('dialog', { name: 'Turn off critical alert sound?' });
  await dialog.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('switch', { name: 'Critical sound' })).not.toBeChecked();
  await page.goto('/#/diagnostics/events');
  await expect(page.getByRole('row', { name: /Critical alert sound turned off/ })).toBeVisible();
});

test('changing a unit marks the preset Custom', async ({ page }) => {
  await page.goto('/#/settings/units');
  await page.getByRole('button', { name: /^Speed/ }).click();
  await page.getByRole('option', { name: 'Knots' }).click();
  await expect(page.getByText('Custom', { exact: true })).toBeVisible();
  await expect(page.getByText(/GS 24\.1 kn/)).toBeVisible();
});

test('delete all data is unavailable while armed and needs DELETE when disarmed', async ({
  page,
}) => {
  await page.goto('/#/settings/data');
  await expect(page.getByRole('button', { name: 'Delete all data…' })).toBeDisabled();
  await page.goto('/?state=preflight#/settings/data');
  await page.getByRole('button', { name: 'Delete all data…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete all UGCS data?' });
  await expect(dialog.getByRole('button', { name: 'Delete all data' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Type DELETE to confirm' }).fill('DELETE');
  await expect(dialog.getByRole('button', { name: 'Delete all data' })).toBeEnabled();
});

test('reset all layouts asks for confirmation', async ({ page }) => {
  await page.goto('/#/settings/windows');
  await page.getByRole('button', { name: 'Reset all layouts…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reset all layouts?' });
  await dialog.getByRole('button', { name: 'Reset layouts' }).click();
  await expect(dialog).toBeHidden();
});

const svg = (w: number, h: number) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#0a7"/></svg>`,
  );

test('replacing the logo shows it in the title bar; reset restores UG', async ({ page }) => {
  await page.goto('/#/settings');
  const pick = async (name: string, buffer: Buffer) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Replace logo…' }).click();
    const mimeType = name.endsWith('.svg') ? 'image/svg+xml' : 'text/plain';
    await (await chooser).setFiles({ name, mimeType, buffer });
  };
  await pick('notes.txt', Buffer.from('not an image'));
  await expect(page.getByRole('alert').filter({ hasText: 'Choose an SVG, PNG' })).toBeVisible();
  // Not square: still used, fitted into the slot, with a note.
  await pick('wide.svg', svg(256, 128));
  await expect(page.getByRole('note').filter({ hasText: 'not square' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Logo on dark' })).toBeVisible();
  await pick('logo.svg', svg(256, 256));
  await expect(page.getByRole('note').filter({ hasText: 'not square' })).toBeHidden();
  await expect(page.getByRole('banner').getByRole('img', { name: 'UGCS' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Logo on dark' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset to default logo' }).click();
  await expect(page.getByRole('img', { name: 'Logo on dark' })).toBeHidden();
  await expect(page.getByLabel('UGCS').getByText('UG', { exact: true })).toBeVisible();
});
