import { test, expect } from '@playwright/test';

const API_URL = process.env.API_URL || 'http://localhost:3001';

test('SSE 30s offline disconnect, Last-Event-ID replay & resync', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const c1Context = await browser.newContext();
  const runTag = `sse-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  try {
    // 1. Login as consumer2 in browser (distinct user from conflict.spec.ts)
    const c1Page = await c1Context.newPage();
    await c1Page.goto('/login');
    await c1Page.fill('#login-username', 'consumer2');
    await c1Page.fill('#login-password', 'password123');
    await c1Page.click('button[type="submit"]');
    await c1Page.waitForURL((url) => !url.pathname.endsWith('/login'));

    // Find a dataset owned by alice and create a pending request
    const { reqId } = await c1Page.evaluate(
      async ({ apiUrl, tag }) => {
        const token = localStorage.getItem('imdx_token');
        const dsRes = await fetch(`${apiUrl}/datasets?limit=100`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const dsData = await dsRes.json();
        const aliceDs = dsData.items.find((d: { owner_team: string[] }) =>
          d.owner_team.includes('alice')
        );

        const reqRes = await fetch(`${apiUrl}/requests`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            dataset_id: aliceDs.id,
            purpose: `SSE 30s disconnect test ${tag} verifying Last-Event-ID replay`,
            days: 10,
          }),
        });
        const reqData = await reqRes.json();
        return { reqId: reqData.request.id as number };
      },
      { apiUrl: API_URL, tag: runTag }
    );

    await c1Page.goto('/my-requests');
    const card = c1Page.locator('article', { hasText: runTag }).first();
    await expect(card.locator('.badge-pending')).toBeVisible();

    // 2. Simulate ~30s network disconnect via Playwright setOffline(true)
    await c1Context.setOffline(true);
    const banner = c1Page.locator('text=/Live updates disconnected/');
    await expect(banner).toBeVisible({ timeout: 5_000 });

    // Approve the request server-side as Alice while consumer1 is offline
    const aliceLogin = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'password123' }),
    });
    const { token: aliceToken } = (await aliceLogin.json()) as { token: string };

    const approveRes = await fetch(`${API_URL}/requests/${reqId}/transition`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aliceToken}`,
      },
      body: JSON.stringify({
        action: 'approve',
        granted_days: 7,
        reason: 'Approved while consumer offline',
      }),
    });
    expect(approveRes.status).toBe(200);

    // Hold offline for 30 seconds
    await c1Page.waitForTimeout(30_000);

    // Consumer UI still shows pending while offline
    await expect(card.locator('.badge-pending')).toBeVisible();

    // 3. Reconnect network -> SSE reconnects with Last-Event-ID & updates UI without refresh
    await c1Context.setOffline(false);
    await expect(card.locator('.badge-approved')).toBeVisible({ timeout: 10_000 });
    await expect(banner).toBeHidden({ timeout: 5_000 });

    // 4. Verify Last-Event-ID replay from /events endpoint using single-use ticket
    const c1Token = await c1Page.evaluate(() => localStorage.getItem('imdx_token'));
    const auditRes = await fetch(`${API_URL}/audit?limit=1`, {
      headers: { Authorization: `Bearer ${c1Token}` },
    });
    const latestId = Number((await auditRes.json()).items?.[0]?.id || 0);
    const replayFrom = Math.max(0, latestId - 5);

    const ticketRes = await fetch(`${API_URL}/events/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${c1Token}` },
    });
    expect(ticketRes.status).toBe(200);
    const { ticket } = (await ticketRes.json()) as { ticket: string };
    const sseController = new AbortController();
    const sseRes = await fetch(
      `${API_URL}/events?ticket=${encodeURIComponent(ticket)}&lastEventId=${replayFrom}`,
      { signal: sseController.signal }
    );
    expect(sseRes.status).toBe(200);
    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let chunkText = '';
    for (let i = 0; i < 5; i++) {
      const { value, done } = await reader.read();
      if (done) break;
      chunkText += decoder.decode(value, { stream: true });
      if (chunkText.includes(': connected') || chunkText.includes('event: resync')) {
        break;
      }
    }
    sseController.abort();
    expect(chunkText).toMatch(/event: (audit_event|resync)/);
    expect(chunkText).toContain(`"request_id":${reqId}`);

    // 5. Verify resync event triggers TanStack Query invalidation & refetch
    const resyncRefetchPromise = c1Page.waitForResponse(
      (res) => res.url().includes('/requests') && res.status() === 200
    );
    await c1Page.route('**/events*', async (route) => {
      await route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'Access-Control-Allow-Origin': '*',
        },
        body: 'event: resync\ndata: {"reason":"gap_too_large"}\n\n',
      });
    });
    // Trigger reconnect to hit the resync stream
    await c1Context.setOffline(true);
    await c1Context.setOffline(false);
    await resyncRefetchPromise;
    await c1Page.unroute('**/events*');
  } finally {
    await c1Context.close();
  }
});
