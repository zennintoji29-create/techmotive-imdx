import { FastifyInstance } from 'fastify';
import { Readable } from 'stream';
import { z } from 'zod';
import { pool } from '../db/pool';
import { authenticate, AuthUser, requireRole } from '../middleware/auth';
import { expireOverdueRequests } from '../services/expiry';

const auditQuerySchema = z.object({
  actor: z.string().optional(),
  state: z
    .enum(['pending', 'approved', 'denied', 'revoked', 'expired', ''])
    .optional(),
  dataset_id: z.string().optional(),
  request_id: z.coerce.number().int().positive().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

function buildAuditFilters(
  query: z.infer<typeof auditQuerySchema>,
  user: AuthUser
) {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (user.role === 'consumer') {
    params.push(user.id);
    conditions.push(`ar.requester_id = $${params.length}`);
  } else if (user.role === 'owner') {
    params.push(user.team_member || '');
    conditions.push(`d.owner_team @> ARRAY[$${params.length}]::text[]`);
  }

  if (query.actor && query.actor.trim()) {
    params.push(`%${query.actor.trim()}%`);
    conditions.push(`ae.actor_name ILIKE $${params.length}`);
  }

  if (query.state && query.state.length > 0) {
    params.push(query.state);
    conditions.push(`ae.to_state = $${params.length}`);
  }

  if (query.dataset_id && query.dataset_id.trim()) {
    params.push(query.dataset_id.trim());
    conditions.push(`ae.dataset_id = $${params.length}`);
  }

  if (query.request_id) {
    params.push(query.request_id);
    conditions.push(`ae.request_id = $${params.length}`);
  }

  if (query.from && query.from.trim()) {
    params.push(query.from.trim());
    conditions.push(`ae.at >= $${params.length}::timestamptz`);
  }

  if (query.to && query.to.trim()) {
    params.push(query.to.trim());
    conditions.push(`ae.at <= $${params.length}::timestamptz`);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return { whereClause, params };
}

/**
 * Escapes a CSV cell and neutralizes formula injection (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function auditRoutes(app: FastifyInstance) {
  app.get(
    '/audit',
    { preHandler: [authenticate] },
    async (request) => {
      await expireOverdueRequests();
      const query = auditQuerySchema.parse(request.query);
      const { whereClause, params } = buildAuditFilters(query, request.user!);

      const countResult = await pool.query(
        `SELECT COUNT(*)::int AS total
         FROM audit_events ae
         JOIN access_requests ar ON ar.id = ae.request_id
         JOIN datasets d ON d.id = ae.dataset_id
         ${whereClause}`,
        params
      );

      params.push(query.limit, query.offset);
      const limitIdx = params.length - 1;
      const offsetIdx = params.length;

      const { rows } = await pool.query(
        `SELECT ae.*, d.name AS dataset_name, d.sensitivity AS dataset_sensitivity
         FROM audit_events ae
         JOIN access_requests ar ON ar.id = ae.request_id
         JOIN datasets d ON d.id = ae.dataset_id
         ${whereClause}
         ORDER BY ae.id DESC
         LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        params
      );

      return {
        items: rows,
        total: countResult.rows[0].total,
        limit: query.limit,
        offset: query.offset,
      };
    }
  );

  // Streamed CSV export for auditor
  app.get(
    '/audit/export',
    { preHandler: [authenticate, requireRole('auditor')] },
    async (request, reply) => {
      await expireOverdueRequests();
      const query = auditQuerySchema.parse(request.query);
      const { whereClause, params } = buildAuditFilters(query, request.user!);

      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header(
        'Content-Disposition',
        'attachment; filename="imdx-audit-log.csv"'
      );

      async function* generateCsv() {
        yield 'id,request_id,dataset_id,dataset_name,actor_name,actor_role,at,from_state,to_state,reason,requested_days,granted_days\n';
        const batchSize = 500;
        let offset = 0;

        while (true) {
          const batchParams = [...params, batchSize, offset];
          const { rows } = await pool.query(
            `SELECT ae.id, ae.request_id, ae.dataset_id, d.name AS dataset_name,
                    ae.actor_name, ae.actor_role, ae.at, ae.from_state, ae.to_state,
                    ae.reason, ae.requested_days, ae.granted_days
             FROM audit_events ae
             JOIN access_requests ar ON ar.id = ae.request_id
             JOIN datasets d ON d.id = ae.dataset_id
             ${whereClause}
             ORDER BY ae.id DESC
             LIMIT $${batchParams.length - 1} OFFSET $${batchParams.length}`,
            batchParams
          );

          if (rows.length === 0) break;

          for (const r of rows) {
            const line = [
              r.id,
              r.request_id,
              r.dataset_id,
              r.dataset_name,
              r.actor_name,
              r.actor_role,
              new Date(r.at).toISOString(),
              r.from_state ?? '',
              r.to_state,
              r.reason ?? '',
              r.requested_days,
              r.granted_days ?? '',
            ]
              .map(escapeCsvCell)
              .join(',');
            yield `${line}\n`;
          }

          if (rows.length < batchSize) break;
          offset += batchSize;
        }
      }

      return reply.send(Readable.from(generateCsv()));
    }
  );
}
