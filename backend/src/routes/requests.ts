import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, withTransaction } from '../db/pool';
import { config } from '../config';
import { AppError } from '../errors';
import { authenticate, AuthUser, requireRole } from '../middleware/auth';
import { AuditEventPayload, publishAuditEvent } from '../services/events';
import { expireOverdueRequests } from '../services/expiry';

const createRequestSchema = z
  .object({
    dataset_id: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid dataset_id format.'),
    purpose: z
      .string()
      .trim()
      .min(20, 'Purpose must be at least 20 characters.')
      .max(2000, 'Purpose must be at most 2000 characters.'),
    days: z.coerce.number().int().min(1).max(90),
  })
  .strict();

const singleTransitionSchema = z
  .object({
    action: z.enum(['approve', 'deny', 'revoke']),
    reason: z.string().trim().min(1, 'Reason is required.').max(1000).optional(),
    granted_days: z.coerce.number().int().min(1).max(90).optional(),
  })
  .strict();

const bulkSchema = z
  .object({
    ids: z.array(z.coerce.number().int().positive()).min(1).max(50),
    action: z.enum(['approve', 'deny']),
    reason: z.string().trim().min(1, 'Reason is required for bulk actions.').max(1000),
    granted_days: z.coerce.number().int().min(1).max(90).optional(),
  })
  .strict();

type ActionType = 'approve' | 'deny' | 'revoke';

const ACTION_RULES: Record<
  ActionType,
  { expectedFrom: string; nextStatus: string }
> = {
  approve: { expectedFrom: 'pending', nextStatus: 'approved' },
  deny: { expectedFrom: 'pending', nextStatus: 'denied' },
  revoke: { expectedFrom: 'approved', nextStatus: 'revoked' },
};

async function executeTransition(params: {
  id: number;
  action: ActionType;
  reason?: string;
  grantedDaysInput?: number;
  actor: AuthUser;
  clampGrantedDays: boolean;
}): Promise<
  | {
      ok: true;
      request: Record<string, unknown>;
      auditEvent: AuditEventPayload;
      clamped: boolean;
      datasetName: string;
    }
  | {
      ok: false;
      statusCode: number;
      code: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID' | 'CONFLICT';
      message: string;
      datasetName?: string;
      conflict?: {
        current_status: string;
        acted_by: string | null;
        acted_at: string | null;
        action: string;
      };
    }
