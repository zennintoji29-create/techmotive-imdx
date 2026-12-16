export type UserRole = 'consumer' | 'owner' | 'auditor';

export interface User {
  id: number;
  username: string;
  name: string;
  role: UserRole;
  team_member: string | null;
}

export type Sensitivity = 'public' | 'internal' | 'personal' | 'restricted';
export type Layer = 'source' | 'raw' | 'clean' | 'joined' | 'mart' | 'export';

export interface Dataset {
  id: string;
  name: string;
  layer: Layer;
  sensitivity: Sensitivity;
  owner_team: [string, string];
  description: string;
  row_count_approx: number;
  last_updated: string;
  upstream_count?: number;
  downstream_count?: number;
}

export type RequestStatus =
  | 'pending'
  | 'approved'
  | 'denied'
  | 'revoked'
  | 'expired';

export interface AccessRequest {
  id: number;
  dataset_id: string;
  dataset_name?: string;
  dataset_layer?: Layer;
  dataset_sensitivity?: Sensitivity;
  dataset_owner_team?: [string, string];
  requester_id: number;
  requester_name?: string;
  requester_username?: string;
  purpose: string;
  requested_days: number;
  granted_days: number | null;
  status: RequestStatus;
  decision_reason: string | null;
  acted_by_id: number | null;
  acted_by_name: string | null;
  acted_at: string | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditEvent {
  id: number;
  request_id: number;
  dataset_id: string;
  dataset_name?: string;
  dataset_sensitivity?: Sensitivity;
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

export interface BulkItemResult {
  id: number;
  status: 'ok' | 'conflict' | 'forbidden' | 'invalid';
  dataset_name: string;
  granted_days?: number;
  clamped?: boolean;
  message?: string;
  conflict?: {
    current_status: string;
    acted_by: string | null;
    acted_at: string | null;
    action: string;
  };
}

export interface GraphNode {
  id: string;
  name: string;
  layer: Layer;
  sensitivity: Sensitivity;
  owner_team: [string, string];
  row_count_approx: number;
}

export interface GraphEdge {
  source: string;
  target: string;
}

export interface ImpactResponse {
  dataset: {
    id: string;
    name: string;
    layer: Layer;
    sensitivity: Sensitivity;
    owner_team: [string, string];
  };
  downstream: Array<{
    id: string;
    name: string;
    layer: Layer;
    sensitivity: Sensitivity;
    owner_team: [string, string];
    min_depth: number;
  }>;
  active_requests: Array<{
    id: number;
    dataset_id: string;
    dataset_name: string;
    dataset_sensitivity: Sensitivity;
    requester_id: number;
    requester_name: string;
    granted_days: number;
    expires_at: string;
    acted_by_name: string;
    acted_at: string;
  }>;
}
