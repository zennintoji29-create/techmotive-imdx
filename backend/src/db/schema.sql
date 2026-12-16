-- Enable trigram extension for fast ILIKE search on datasets
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('consumer', 'owner', 'auditor')),
  team_member TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  layer TEXT NOT NULL CHECK (layer IN ('source', 'raw', 'clean', 'joined', 'mart', 'export')),
  sensitivity TEXT NOT NULL CHECK (sensitivity IN ('public', 'internal', 'personal', 'restricted')),
  owner_team TEXT[] NOT NULL CHECK (cardinality(owner_team) = 2),
  description TEXT NOT NULL DEFAULT '',
  row_count_approx INTEGER NOT NULL DEFAULT 0,
  last_updated DATE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_datasets_sensitivity ON datasets (sensitivity);
CREATE INDEX IF NOT EXISTS idx_datasets_layer ON datasets (layer);
CREATE INDEX IF NOT EXISTS idx_datasets_owner_team ON datasets USING GIN (owner_team);
CREATE INDEX IF NOT EXISTS idx_datasets_name_trgm ON datasets USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_datasets_desc_trgm ON datasets USING GIN (description gin_trgm_ops);

CREATE TABLE IF NOT EXISTS lineage_edges (
  source_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  PRIMARY KEY (source_id, target_id)
);

CREATE INDEX IF NOT EXISTS idx_lineage_edges_target ON lineage_edges (target_id);

CREATE TABLE IF NOT EXISTS access_requests (
  id SERIAL PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE RESTRICT,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  purpose TEXT NOT NULL CHECK (char_length(purpose) >= 20),
  requested_days INTEGER NOT NULL CHECK (requested_days BETWEEN 1 AND 90),
  granted_days INTEGER NULL CHECK (granted_days IS NULL OR granted_days BETWEEN 1 AND 90),
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'revoked', 'expired')),
  decision_reason TEXT NULL,
  acted_by_id INTEGER NULL REFERENCES users(id) ON DELETE RESTRICT,
  acted_by_name TEXT NULL,
  acted_at TIMESTAMPTZ NULL,
  expires_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_requests_requester ON access_requests (requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_dataset_status ON access_requests (dataset_id, status);
CREATE INDEX IF NOT EXISTS idx_requests_status_expires ON access_requests (status, expires_at);

CREATE TABLE IF NOT EXISTS audit_events (
  id BIGSERIAL PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES access_requests(id) ON DELETE RESTRICT,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE RESTRICT,
  actor_id INTEGER NULL REFERENCES users(id) ON DELETE RESTRICT,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('consumer', 'owner', 'auditor', 'system')),
  at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  from_state TEXT NULL,
  to_state TEXT NOT NULL,
  reason TEXT NULL,
  requested_days INTEGER NOT NULL,
  granted_days INTEGER NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_request ON audit_events (request_id, id);
CREATE INDEX IF NOT EXISTS idx_audit_dataset ON audit_events (dataset_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events (actor_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_to_state ON audit_events (to_state, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_events (at DESC);

-- Append-only enforcement: block UPDATE, DELETE, and TRUNCATE at the DB trigger level
CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only: % is forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_no_update_delete ON audit_events;
CREATE TRIGGER trg_audit_no_update_delete
BEFORE UPDATE OR DELETE ON audit_events
FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

DROP TRIGGER IF EXISTS trg_audit_no_truncate ON audit_events;
CREATE TRIGGER trg_audit_no_truncate
BEFORE TRUNCATE ON audit_events
FOR EACH STATEMENT EXECUTE FUNCTION prevent_audit_mutation();