> {
  const { id, action, reason, grantedDaysInput, actor, clampGrantedDays } =
    params;
  const rule = ACTION_RULES[action];

  if ((action === 'deny' || action === 'revoke') && (!reason || !reason.trim())) {
    return {
      ok: false,
      statusCode: 422,
      code: 'INVALID',
      message: `Reason is required to ${action} a request.`,
    };
  }

  return withTransaction(async (client) => {
    const { rows: existingRows } = await client.query(
      `SELECT ar.*, d.owner_team, d.name AS dataset_name
       FROM access_requests ar
       JOIN datasets d ON d.id = ar.dataset_id
       WHERE ar.id = $1`,
      [id]
    );

    if (existingRows.length === 0) {
      return {
        ok: false as const,
        statusCode: 404,
        code: 'NOT_FOUND' as const,
        message: 'Access request not found.',
      };
    }

    const existing = existingRows[0];
    const ownerTeam: string[] = existing.owner_team || [];

    if (
      actor.role !== 'owner' ||
      !actor.team_member ||
      !ownerTeam.includes(actor.team_member)
    ) {
      return {
        ok: false as const,
        statusCode: 403,
        code: 'FORBIDDEN' as const,
        message: 'You do not own this dataset.',
        datasetName: existing.dataset_name,
      };
    }

    let grantedDays: number | null = null;
    let clamped = false;
    let expiresAt: Date | null = null;

    if (action === 'approve') {
      const requested = Number(existing.requested_days);
      if (grantedDaysInput !== undefined) {
        if (grantedDaysInput > requested) {
          if (clampGrantedDays) {
            grantedDays = requested;
            clamped = true;
          } else {
            return {
              ok: false as const,
              statusCode: 422,
              code: 'INVALID' as const,
              message: `granted_days (${grantedDaysInput}) cannot exceed requested_days (${requested}).`,
              datasetName: existing.dataset_name,
            };
          }
        } else {
          grantedDays = grantedDaysInput;
        }
      } else {
        grantedDays = requested;
      }
      expiresAt = new Date(
        Date.now() + grantedDays * config.daySeconds * 1000
      );
    } else if (action === 'revoke') {
      grantedDays = existing.granted_days;
      expiresAt = existing.expires_at;
    }

    // Atomic conditional UPDATE: prevents two concurrent owners from both winning.
    // Only succeeds if the row is still in the expected source state.
    const { rows: updatedRows } = await client.query(
      `UPDATE access_requests
       SET status = $2,
           granted_days = $3,
           decision_reason = $4,
           acted_by_id = $5,
           acted_by_name = $6,
           acted_at = NOW(),
           expires_at = $7,
           updated_at = NOW()
       WHERE id = $1 AND status = $8
       RETURNING *`,
      [
        id,
        rule.nextStatus,
        grantedDays,
        reason?.trim() || (action === 'approve' ? 'Approved' : null),
        actor.id,
        actor.name,
        expiresAt,
        rule.expectedFrom,
      ]
    );

    if (updatedRows.length === 0) {
      // Re-read current state to report who acted and when
      const { rows: latestRows } = await client.query(
        `SELECT status, acted_by_name, acted_at FROM access_requests WHERE id = $1`,
        [id]
      );
      const latest = latestRows[0];
      return {
        ok: false as const,
        statusCode: 409,
        code: 'CONFLICT' as const,
        message: latest.acted_by_name
          ? `${latest.acted_by_name} already ${latest.status} this request.`
          : `Cannot ${action} request in status '${latest.status}'.`,
        datasetName: existing.dataset_name,
        conflict: {
          current_status: latest.status,
          acted_by: latest.acted_by_name,
          acted_at: latest.acted_at
            ? new Date(latest.acted_at).toISOString()
            : null,
          action: latest.status,
        },
      };
    }

    const updated = updatedRows[0];

    // Write append-only audit row in the exact same transaction
    const { rows: auditRows } = await client.query(
      `INSERT INTO audit_events (
         request_id, dataset_id, actor_id, actor_name, actor_role,
         from_state, to_state, reason, requested_days, granted_days
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        updated.id,
        updated.dataset_id,
        actor.id,
        actor.name,
        actor.role,
        rule.expectedFrom,
        rule.nextStatus,
        updated.decision_reason,
        updated.requested_days,
        updated.granted_days,
      ]
    );

    const a = auditRows[0];
    const auditEvent: AuditEventPayload = {
      id: Number(a.id),
      request_id: a.request_id,
      dataset_id: a.dataset_id,
      dataset_name: existing.dataset_name,
      requester_id: updated.requester_id,
      owner_team: ownerTeam,
      actor_id: a.actor_id,
      actor_name: a.actor_name,
      actor_role: a.actor_role,
      at: new Date(a.at).toISOString(),
      from_state: a.from_state,
      to_state: a.to_state,
      reason: a.reason,
      requested_days: a.requested_days,
      granted_days: a.granted_days,
    };

    return {
      ok: true as const,
      request: updated,
      auditEvent,
      clamped,
      datasetName: existing.dataset_name,
    };
  });
}

const idempotencyCache = new Map<string, { statusCode: number; body: unknown; expiresAt: number }>();

export async function requestRoutes(app: FastifyInstance) {
  // Create a new access request (consumer only)
  app.post(
    '/requests',
    { preHandler: [authenticate, requireRole('consumer')] },
    async (request, reply) => {
      const { dataset_id, purpose, days } = createRequestSchema.parse(
        request.body
      );
      const user = request.user!;
      const rawKey = request.headers['idempotency-key'];
      const idempKey =
        typeof rawKey === 'string' && rawKey.trim().length > 0
          ? `${user.id}:${dataset_id}:${rawKey.trim()}`
          : null;

      if (idempKey) {
        const cached = idempotencyCache.get(idempKey);
        if (cached && cached.expiresAt > Date.now()) {
          return reply.status(cached.statusCode).send(cached.body);
        }
      }

      const result = await withTransaction(async (client) => {
        const { rows: dsRows } = await client.query(
          `SELECT id, name, owner_team FROM datasets WHERE id = $1`,
          [dataset_id]
        );
        if (dsRows.length === 0) {
          throw new AppError(404, 'NOT_FOUND', 'Dataset not found.');
        }
        const ds = dsRows[0];

        const { rows: dupRows } = await client.query(
          `SELECT id FROM access_requests
           WHERE requester_id = $1 AND dataset_id = $2 AND status = 'pending'
           LIMIT 1`,
          [user.id, dataset_id]
        );
        if (dupRows.length > 0) {
          throw new AppError(
            409,
            'DUPLICATE_PENDING',
            'You already have a pending access request for this dataset.'
          );
        }

        const { rows: reqRows } = await client.query(
          `INSERT INTO access_requests (dataset_id, requester_id, purpose, requested_days, status)
           VALUES ($1, $2, $3, $4, 'pending')
           RETURNING *`,
          [dataset_id, user.id, purpose, days]
        );
        const created = reqRows[0];

        const { rows: auditRows } = await client.query(
          `INSERT INTO audit_events (
             request_id, dataset_id, actor_id, actor_name, actor_role,
             from_state, to_state, reason, requested_days
           )
           VALUES ($1, $2, $3, $4, $5, NULL, 'pending', 'Initial request submitted', $6)
           RETURNING *`,
          [created.id, dataset_id, user.id, user.name, user.role, days]
        );
        const a = auditRows[0];

        const auditEvent: AuditEventPayload = {
          id: Number(a.id),
          request_id: a.request_id,
          dataset_id: a.dataset_id,
          dataset_name: ds.name,
          requester_id: user.id,
          owner_team: ds.owner_team,
          actor_id: a.actor_id,
          actor_name: a.actor_name,
          actor_role: a.actor_role,
          at: new Date(a.at).toISOString(),
          from_state: null,
          to_state: 'pending',
          reason: a.reason,
          requested_days: a.requested_days,
          granted_days: null,
        };

        return { created, auditEvent };
      });

      publishAuditEvent(result.auditEvent);
      const responseBody = { request: result.created };
      if (idempKey) {
        idempotencyCache.set(idempKey, {
          statusCode: 201,
          body: responseBody,
          expiresAt: Date.now() + 5 * 60_000,
        });
      }
      return reply.status(201).send(responseBody);
    }
  );

  // List requests filtered by role & ownership
  app.get(
    '/requests',
    { preHandler: [authenticate] },
    async (request) => {
      // Lazy expiry check on read
      await expireOverdueRequests();

      const query = request.query as { status?: string };
      const user = request.user!;
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (user.role === 'consumer') {
        params.push(user.id);
        conditions.push(`ar.requester_id = $${params.length}`);
      } else if (user.role === 'owner') {
        params.push(user.team_member || '');
        conditions.push(`d.owner_team @> ARRAY[$${params.length}]::text[]`);
      }

      if (query.status) {
        params.push(query.status);
        conditions.push(`ar.status = $${params.length}`);
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const { rows } = await pool.query(
        `SELECT ar.*,
                d.name AS dataset_name,
                d.layer AS dataset_layer,
                d.sensitivity AS dataset_sensitivity,
                d.owner_team AS dataset_owner_team,
                u.name AS requester_name,
                u.username AS requester_username
         FROM access_requests ar
         JOIN datasets d ON d.id = ar.dataset_id
         JOIN users u ON u.id = ar.requester_id
         ${whereClause}
         ORDER BY ar.created_at DESC, ar.id DESC`,
        params
      );

      return { items: rows };
    }
  );

  // Get single request by ID — returns 404 (not 403) if consumer doesn't own it (no IDOR leak)
  app.get(
    '/requests/:id',
    { preHandler: [authenticate] },
    async (request) => {
      await expireOverdueRequests();
      const { id } = request.params as { id: string };
      const reqId = Number(id);
      if (!Number.isInteger(reqId) || reqId <= 0) {
        throw new AppError(404, 'NOT_FOUND', 'Access request not found.');
      }

      const { rows } = await pool.query(
        `SELECT ar.*,
                d.name AS dataset_name,
                d.layer AS dataset_layer,
                d.sensitivity AS dataset_sensitivity,
                d.owner_team AS dataset_owner_team,
                u.name AS requester_name
         FROM access_requests ar
         JOIN datasets d ON d.id = ar.dataset_id
         JOIN users u ON u.id = ar.requester_id
         WHERE ar.id = $1`,
        [reqId]
      );

      if (rows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Access request not found.');
      }

      const row = rows[0];
      const user = request.user!;

      if (user.role === 'consumer' && row.requester_id !== user.id) {
        throw new AppError(404, 'NOT_FOUND', 'Access request not found.');
      }
      if (
        user.role === 'owner' &&
        (!user.team_member || !row.dataset_owner_team.includes(user.team_member))
      ) {
        throw new AppError(404, 'NOT_FOUND', 'Access request not found.');
      }

      return { request: row };
    }
  );

  // Unified single-item transition endpoint
  app.post(
    '/requests/:id/transition',
    { preHandler: [authenticate, requireRole('owner')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const reqId = Number(id);
      if (!Number.isInteger(reqId) || reqId <= 0) {
        throw new AppError(404, 'NOT_FOUND', 'Access request not found.');
      }

      const body = singleTransitionSchema.parse(request.body);
      const outcome = await executeTransition({
        id: reqId,
        action: body.action,
        reason: body.reason,
        grantedDaysInput: body.granted_days,
        actor: request.user!,
        clampGrantedDays: false,
      });

      if (!outcome.ok) {
        if (outcome.code === 'CONFLICT') {
          return reply.status(409).send({
            code: 'CONFLICT',
            message: outcome.message,
            ...outcome.conflict,
          });
        }
        throw new AppError(outcome.statusCode, outcome.code, outcome.message);
      }

      publishAuditEvent(outcome.auditEvent);
      return reply.send({ request: outcome.request });
    }
  );

  // Bulk approve/deny (max 50 items, per-item results, never all-or-nothing)
  app.post(
    '/requests/bulk',
    { preHandler: [authenticate, requireRole('owner')] },
    async (request, reply) => {
      const { ids: rawIds, action, reason, granted_days } = bulkSchema.parse(
        request.body
      );
      const ids = Array.from(new Set(rawIds));

      const results = [];
      for (const reqId of ids) {
        const outcome = await executeTransition({
          id: reqId,
          action,
          reason,
          grantedDaysInput: granted_days,
          actor: request.user!,
          clampGrantedDays: true,
        });

        if (outcome.ok) {
          publishAuditEvent(outcome.auditEvent);
          results.push({
            id: reqId,
            status: 'ok' as const,
            dataset_name: outcome.datasetName,
            granted_days: outcome.request.granted_days,
            clamped: outcome.clamped,
          });
        } else {
          const mappedStatus =
            outcome.code === 'CONFLICT'
              ? 'conflict'
              : outcome.code === 'FORBIDDEN'
              ? 'forbidden'
              : 'invalid';
          results.push({
            id: reqId,
            status: mappedStatus,
            dataset_name: outcome.datasetName || `#${reqId}`,
            message: outcome.message,
            ...(outcome.conflict ? { conflict: outcome.conflict } : {}),
          });
        }
      }

      return reply.send({ results });
    }
  );
}
