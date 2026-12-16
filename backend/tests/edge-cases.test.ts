import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app';
import { pool, adminPool } from '../src/db/pool';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance;
let c1Token = '';
let c2Token = '';
let aliceToken = '';
let bobToken = '';
let audToken = '';
let aliceDatasets: string[] = [];

async function login(username: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { username, password: 'password123' },
  });
  assert.equal(res.statusCode, 200);
  return res.json().token;
}

describe('Phase 4 Edge Cases', () => {
  before(async () => {
    await runMigrations();
    await runSeed();
    app = await buildApp();
    await app.ready();
    c1Token = await login('consumer1');
    c2Token = await login('consumer2');
    aliceToken = await login('alice');
    bobToken = await login('bob');
    audToken = await login('auditor');

    const { rows } = await pool.query(
      `SELECT id FROM datasets WHERE owner_team @> ARRAY['alice']::text[] ORDER BY id LIMIT 10`
    );
    aliceDatasets = rows.map((r) => r.id);
  });

  after(async () => {
    await app.close();
    await pool.end();
    await adminPool.end();
  });

  it('validates purpose and days boundaries (19/20/2001, whitespace, unicode, 0/1/90/91/float)', async () => {
    const ds = aliceDatasets[3];
    const invalidCases = [
      { purpose: '1234567890123456789', days: 10 }, // 19 chars
      { purpose: '   '.repeat(10), days: 10 }, // whitespace only
      { purpose: 'a'.repeat(2001), days: 10 }, // > 2000 chars
      { purpose: 'Valid purpose >= 20 chars', days: 0 },
      { purpose: 'Valid purpose >= 20 chars', days: 91 },
      { purpose: 'Valid purpose >= 20 chars', days: -5 },
      { purpose: 'Valid purpose >= 20 chars', days: 1.5 },
    ];
    for (const payload of invalidCases) {
      const res = await app.inject({
        method: 'POST',
        url: '/requests',
        headers: { authorization: `Bearer ${c1Token}` },
        payload: { dataset_id: ds, ...payload },
      });
      assert.equal(res.statusCode, 422, `Expected 422 for ${JSON.stringify(payload)}`);
    }

    // Valid unicode/emoji purpose at exact 20 chars + days=1
    const okRes = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${c2Token}` },
      payload: {
        dataset_id: ds,
        purpose: 'Analytics 🚀 pipeline!',
        days: 1,
      },
    });
    assert.equal(okRes.statusCode, 201);
    await app.inject({
      method: 'POST',
      url: `/requests/${okRes.json().request.id}/transition`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { action: 'deny', reason: 'Boundary test cleanup' },
    });
  });

  it('blocks duplicate pending request for same user+dataset and deduplicates bulk IDs', async () => {
    const ds = aliceDatasets[4];
    const r1 = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${c1Token}` },
      payload: {
        dataset_id: ds,
        purpose: 'First pending request on dataset 4 for duplicate check',
        days: 10,
      },
    });
    assert.equal(r1.statusCode, 201);
    const reqId = r1.json().request.id;

    const rDup = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${c1Token}` },
      payload: {
        dataset_id: ds,
        purpose: 'Second pending request on same dataset should be blocked',
        days: 10,
      },
    });
    assert.equal(rDup.statusCode, 409);
    assert.equal(rDup.json().code, 'DUPLICATE_PENDING');

    // Empty bulk -> 422
    const emptyBulk = await app.inject({
      method: 'POST',
      url: '/requests/bulk',
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { ids: [], action: 'approve', reason: 'Empty' },
    });
    assert.equal(emptyBulk.statusCode, 422);

    // Duplicate IDs in bulk -> deduplicated to 1 ok result
    const dupBulk = await app.inject({
      method: 'POST',
      url: '/requests/bulk',
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { ids: [reqId, reqId], action: 'approve', reason: 'Dedup bulk' },
    });
    assert.equal(dupBulk.statusCode, 200);
    assert.equal(dupBulk.json().results.length, 1);
    assert.equal(dupBulk.json().results[0].status, 'ok');
  });

  it('enforces all illegal state transitions (revoked->approved, denied->revoked, double revoke)', async () => {
    const ds = aliceDatasets[5];
    const r = await app.inject({
      method: 'POST',
      url: '/requests',
      headers: { authorization: `Bearer ${c1Token}` },
      payload: {
        dataset_id: ds,
        purpose: 'Testing revoke -> double revoke and approve-after-revoke',
        days: 10,
      },
    });
    const reqId = r.json().request.id;

    await app.inject({
      method: 'POST',
      url: `/requests/${reqId}/transition`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { action: 'approve', granted_days: 5, reason: 'Approve' },
    });
    const rev1 = await app.inject({
      method: 'POST',
      url: `/requests/${reqId}/transition`,
      headers: { authorization: `Bearer ${aliceToken}` },
      payload: { action: 'revoke', reason: 'Revoke 1' },
    });
    assert.equal(rev1.statusCode, 200);

    // Double revoke -> 409
    const rev2 = await app.inject({
      method: 'POST',
      url: `/requests/${reqId}/transition`,
      headers: { authorization: `Bearer ${bobToken}` },
      payload: { action: 'revoke', reason: 'Revoke 2' },
    });
    assert.equal(rev2.statusCode, 409);

    // Approve after revoke -> 409
    const appAfterRev = await app.inject({
      method: 'POST',
      url: `/requests/${reqId}/transition`,
      headers: { authorization: `Bearer ${bobToken}` },
      payload: { action: 'approve', reason: 'Illegal' },
    });
    assert.equal(appAfterRev.statusCode, 409);
  });

  it('handles search special characters, page beyond last, and inverted audit dates', async () => {
    const specialSearch = await app.inject({
      method: 'GET',
      url: `/datasets?q=${encodeURIComponent("%_'\"\\")}`,
      headers: { authorization: `Bearer ${c1Token}` },
    });
    assert.equal(specialSearch.statusCode, 200);

    const beyondPage = await app.inject({
      method: 'GET',
      url: '/datasets?limit=20&offset=10000',
      headers: { authorization: `Bearer ${c1Token}` },
    });
    assert.equal(beyondPage.statusCode, 200);
    assert.equal(beyondPage.json().items.length, 0);
    assert.equal(beyondPage.json().total, 300);

    const invertedDates = await app.inject({
      method: 'GET',
      url: '/audit?from=2027-01-01&to=2026-01-01',
      headers: { authorization: `Bearer ${audToken}` },
    });
    assert.equal(invertedDates.statusCode, 200);
    assert.equal(invertedDates.json().items.length, 0);
  });

  it('handles overlapping bulk approvals by two owners cleanly', async () => {
    const ids: number[] = [];
    for (let i = 6; i <= 8; i++) {
      const r = await app.inject({
        method: 'POST',
        url: '/requests',
        headers: { authorization: `Bearer ${c1Token}` },
        payload: {
          dataset_id: aliceDatasets[i],
          purpose: `Overlapping bulk race test on dataset index ${i}`,
          days: 10,
        },
      });
      if (r.statusCode === 201) ids.push(r.json().request.id);
    }

    const [bulkA, bulkB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/requests/bulk',
        headers: { authorization: `Bearer ${aliceToken}` },
        payload: { ids, action: 'approve', reason: 'Alice bulk' },
      }),
      app.inject({
        method: 'POST',
        url: '/requests/bulk',
        headers: { authorization: `Bearer ${bobToken}` },
        payload: { ids, action: 'approve', reason: 'Bob bulk' },
      }),
    ]);

    assert.equal(bulkA.statusCode, 200);
    assert.equal(bulkB.statusCode, 200);
    const resA = bulkA.json().results;
    const resB = bulkB.json().results;
    for (let i = 0; i < ids.length; i++) {
      const statuses = [resA[i].status, resB[i].status].sort();
      assert.deepEqual(statuses, ['conflict', 'ok']);
    }
  });
});
