import { test, expect } from '@playwright/test';

test('main window renders the shell', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Workspaces' })).toBeVisible();
});
