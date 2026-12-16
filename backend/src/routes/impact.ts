import { FastifyInstance } from 'fastify';
import { pool } from '../db/pool';
import { AppError } from '../errors';
import { authenticate } from '../middleware/auth';

export async function impactRoutes(app: FastifyInstance) {
  // Compact graph endpoint for Cytoscape lineage visualization
  app.get(
    '/graph',
    { preHandler: [authenticate] },
    async () => {
      const [nodesRes, edgesRes] = await Promise.all([
        pool.query(
          `SELECT id, name, layer, sensitivity, owner_team, row_count_approx
           FROM datasets
           ORDER BY id ASC`
        ),
        pool.query(
          `SELECT source_id AS source, target_id AS target
           FROM lineage_edges`
        ),
      ]);

      return {
        nodes: nodesRes.rows,
        edges: edgesRes.rows,
      };
    }
  );

  /**
   * GET /datasets/:id/impact
   * Returns all transitive downstream datasets + all ACTIVE approved requests
   * on those datasets and on the dataset itself.
   * Uses at most 3 queries total (no N+1).
   */
  app.get(
    '/datasets/:id/impact',
    { preHandler: [authenticate] },
    async (request) => {
      const { id } = request.params as { id: string };

      // Query 1: Verify target dataset exists
      const { rows: rootRows } = await pool.query(
        `SELECT id, name, layer, sensitivity, owner_team
         FROM datasets WHERE id = $1`,
        [id]
      );
      if (rootRows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Dataset not found.');
      }

      // Query 2: Single recursive CTE for transitive downstream datasets.
      // UNION (not UNION ALL) deduplicates visited nodes and prevents infinite cycles,
      // paired with an explicit depth < 20 guard.
      const { rows: downstreamRows } = await pool.query(
        `WITH RECURSIVE downstream AS (
           SELECT le.target_id AS id, 1 AS depth
           FROM lineage_edges le
           WHERE le.source_id = $1
           UNION
           SELECT le.target_id AS id, d.depth + 1 AS depth
           FROM lineage_edges le
           INNER JOIN downstream d ON le.source_id = d.id
           WHERE d.depth < 20 AND le.target_id <> $1
         )
         SELECT ds.id, ds.name, ds.layer, ds.sensitivity, ds.owner_team,
                MIN(d.depth) AS min_depth
         FROM downstream d
         JOIN datasets ds ON ds.id = d.id
         GROUP BY ds.id, ds.name, ds.layer, ds.sensitivity, ds.owner_team
         ORDER BY min_depth ASC, ds.id ASC`,
        [id]
      );

      const impactedIds = [id, ...downstreamRows.map((r) => r.id)];

      // Query 3: Single join for all active approved requests on root + downstream datasets
      const { rows: activeRequests } = await pool.query(
        `SELECT ar.id, ar.dataset_id, d.name AS dataset_name, d.sensitivity AS dataset_sensitivity,
                ar.requester_id, u.name AS requester_name,
                ar.granted_days, ar.expires_at, ar.acted_by_name, ar.acted_at
         FROM access_requests ar
         JOIN datasets d ON d.id = ar.dataset_id
         JOIN users u ON u.id = ar.requester_id
         WHERE ar.dataset_id = ANY($1::text[])
           AND ar.status = 'approved'
           AND ar.expires_at > NOW()
         ORDER BY ar.expires_at ASC`,
        [impactedIds]
      );

      return {
        dataset: rootRows[0],
        downstream: downstreamRows,
        active_requests: activeRequests,
      };
    }
  );
}
