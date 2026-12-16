import { FastifyInstance } from 'fastify';
import { z } from 'zod';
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
      const { id } = z
        .object({
          id: z
            .string()
            .min(1)
            .max(64)
            .regex(/^[a-zA-Z0-9_-]+$/),
        })
        .parse(request.params);

      // Query 1: Combined root lookup + single recursive CTE for transitive downstream datasets.
      // min_depth = 0 is the target dataset itself (empty result => 404).
      // UNION deduplicates visited nodes and prevents infinite cycles, paired with depth < 20 guard.
      const { rows: allNodes } = await pool.query(
        `WITH RECURSIVE downstream AS (
           SELECT id, name, layer, sensitivity, owner_team, 0 AS depth
           FROM datasets WHERE id = $1
           UNION
           SELECT ds.id, ds.name, ds.layer, ds.sensitivity, ds.owner_team, d.depth + 1 AS depth
           FROM lineage_edges le
           INNER JOIN downstream d ON le.source_id = d.id
           INNER JOIN datasets ds ON ds.id = le.target_id
           WHERE d.depth < 20 AND ds.id <> $1
         )
         SELECT id, name, layer, sensitivity, owner_team, MIN(depth) AS min_depth
         FROM downstream
         GROUP BY id, name, layer, sensitivity, owner_team
         ORDER BY min_depth ASC, id ASC`,
        [id]
      );

      if (allNodes.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Dataset not found.');
      }

      const rootDataset = allNodes.find((r) => Number(r.min_depth) === 0)!;
      const downstreamRows = allNodes.filter((r) => Number(r.min_depth) > 0);
      const impactedIds = allNodes.map((r) => r.id);

      // Query 2: Single join for all active approved requests on root + downstream datasets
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
        dataset: {
          id: rootDataset.id,
          name: rootDataset.name,
          layer: rootDataset.layer,
          sensitivity: rootDataset.sensitivity,
          owner_team: rootDataset.owner_team,
        },
        downstream: downstreamRows,
        active_requests: activeRequests,
      };
    }
  );
}
