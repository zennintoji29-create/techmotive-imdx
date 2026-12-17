import { test, expect, BrowserContext } from '@playwright/test';

async function loginViaUi(context: BrowserContext, username: string) {
  const page = await context.newPage();
  await page.goto('/login');
  await page.fill('#login-username', username);
  await page.fill('#login-password', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.endsWith('/login'));
  return page;
}

test('two-owners concurrent approve conflict & live consumer SSE update', async ({
  browser,
}) => {
  const c1Context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const aliceContext = await browser.newContext();
  const bobContext = await browser.newContext();

  const runTag = `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const uniquePurpose = `E2E two-owner conflict test ${runTag}: validating quarterly revenue reconciliation`;

  try {
    // 1. Consumer1 creates a fresh request on an Alice/Bob dataset
    const c1Page = await loginViaUi(c1Context, 'consumer1');
    await c1Page.goto('/datasets');
    // Find a dataset owned by alice, bob from the API so the test is deterministic
    const aliceDatasetId = await c1Page.evaluate(async () => {
      const token = localStorage.getItem('imdx_token');
      const [dsRes, reqRes] = await Promise.all([
        fetch('http://localhost:3001/datasets?limit=100', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('http://localhost:3001/requests?status=pending', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const data = await dsRes.json();
      const reqData = await reqRes.json();
      const pendingIds = new Set(
        (reqData.items || []).map((r: { dataset_id: string }) => r.dataset_id)
      );
      const found =
        data.items.find(
          (d: { id: string; owner_team: string[] }) =>
            d.owner_team.includes('alice') && !pendingIds.has(d.id)
        ) ||
        data.items.find((d: { owner_team: string[] }) =>
          d.owner_team.includes('alice')
        );
      return found.id as string;
    });
    await c1Page.goto(`/datasets/${aliceDatasetId}`);
    const datasetName = (await c1Page.locator('h1').textContent())?.trim() || '';

    await c1Page.fill('#req-purpose', uniquePurpose);
    await c1Page.fill('#req-days', '14');
    await c1Page.click('button[type="submit"]');
    await c1Page.waitForURL('**/my-requests');

    // Verify consumer1 sees the pending request on /my-requests
    const c1Card = c1Page.locator('article', { hasText: runTag }).first();
    await expect(c1Card.locator('.badge-pending')).toBeVisible();

    // 2. Both Alice and Bob open /inbox
    const alicePage = await loginViaUi(aliceContext, 'alice');
    const bobPage = await loginViaUi(bobContext, 'bob');

    await alicePage.goto('/inbox');
    await bobPage.goto('/inbox');

    const aliceCard = alicePage.locator('article', {
      hasText: runTag,
    }).first();
    const bobCard = bobPage.locator('article', {
      hasText: runTag,
    }).first();

    await expect(aliceCard).toBeVisible();
    await expect(bobCard).toBeVisible();

    // 3. Both click Approve simultaneously (dispatchEvent avoids Playwright retrying if SSE removes the card 1ms earlier)
    await Promise.all([
      aliceCard.getByRole('button', { name: 'Approve' }).dispatchEvent('click'),
      bobCard.getByRole('button', { name: 'Approve' }).dispatchEvent('click'),
    ]);

    // 4. Exactly one sees the conflict banner naming who acted
    const aliceAlert = alicePage.getByTestId('conflict-banner');
    const bobAlert = bobPage.getByTestId('conflict-banner');

    await expect(async () => {
      const aVisible = await aliceAlert.isVisible().catch(() => false);
      const bVisible = await bobAlert.isVisible().catch(() => false);
      expect(aVisible !== bVisible).toBe(true);
    }).toPass({ timeout: 8000 });

    const conflictText = (await aliceAlert.isVisible().catch(() => false))
      ? await aliceAlert.textContent()
      : await bobAlert.textContent();

    expect(conflictText).toMatch(/(Alice Chen|Bob Rivera) already approved this/);

    // 5. Consumer1 sees status update to 'approved' via SSE WITHOUT refresh
    await expect(c1Card.locator('.badge-approved')).toBeVisible({ timeout: 8000 });
    expect(datasetName.length).toBeGreaterThan(0);
  } finally {
    await c1Context.close();
    await aliceContext.close();
    await bobContext.close();
  }
});
