import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { buildApp } from '../src/app';
import { pool, adminPool } from '../src/db/pool';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';
import { config } from '../src/config';
import { expireOverdueRequests } from '../src/services/expiry';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance;
let consumer1Token = '';
let consumer2Token = '';
let aliceToken = '';
let bobToken = '';
let auditorToken = '';
let aliceDatasetId = '';
let aliceDatasetId2 = '';
let nonAliceDatasetId = '';

async function loginAs(username: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { username, password: 'password123' },
  });
  assert.equal(res.statusCode, 200, `Login failed for ${username}: ${res.body}`);
  return res.json().token;
}

describe('IMDX Backend API', () => {
  before(async () => {
    await runMigrations();
    await runSeed();
    app = await buildApp();
    await app.ready();

    consumer1Token = await loginAs('consumer1');
    consumer2Token = await loginAs('consumer2');
    aliceToken = await loginAs('alice');
    bobToken = await loginAs('bob');
    auditorToken = await loginAs('auditor');

    const { rows: aliceDs } = await pool.query(
      `SELECT id FROM datasets WHERE owner_team @> ARRAY['alice']::text[] ORDER BY id LIMIT 2`
    );
    aliceDatasetId = aliceDs[0].id;
    aliceDatasetId2 = aliceDs[1].id;

    const { rows: otherDs } = await pool.query(
      `SELECT d.id FROM datasets d
       WHERE NOT (d.owner_team @> ARRAY['alice']::text[])
         AND NOT EXISTS (
           SELECT 1 FROM access_requests ar
           WHERE ar.dataset_id = d.id AND ar.status = 'pending'
         )
       ORDER BY d.id LIMIT 1`
    );
    nonAliceDatasetId = otherDs[0].id;
  });

  after(async () => {
    await app.close();
    await pool.end();
    await adminPool.end();
  });

  it('returns 401 SESSION_EXPIRED on expired JWT', async () => {
    const expiredToken = jwt.sign(
      { id: 1 },
      config.jwtSecret,
      { algorithm: 'HS256', issuer: 'imdx-console', audience: 'imdx-api', expiresIn: -10 }
    );
    const res = await app.inject({
      method: 'GET',
      url: '/datasets',
      headers: { authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().code, 'SESSION_EXPIRED');
  });

  it('enforces IDOR protection: consumer2 gets 404 on consumer1 request', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${consumer1Token}` },
      payload: {
        dataset_id: aliceDatasetId,
        purpose: 'Testing IDOR boundary protection with >=20 chars purpose',
        days: 10,
      },
    });
    assert.equal(createRes.statusCode, 201);
    const reqId = createRes.json().request.id;

    const c2Res = await app.inject({
      method: 'GET',
      url: `/requests/${reqId}`,
      headers: { authorization: `Bearer ${consumer2Token}` },
    });
    assert.equal(c2Res.statusCode, 404);

    const audRes = await app.inject({
      method: 'GET',
      url: `/requests/${reqId}`,
      headers: { authorization: `Bearer ${auditorToken}` },
    });
    assert.equal(audRes.statusCode, 200);

    // Clean up pending request so subsequent tests on aliceDatasetId are not blocked by DUPLICATE_PENDING
    await app.inject({
      method: 'POST',
      url: `/requests/${reqId}/transition`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { action: 'deny', reason: 'IDOR test cleanup' },
    });
  });

  it('rejects illegal state machine transitions', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${consumer1Token}` },
      payload: {
        dataset_id: aliceDatasetId,
        purpose: 'Testing state machine illegal transitions properly',
        days: 15,
      },
    });
    const reqId = createRes.json().request.id;

    // Cannot revoke a pending request
    const revokePending = await app.inject({
      method: 'POST',
      url: `/requests/${reqId}/transition`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { action: 'revoke', reason: 'Trying to revoke pending' },
    });
    assert.equal(revokePending.statusCode, 409);

    // Deny it
    const denyRes = await app.inject({
      method: 'POST',
      url: `/requests/${reqId}/transition`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { action: 'deny', reason: 'Denied for state machine test' },
    });
    assert.equal(denyRes.statusCode, 200);

    // Cannot approve a denied request
    const approveDenied = await app.inject({
      method: 'POST',
      url: `/requests/${reqId}/transition`,
      headers: { authorization: `Bearer ${bobToken}` },
      payload: { action: 'approve', reason: 'Trying to approve denied' },
    });
    assert.equal(approveDenied.statusCode, 409);
    assert.equal(approveDenied.json().code, 'CONFLICT');
    assert.equal(approveDenied.json().current_status, 'denied');
  });

  it('handles concurrent two-owner race atomically (1 success, 1 409 CONFLICT)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${consumer1Token}` },
      payload: {
        dataset_id: aliceDatasetId,
        purpose: 'Concurrent race condition test between Alice and Bob',
        days: 14,
      },
    });
    const reqId = createRes.json().request.id;

    const [resA, resB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/requests/${reqId}/transition`,
        headers: { authorization: `Bearer ${aliceToken}` },
        payload: { action: 'approve', granted_days: 7, reason: 'Alice approves' },
      }),
      app.inject({
        method: 'POST',
        url: `/requests/${reqId}/transition`,
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { action: 'approve', granted_days: 7, reason: 'Bob approves' },
      }),
    ]);

    const statuses = [resA.statusCode, resB.statusCode].sort();
    assert.deepEqual(statuses, [200, 409]);

    const conflictRes = resA.statusCode === 409 ? resA : resB;
    const body = conflictRes.json();
    assert.equal(body.code, 'CONFLICT');
    assert.equal(body.current_status, 'approved');
    assert.ok(body.acted_by === 'Alice Chen' || body.acted_by === 'Bob Rivera');
  });

  it('handles bulk partial failure and per-item granted_days clamping', async () => {
    // 1. Valid pending owned by Alice/Bob with 5 requested days
    const r1 = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${consumer1Token}` },
      payload: {
        dataset_id: aliceDatasetId,
        purpose: 'Bulk test item 1 that should be clamped to 5 days',
        days: 5,
      },
    });
    const id1 = r1.json().request.id;

    // 2. Already denied request (will conflict, on distinct alice dataset)
    const r2 = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${consumer1Token}` },
      payload: {
        dataset_id: aliceDatasetId2,
        purpose: 'Bulk test item 2 that will be pre-denied for conflict',
        days: 10,
      },
    });
    const id2 = r2.json().request.id;
    await app.inject({
      method: 'POST',
      url: `/requests/${id2}/transition`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { action: 'deny', reason: 'Pre-denied' },
    });

    // 3. Owned by another team (will be forbidden)
    const r3 = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${consumer1Token}` },
      payload: {
        dataset_id: nonAliceDatasetId,
        purpose: 'Bulk test item 3 owned by a different team for forbidden',
        days: 10,
      },
    });
    const id3 = r3.json().request.id;

    const bulkRes = await app.inject({
      method: 'POST',
      url: '/requests/bulk',
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: {
        ids: [id1, id2, id3],
        action: 'approve',
        reason: 'Bulk approval test',
        granted_days: 30,
      },
    });
    assert.equal(bulkRes.statusCode, 200);
    const { results } = bulkRes.json();
    assert.equal(results.length, 3);

    assert.equal(results[0].status, 'ok');
    assert.equal(results[0].granted_days, 5);
    assert.equal(results[0].clamped, true);

    assert.equal(results[1].status, 'conflict');
    assert.equal(results[2].status, 'forbidden');
  });

  it('connects as non-superuser imdx_app and enforces append-only audit_events via role and triggers', async () => {
    const { rows: roleRows } = await pool.query(
      `SELECT current_user AS usr, usesuper FROM pg_user WHERE usename = current_user`
    );
    assert.equal(roleRows[0].usr, 'imdx_app');
    assert.equal(roleRows[0].usesuper, false);

    // App role lacks UPDATE/DELETE/TRUNCATE grants
    await assert.rejects(
      () => pool.query(`UPDATE audit_events SET reason = 'tampered' WHERE id = 1`),
      /permission denied|append-only/i
    );
    await assert.rejects(
      () => pool.query(`DELETE FROM audit_events WHERE id = 1`),
      /permission denied|append-only/i
    );
    await assert.rejects(
      () => pool.query(`TRUNCATE TABLE audit_events`),
      /permission denied|append-only/i
    );

    // Even admin role is blocked by BEFORE UPDATE/DELETE/TRUNCATE triggers
    await assert.rejects(
      () => adminPool.query(`UPDATE audit_events SET reason = 'tampered' WHERE id = 1`),
      /append-only/i
    );
    await assert.rejects(
      () => adminPool.query(`DELETE FROM audit_events WHERE id = 1`),
      /append-only/i
    );
    await assert.rejects(
      () => adminPool.query(`TRUNCATE TABLE audit_events`),
      /append-only/i
    );
  });

  it('executes GET /datasets/:id/impact in <= 3 SQL queries (no N+1)', async () => {
    const origQuery = pool.query.bind(pool);
    let queryCount = 0;
    (pool as unknown as { query: typeof pool.query }).query = ((
      ...args: Parameters<typeof pool.query>
    ) => {
      queryCount++;
      return origQuery(...args);
    }) as typeof pool.query;

    try {
      const res = await app.inject({
        method: 'GET',
        url: `/datasets/${aliceDatasetId}/impact`,
        headers: { authorization: `Bearer ${auditorToken}` },
      });
      assert.equal(res.statusCode, 200);
      assert.ok(queryCount <= 3, `Expected <= 3 queries, got ${queryCount}`);
    } finally {
      (pool as unknown as { query: typeof pool.query }).query = origQuery;
    }
  });

  it('expires approved requests using DAY_SECONDS=1 and writes system audit row', async () => {
    const prevDaySeconds = config.daySeconds;
    config.daySeconds = 1;
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/requests',
        headers: { authorization: `Bearer ${consumer2Token}` },
        payload: {
          dataset_id: aliceDatasetId,
          purpose: 'Testing automatic expiry with DAY_SECONDS=1 setting',
          days: 1,
        },
      });
      const reqId = createRes.json().request.id;

      const approveRes = await app.inject({
        method: 'POST',
        url: `/requests/${reqId}/transition`,
        headers: { authorization: `Bearer ${aliceToken}` },
        payload: { action: 'approve', granted_days: 1, reason: 'Short grant' },
      });
      assert.equal(approveRes.statusCode, 200);

      // Wait 1.4s for 1 day (1s) to pass, then run expiry check (may also be expired by background worker)
      await new Promise((r) => setTimeout(r, 1400));
      await expireOverdueRequests();

      const getRes = await app.inject({
        method: 'GET',
        url: `/requests/${reqId}`,
        headers: { authorization: `Bearer ${consumer2Token}` },
      });
      assert.equal(getRes.statusCode, 200);
      assert.equal(getRes.json().request.status, 'expired');

      const auditRes = await app.inject({
        method: 'GET',
        url: `/audit?request_id=${reqId}`,
        headers: { authorization: `Bearer ${auditorToken}` },
      });
      assert.equal(auditRes.statusCode, 200);
      const events = auditRes.json().items;
      assert.ok(
        events.some(
          (e: { to_state: string; actor_name: string }) =>
            e.to_state === 'expired' && e.actor_name === 'system'
        )
      );
    } finally {
      config.daySeconds = prevDaySeconds;
    }
  });
});
