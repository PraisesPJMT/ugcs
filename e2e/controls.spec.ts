import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

/**
 * Window lifecycle and the "…" menus wired across screens: detached map
 * window, Operate overflow and map layers, Plan item options, the mission
 * library row menu with .waypoints export/import, link actions and camera
 * settings in the payload window.
 */

test('detached map window renders the selected vehicle', async ({ page }) => {
  await page.goto('/#/map');
  await expect(page.getByText('Map — Survey-01')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Detached map' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dock back', exact: true })).toBeVisible();
});

test('operate: More commands opens sections; Map layers hides the route', async ({ page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'More commands' }).click();
  const menu = page.getByRole('menu', { name: 'More commands for Survey-01' });
  await expect(menu.getByRole('menuitemradio', { name: /Detach map/ })).toBeVisible();
  await menu.getByRole('menuitemradio', { name: 'Configure' }).click();
  await expect(page).toHaveURL(/#\/configure/);

  await page.goto('/#/');
  await page.getByRole('button', { name: 'Map layers' }).click();
  const layers = page.getByRole('group', { name: 'Layers shown' });
  const route = layers.getByRole('checkbox', { name: 'Mission route' });
  await expect(route).toBeChecked();
  await route.uncheck({ force: true });
  await expect(route).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(layers).toBeHidden();
});

test('plan: Item options moves and inserts items', async ({ page }) => {
  await page.goto('/#/plan');
  await expect(page.getByText('Item 7 · Waypoint')).toBeVisible();
  await page.getByRole('button', { name: 'Item options' }).click();
  await page.getByRole('menuitemradio', { name: 'Move down' }).click();
  await expect(page.getByText('Item 8 · Waypoint')).toBeVisible();
  await page.getByRole('button', { name: 'Item options' }).click();
  await page.getByRole('menuitemradio', { name: 'Insert waypoint after' }).click();
  await expect(page.getByText('Item 9 · Waypoint')).toBeVisible();
});

test('library: row menu exports .waypoints; Import loads it into Plan', async ({ page }) => {
  await page.goto('/#/plan/library');
  const table = page.getByRole('table', { name: 'Missions' });
  await table.getByRole('button', { name: 'Survey north field options' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitemradio', { name: 'Export .waypoints' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Survey north field.waypoints');
  const path = await file.path();
  const text = await readFile(path, 'utf8');
  expect(text.startsWith('QGC WPL 110')).toBe(true);

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import…' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'Imported loop.waypoints',
    mimeType: 'text/plain',
    buffer: Buffer.from(text),
  });
  await expect(page).toHaveURL(/#\/plan$/);
  await expect(page.getByRole('heading', { name: 'Imported loop' })).toBeVisible();
});

test('library: a file that is not a mission is rejected in place', async ({ page }) => {
  await page.goto('/#/plan/library');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import…' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  });
  await expect(page.getByRole('alert')).toContainText('Not a .waypoints file');
});

test('links: row menu offers link actions; Delete asks first', async ({ page }) => {
  await page.goto('/#/vehicles/links');
  const row = page.getByRole('row', { name: 'Serial · SiK radio' });
  await row.getByRole('button', { name: 'Serial · SiK radio options' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Delete link…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page
    .getByRole('row', { name: 'UDP 14550' })
    .getByRole('button', { name: 'UDP 14550 options' })
    .click();
  await page.getByRole('menuitemradio', { name: 'Delete link…' }).click();
  await expect(page.getByRole('dialog', { name: /Delete UDP 14550/ })).toBeVisible();
});

test('payload: camera settings change from the Camera tab', async ({ page }) => {
  await page.goto('/#/payload');
  await page.getByRole('tab', { name: 'Camera & gimbal' }).click();
  const wb = page.getByRole('button', { name: /White balance/ });
  await wb.click();
  await page
    .getByRole('listbox', { name: 'White balance' })
    .getByRole('option', { name: 'Cloudy' })
    .click();
  await expect(wb).toContainText('Cloudy');
});
