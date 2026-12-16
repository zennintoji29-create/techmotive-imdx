import fs from 'fs';
import bcrypt from 'bcryptjs';
import { adminPool } from './pool';
import { config } from '../config';

interface GraphNode {
  id: string;
  name: string;
  layer: string;
  sensitivity: string;
  owner_team: [string, string];
  description: string;
  row_count_approx: number;
  last_updated: string;
}

interface GraphEdge {
  source: string;
  target: string;
}

interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export async function runSeed() {
  const raw = fs.readFileSync(config.graphJsonPath, 'utf-8');
  const graph: GraphData = JSON.parse(raw);

  const client = await adminPool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(847292)');
    await client.query('BEGIN');

    // Seed 5 fake users: 2 consumers, 2 owners (same team: alice & bob), 1 auditor
    const passwordHash = await bcrypt.hash('password123', 10);
    const seedUsers = [
      {
        username: 'consumer1',
        name: 'Maya Lin',
        role: 'consumer',
        team_member: null,
      },
      {
        username: 'consumer2',
        name: 'Liam Patel',
        role: 'consumer',
        team_member: null,
      },
      {
        username: 'alice',
        name: 'Alice Chen',
        role: 'owner',
        team_member: 'alice',
      },
      {
        username: 'bob',
        name: 'Bob Rivera',
        role: 'owner',
        team_member: 'bob',
      },
      {
        username: 'auditor',
        name: 'Elena Vance',
        role: 'auditor',
        team_member: null,
      },
    ];

    for (const u of seedUsers) {
      await client.query(
        `INSERT INTO users (username, name, password_hash, role, team_member)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (username) DO UPDATE
           SET name = EXCLUDED.name,
               password_hash = EXCLUDED.password_hash,
               role = EXCLUDED.role,
               team_member = EXCLUDED.team_member`,
        [u.username, u.name, passwordHash, u.role, u.team_member]
      );
    }

    // Upsert all 300 datasets from graph.json
    for (const n of graph.nodes) {
      await client.query(
        `INSERT INTO datasets (id, name, layer, sensitivity, owner_team, description, row_count_approx, last_updated)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE
           SET name = EXCLUDED.name,
               layer = EXCLUDED.layer,
               sensitivity = EXCLUDED.sensitivity,
               owner_team = EXCLUDED.owner_team,
               description = EXCLUDED.description,
               row_count_approx = EXCLUDED.row_count_approx,
               last_updated = EXCLUDED.last_updated`,
        [
          n.id,
          n.name,
          n.layer,
          n.sensitivity,
          n.owner_team,
          n.description,
          n.row_count_approx,
          n.last_updated,
        ]
      );
    }

    // Insert all 573 lineage edges
    for (const e of graph.edges) {
      await client.query(
        `INSERT INTO lineage_edges (source_id, target_id)
         VALUES ($1, $2)
         ON CONFLICT (source_id, target_id) DO NOTHING`,
        [e.source, e.target]
      );
    }

    // Seed realistic demo requests only when SEED_DEMO=true (never in production or clean default seed)
    const { rows: countRows } = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM access_requests'
    );
    if (
      config.nodeEnv !== 'production' &&
      process.env.SEED_DEMO === 'true' &&
      countRows[0].cnt === 0
    ) {
      const { rows: userRows } = await client.query(
        'SELECT id, username, name, role FROM users'
      );
      const userByUsername = new Map(userRows.map((r) => [r.username, r]));
      const c1 = userByUsername.get('consumer1')!;
      const c2 = userByUsername.get('consumer2')!;
      const alice = userByUsername.get('alice')!;

      // Find datasets owned by ['alice', 'bob']
      const { rows: abDatasets } = await client.query(
        `SELECT id FROM datasets WHERE owner_team @> ARRAY['alice']::text[] ORDER BY id LIMIT 6`
      );

      for (let i = 0; i < abDatasets.length; i++) {
        const dsId = abDatasets[i].id;
        const requester = i % 2 === 0 ? c1 : c2;
        const purpose = `Quarterly analytics pipeline validation and reconciliation for dataset ${dsId}`;
        const reqDays = 14 + i * 7;

        if (i < 4) {
          // Pending requests for Alice & Bob's inbox
          const { rows: reqRows } = await client.query(
            `INSERT INTO access_requests (dataset_id, requester_id, purpose, requested_days, status)
             VALUES ($1, $2, $3, $4, 'pending') RETURNING id`,
            [dsId, requester.id, purpose, reqDays]
          );
          await client.query(
            `INSERT INTO audit_events (request_id, dataset_id, actor_id, actor_name, actor_role, from_state, to_state, reason, requested_days)
             VALUES ($1, $2, $3, $4, 'consumer', NULL, 'pending', 'Initial request submitted', $5)`,
            [reqRows[0].id, dsId, requester.id, requester.name, reqDays]
          );
        } else {
          // One approved request
          const grantedDays = 7;
          const expiresAt = new Date(
            Date.now() + grantedDays * config.daySeconds * 1000
          );
          const { rows: reqRows } = await client.query(
            `INSERT INTO access_requests
               (dataset_id, requester_id, purpose, requested_days, granted_days, status, decision_reason, acted_by_id, acted_by_name, acted_at, expires_at)
             VALUES ($1, $2, $3, $4, $5, 'approved', 'Approved for Q4 reporting window', $6, $7, NOW(), $8)
             RETURNING id`,
            [
              dsId,
              requester.id,
              purpose,
              reqDays,
              grantedDays,
              alice.id,
              alice.name,
              expiresAt,
            ]
          );
          await client.query(
            `INSERT INTO audit_events (request_id, dataset_id, actor_id, actor_name, actor_role, from_state, to_state, reason, requested_days)
             VALUES ($1, $2, $3, $4, 'consumer', NULL, 'pending', 'Initial request submitted', $5)`,
            [reqRows[0].id, dsId, requester.id, requester.name, reqDays]
          );
          await client.query(
            `INSERT INTO audit_events (request_id, dataset_id, actor_id, actor_name, actor_role, from_state, to_state, reason, requested_days, granted_days)
             VALUES ($1, $2, $3, $4, 'owner', 'pending', 'approved', 'Approved for Q4 reporting window', $5, $6)`,
            [
              reqRows[0].id,
              dsId,
              alice.id,
              alice.name,
              reqDays,
              grantedDays,
            ]
          );
        }
      }
    }

    await client.query('COMMIT');
    console.log(
      `Seeded 5 users, ${graph.nodes.length} datasets, ${graph.edges.length} edges.`
    );
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.query('SELECT pg_advisory_unlock(847292)').catch(() => {});
    client.release();
  }
}

if (require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
