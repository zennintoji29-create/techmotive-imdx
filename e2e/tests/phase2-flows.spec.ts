import { test, expect } from '@playwright/test';

test('Phase 2 wiring: approvable filter, detail counts, deep links, and logout cleanup', async ({
  page,
}) => {
  // Deep link to /lineage?focus=n0011 while logged out -> redirects to /login -> returns to deep link
  await page.goto('/lineage?focus=n0011');
  await page.waitForURL('**/login');
  await page.fill('#login-username', 'consumer1');
  await page.fill('#login-password', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/lineage?focus=n0011');

  // Approvable now filter on /datasets
  await page.goto('/datasets');
  await page.getByLabel('Approvable now').check();
  await expect(page.locator('text=/of 20 datasets/')).toBeVisible({ timeout: 5000 });

  // Dataset detail shows upstream/downstream counts and Open in lineage
  await page.goto('/datasets/n0011');
  await expect(page.locator('text=/Upstream:/')).toBeVisible();
  await expect(page.locator('text=/Downstream:/')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in lineage' })).toBeVisible();

  // Logout clears token & private state; Back button redirects to /login
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/login');
  const token = await page.evaluate(() => localStorage.getItem('imdx_token'));
  expect(token).toBeNull();
  await page.goBack();
  await page.waitForURL('**/login');
});
