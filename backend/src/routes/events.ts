import { FastifyInstance } from 'fastify';
import crypto from 'crypto';
import { pool } from '../db/pool';
import { isOriginAllowed } from '../config';
import { AppError } from '../errors';
import { authenticate, AuthUser } from '../middleware/auth';
import {
  AuditEventPayload,
  canUserSeeEvent,
  eventBus,
} from '../services/events';

const MAX_REPLAY_GAP = 200;
const HEARTBEAT_MS = 15_000;
const TICKET_TTL_MS = 30_000;

const sseTickets = new Map<string, { user: AuthUser; expiresAt: number }>();

export async function eventRoutes(app: FastifyInstance) {
  // Issue a short-lived, single-use SSE ticket so JWT never appears in EventSource URL
  app.post(
    '/events/ticket',
    { preHandler: [authenticate] },
    async (request) => {
      const ticket = crypto.randomBytes(24).toString('hex');
      sseTickets.set(ticket, {
        user: request.user!,
        expiresAt: Date.now() + TICKET_TTL_MS,
      });
      return { ticket, expires_in_ms: TICKET_TTL_MS };
    }
  );

  app.get('/events', async (request, reply) => {
    const query = request.query as {
      ticket?: string;
      lastEventId?: string;
    };

    const ticket = query.ticket;
    if (!ticket) {
      throw new AppError(401, 'UNAUTHORIZED', 'SSE ticket required.');
    }

    const entry = sseTickets.get(ticket);
    // Single-use: delete immediately
    sseTickets.delete(ticket);

    if (!entry || entry.expiresAt <= Date.now()) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired SSE ticket.');
    }

    const user = entry.user;
    const rawLastId =
      request.headers['last-event-id'] || query.lastEventId;

    const allowedOrigin = isOriginAllowed(request.headers.origin);

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...(allowedOrigin
        ? {
            'Access-Control-Allow-Origin': allowedOrigin,
            'Access-Control-Allow-Credentials': 'true',
            Vary: 'Origin',
          }
        : {}),
    });

    const sendSse = (event: string, data: unknown, id?: number) => {
      if (id !== undefined) {
        reply.raw.write(`id: ${id}\n`);
      }
      reply.raw.write(`event: ${event}\n`);
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Replay missed events if Last-Event-ID is supplied
    if (rawLastId !== undefined && rawLastId !== '') {
      const lastId = Number(rawLastId);
      if (Number.isFinite(lastId) && lastId >= 0) {
        const { rows: countRows } = await pool.query(
          `SELECT COUNT(*)::int AS gap FROM audit_events WHERE id > $1`,
          [lastId]
        );
        const gap = countRows[0].gap;

        if (gap > MAX_REPLAY_GAP) {
          sendSse('resync', { reason: 'gap_too_large', gap });
        } else if (gap > 0) {
          const { rows: missed } = await pool.query(
            `SELECT ae.*, ar.requester_id, d.owner_team, d.name AS dataset_name
             FROM audit_events ae
             JOIN access_requests ar ON ar.id = ae.request_id
             JOIN datasets d ON d.id = ae.dataset_id
             WHERE ae.id > $1
             ORDER BY ae.id ASC`,
            [lastId]
          );
          for (const row of missed) {
            const payload: AuditEventPayload = {
              id: Number(row.id),
              request_id: row.request_id,
              dataset_id: row.dataset_id,
              dataset_name: row.dataset_name,
              requester_id: row.requester_id,
              owner_team: row.owner_team,
              actor_id: row.actor_id,
              actor_name: row.actor_name,
              actor_role: row.actor_role,
              at: new Date(row.at).toISOString(),
              from_state: row.from_state,
              to_state: row.to_state,
              reason: row.reason,
              requested_days: row.requested_days,
              granted_days: row.granted_days,
            };
            if (canUserSeeEvent(user, payload)) {
              sendSse('audit_event', payload, payload.id);
            }
          }
        }
      }
    }

    // Send initial connected comment
    reply.raw.write(': connected\n\n');

    const onAuditEvent = (payload: AuditEventPayload) => {
      if (canUserSeeEvent(user, payload)) {
        sendSse('audit_event', payload, payload.id);
      }
    };

    eventBus.on('audit_event', onAuditEvent);

    const heartbeat = setInterval(() => {
      reply.raw.write(': heartbeat\n\nevent: heartbeat\ndata: {}\n\n');
    }, HEARTBEAT_MS);

    request.raw.on('close', () => {
      clearInterval(heartbeat);
      eventBus.off('audit_event', onAuditEvent);
    });
  });
}
