import { EventEmitter } from 'events';
import { Client } from 'pg';
import Redis from 'ioredis';
import { config } from '../config';
import { getAppConnectionString } from '../db/pool';
import { AuthUser } from '../middleware/auth';

export interface AuditEventPayload {
  id: number;
  request_id: number;
  dataset_id: string;
  dataset_name?: string;
  requester_id: number;
  owner_team: string[];
  actor_id: number | null;
  actor_name: string;
  actor_role: string;
  at: string;
  from_state: string | null;
  to_state: string;
  reason: string | null;
  requested_days: number;
  granted_days: number | null;
}

class EventBus extends EventEmitter {}
export const eventBus = new EventBus();
eventBus.setMaxListeners(200);

let listenClient: Client | null = null;
let redisPub: Redis | null = null;
let redisSub: Redis | null = null;
const recentEventIds = new Set<number>();

function emitUniqueEvent(payload: AuditEventPayload) {
  if (typeof payload?.id === 'number') {
    if (recentEventIds.has(payload.id)) return;
    recentEventIds.add(payload.id);
    if (recentEventIds.size > 500) {
      const oldest = recentEventIds.values().next().value;
      if (oldest !== undefined) recentEventIds.delete(oldest);
    }
  }
  eventBus.emit('audit_event', payload);
}

export async function startPgListener() {
  if (!listenClient) {
    try {
      listenClient = new Client({ connectionString: getAppConnectionString() });
      await listenClient.connect();
      await listenClient.query('LISTEN audit_events_channel');
      listenClient.on('notification', (msg) => {
        if (msg.channel === 'audit_events_channel' && msg.payload) {
          try {
            const parsed = JSON.parse(msg.payload) as AuditEventPayload;
            emitUniqueEvent(parsed);
          } catch {
            // Ignore malformed notification payload
          }
        }
      });
      listenClient.on('error', () => {
        listenClient = null;
      });
    } catch {
      listenClient = null;
    }
  }

  if (config.redisUrl && !redisSub) {
    try {
      redisPub = new Redis(config.redisUrl, { maxRetriesPerRequest: 2, lazyConnect: true });
      redisSub = new Redis(config.redisUrl, { maxRetriesPerRequest: 2, lazyConnect: true });
      await redisPub.connect();
      await redisSub.connect();
      await redisSub.subscribe('audit_events_channel');
      redisSub.on('message', (channel, message) => {
        if (channel === 'audit_events_channel') {
          try {
            const parsed = JSON.parse(message) as AuditEventPayload;
            emitUniqueEvent(parsed);
          } catch {
            // Ignore malformed Redis payload
          }
        }
      });
      console.log('Redis pub/sub connected for SSE fan-out.');
    } catch {
      redisPub = null;
      redisSub = null;
    }
  }
}

export async function stopPgListener() {
  if (listenClient) {
    try {
      await listenClient.end();
    } catch {
      // ignore
    }
    listenClient = null;
  }
  if (redisSub) {
    await redisSub.quit().catch(() => {});
    redisSub = null;
  }
  if (redisPub) {
    await redisPub.quit().catch(() => {});
    redisPub = null;
  }
}

export function publishAuditEvent(event: AuditEventPayload) {
  emitUniqueEvent(event);
  if (redisPub && redisPub.status === 'ready') {
    redisPub
      .publish('audit_events_channel', JSON.stringify(event))
      .catch(() => {});
  }
}

export function canUserSeeEvent(
  user: AuthUser,
  event: AuditEventPayload
): boolean {
  if (user.role === 'auditor') return true;
  if (user.role === 'consumer') return event.requester_id === user.id;
  if (user.role === 'owner') {
    return (
      user.team_member !== null &&
      Array.isArray(event.owner_team) &&
      event.owner_team.includes(user.team_member)
    );
  }
  return false;
}
