import { EventEmitter } from 'events';
import { Client } from 'pg';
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

export async function startPgListener() {
  if (listenClient) return;
  try {
    listenClient = new Client({ connectionString: getAppConnectionString() });
    await listenClient.connect();
    await listenClient.query('LISTEN audit_events_channel');
    listenClient.on('notification', (msg) => {
      if (msg.channel === 'audit_events_channel' && msg.payload) {
        try {
          const parsed = JSON.parse(msg.payload) as AuditEventPayload;
          eventBus.emit('audit_event', parsed);
        } catch {
          // Ignore malformed notification payload
        }
      }
    });
    listenClient.on('error', () => {
      listenClient = null;
    });
  } catch {
    // Fallback to in-process eventBus if LISTEN fails
    listenClient = null;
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
}

export function publishAuditEvent(event: AuditEventPayload) {
  eventBus.emit('audit_event', event);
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
