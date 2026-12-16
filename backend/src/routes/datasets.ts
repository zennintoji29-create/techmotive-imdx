import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../db/pool';
import { AppError } from '../errors';
import { authenticate } from '../middleware/auth';

const listDatasetsQuerySchema = z.object({
  q: z.string().optional(),
  sensitivity: z
    .enum(['public', 'internal', 'personal', 'restricted', ''])
    .optional(),
  layer: z
    .enum(['source', 'raw', 'clean', 'joined', 'mart', 'export', ''])
    .optional(),
  approvable: z.enum(['true', 'false', '']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export async function datasetRoutes(app: FastifyInstance) {
  app.get(
    '/datasets',
    { preHandler: [authenticate] },
    async (request) => {
      const { q, sensitivity, layer, approvable, limit, offset } =
        listDatasetsQuerySchema.parse(request.query);

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (q && q.trim().length > 0) {
        params.push(`%${q.trim()}%`);
        const idx = params.length;
        conditions.push(`(name ILIKE $${idx} OR description ILIKE $${idx})`);
      }

      if (sensitivity && sensitivity.length > 0) {
        params.push(sensitivity);
        conditions.push(`sensitivity = $${params.length}`);
      }

      if (layer && layer.length > 0) {
        params.push(layer);
        conditions.push(`layer = $${params.length}`);
      }

      if (approvable === 'true') {
        conditions.push(`owner_team && ARRAY['alice', 'bob']::text[]`);
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countResult = await pool.query(
        `SELECT COUNT(*)::int AS total FROM datasets ${whereClause}`,
        params
      );

      params.push(limit, offset);
      const limitIdx = params.length - 1;
      const offsetIdx = params.length;

      const { rows } = await pool.query(
        `SELECT id, name, layer, sensitivity, owner_team, description, row_count_approx, last_updated
         FROM datasets
         ${whereClause}
         ORDER BY id ASC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        params
      );

      return {
        items: rows,
        total: countResult.rows[0].total,
        limit,
        offset,
      };
    }
  );

  app.get(
    '/datasets/:id',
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
      const { rows } = await pool.query(
        `SELECT d.id, d.name, d.layer, d.sensitivity, d.owner_team, d.description, d.row_count_approx, d.last_updated,
                (SELECT COUNT(*)::int FROM lineage_edges WHERE target_id = d.id) AS upstream_count,
                (SELECT COUNT(*)::int FROM lineage_edges WHERE source_id = d.id) AS downstream_count
         FROM datasets d WHERE d.id = $1`,
        [id]
      );
      if (rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Dataset not found.');
      }
      return { dataset: rows[0] };
    }
  );
}
