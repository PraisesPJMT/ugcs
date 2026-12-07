import { test, expect } from '@playwright/test';

test('main window renders', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /UGCS/ })).toBeVisible();
});
