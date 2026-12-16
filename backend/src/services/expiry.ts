import { withTransaction } from '../db/pool';
import { config } from '../config';
import { AuditEventPayload, publishAuditEvent } from './events';

let timer: NodeJS.Timeout | null = null;
let running = false;

/**
 * Atomically marks approved requests whose expires_at has passed as 'expired'
 * and writes corresponding 'system' audit_events in the same transaction.
 */
export async function expireOverdueRequests(): Promise<number> {
  if (running) return 0;
  running = true;
  try {
    const events = await withTransaction(async (client) => {
      // Single atomic CTE: update overdue approved rows and log system audit events
      const { rows } = await client.query(`
        WITH expired AS (
          UPDATE access_requests
          SET status = 'expired',
              acted_by_id = NULL,
              acted_by_name = 'system',
              acted_at = NOW(),
              decision_reason = 'Access duration expired',
              updated_at = NOW()
          WHERE status = 'approved' AND expires_at <= NOW()
          RETURNING id, dataset_id, requester_id, requested_days, granted_days
        ),
        inserted_audit AS (
          INSERT INTO audit_events (
            request_id, dataset_id, actor_id, actor_name, actor_role,
            from_state, to_state, reason, requested_days, granted_days
          )
          SELECT
            e.id, e.dataset_id, NULL, 'system', 'system',
            'approved', 'expired', 'Access duration expired', e.requested_days, e.granted_days
          FROM expired e
          RETURNING *
        )
        SELECT
          ia.*,
          ar.requester_id,
          d.owner_team,
          d.name AS dataset_name
        FROM inserted_audit ia
        JOIN access_requests ar ON ar.id = ia.request_id
        JOIN datasets d ON d.id = ia.dataset_id
      `);
      return rows;
    });

    for (const row of events) {
      const payload: AuditEventPayload = {
        id: Number(row.id),
        request_id: row.request_id,
        dataset_id: row.dataset_id,
        dataset_name: row.dataset_name,
        requester_id: row.requester_id,
        owner_team: row.owner_team,
        actor_id: null,
        actor_name: 'system',
        actor_role: 'system',
        at: new Date(row.at).toISOString(),
        from_state: row.from_state,
        to_state: row.to_state,
        reason: row.reason,
        requested_days: row.requested_days,
        granted_days: row.granted_days,
      };
      publishAuditEvent(payload);
    }

    return events.length;
  } finally {
    running = false;
  }
}

export function startExpiryWorker() {
  if (timer) return;
  const pollMs = Math.max(500, config.expiryPollMs);
  timer = setInterval(() => {
    expireOverdueRequests().catch((err) => {
      console.error('Expiry worker error:', err);
    });
  }, pollMs);
}

export function stopExpiryWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
