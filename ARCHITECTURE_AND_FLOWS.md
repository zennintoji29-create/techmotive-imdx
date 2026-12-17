# IMDX Data Access Console — Full Architecture, Features & End-to-End Flows

This document explains everything implemented in the **IMDX Data Access Console**, how data is stored in PostgreSQL, and the exact step-by-step flow for every user action.

---

## 1. System Overview & Tech Stack

- **Frontend (`frontend/`)**: React 18 + Vite + TypeScript + React Router + TanStack Query + Cytoscape.js (canvas DAG) + `motion` (`LazyMotion` + `MotionConfig reducedMotion="user"`) + Lucide SVG icons (`lucide-react`) + React Bits motion primitives (`BlurText`, `SpotlightCard`, `AnimatedContent`, `CountUp`).
- **Backend (`backend/`)**: Node.js 22 + TypeScript + Fastify + `pg` (raw parameterized SQL, no heavy ORM) + `zod` strict validation + `bcrypt` + `jsonwebtoken` (`HS256`, `iss`/`aud` checked) + `@fastify/helmet` + `@fastify/cors`.
- **Database (`PostgreSQL 16`)**: 5 core tables (`users`, `datasets`, `lineage_edges`, `access_requests`, `audit_events`) with `pg_trgm` trigram indexes, GIN array indexes, and `BEFORE UPDATE/DELETE/TRUNCATE` triggers enforcing append-only audit logs.
- **Deployment**:
  - Local: `docker-compose.yml` (`db`, `api`, `web` via Nginx) + `Makefile`.
  - Production: Backend + PostgreSQL on Render (`render.yaml`, `imdx-api` + `imdx-db`), Frontend on Vercel (`frontend/vercel.json`).

---

## 2. Database Schema & What Gets Saved (`backend/src/db/schema.sql`)

| Table | Purpose | Key Columns & Constraints |
| :--- | :--- | :--- |
| `users` | Seeded identities (5 fake accounts) | `id`, `username` (unique), `name`, `password_hash` (bcrypt), `role` (`consumer` / `owner` / `auditor`), `team_member` |
| `datasets` | 300 cataloged datasets from `graph.json` | `id`, `name`, `layer` (`source`..`export`), `sensitivity` (`public`/`internal`/`personal`/`restricted`), `owner_team` (`TEXT[]`, cardinality 2), `row_count_approx`, `last_updated` |
| `lineage_edges` | 573 directed lineage edges | `(source_id, target_id)` primary key, indexed on `target_id` |
| `access_requests` | Access request state machine | `id`, `dataset_id`, `requester_id`, `purpose` (`>= 20` chars), `requested_days` (`1..90`), `granted_days`, `status` (`pending` / `approved` / `denied` / `revoked` / `expired`), `decision_reason`, `acted_by_id`, `acted_by_name`, `acted_at`, `expires_at` |
| `audit_events` | Immutable append-only audit trail | `id` (`BIGSERIAL`, also used as SSE `id:`), `request_id`, `dataset_id`, `actor_id`, `actor_name`, `actor_role` (`consumer`/`owner`/`auditor`/`system`), `at`, `from_state`, `to_state`, `reason`, `requested_days`, `granted_days` |

### Append-Only Audit Enforcement
1. **Database Triggers**: `trg_audit_no_update_delete` (`BEFORE UPDATE OR DELETE`) and `trg_audit_no_truncate` (`BEFORE TRUNCATE`) call `prevent_audit_mutation()`, which executes `RAISE EXCEPTION`.
2. **Least-Privilege Role (`imdx_app`)**: On local Docker Compose, `migrate.ts` creates `imdx_app` with `SELECT, INSERT` only on `audit_events` (zero `UPDATE`, `DELETE`, `TRUNCATE`, or DDL privileges). On managed PostgreSQL (like Render where `imdx_admin` is non-superuser and lacks `CREATEROLE`), the API falls back to `DATABASE_URL` (`imdx_admin`, also non-superuser) while the DB triggers remain enforced.

---

## 3. Seeded Roles & Permissions

| Role | Username | What They Can Do |
| :--- | :--- | :--- |
| **Consumer** | `consumer1`, `consumer2` | Browse datasets, view lineage & `/impact`, submit requests, view **only their own** requests & audit rows. Requesting another consumer's request ID returns **404 Not Found** (no existence leak). |
| **Owner** | `alice`, `bob` | Both belong to `owner_team = ["alice", "bob"]`. View pending & active approved requests **only for datasets their team owns**, approve/deny/revoke single or bulk (`<= 50`), and view audit events for their team's datasets. |
| **Auditor** | `auditor` | Read-only across all datasets, requests, lineage, `/impact`, `/audit` timeline (with filters & pagination), and `/audit/export` streamed CSV. Any mutating request returns **403 Forbidden**. |

---

## 4. End-to-End Flows: What Happens Step by Step

### Flow A: Startup, Migration & Seeding
1. On API boot (`backend/src/server.ts`), `runMigrations()` acquires a PostgreSQL advisory lock (`pg_advisory_lock(847291)`), applies `schema.sql`, and configures `imdx_app` grants (or falls back on managed DB `42501`).
2. `runSeed()` parses the baked-in `/app/data/graph.json`, upserts the 5 demo users (bcrypt hashes), 300 datasets, and 573 lineage edges idempotently. No fake requests are seeded unless `SEED_DEMO=true` (`make demo`).
3. `expireOverdueRequests()` catches up any approvals that expired while the server was down, then `startPgListener()` (`LISTEN audit_events_channel`) and `startExpiryWorker()` (`setInterval`) start.

### Flow B: Authentication, JWT & Session Expiry
1. User opens `/` (Landing Page when signed out) or `/login` (`LoginPage.tsx`) and submits username + password.
2. `POST /auth/login` rate-limits per IP + username, looks up the user, runs constant-time `bcrypt.compare` (even if user doesn't exist, via a dummy hash), and returns a short-lived `HS256` JWT (`iss`/`aud` pinned).
3. Every protected API call runs `authenticate` (`backend/src/middleware/auth.ts`), which verifies the JWT AND re-checks the user's existence and role in PostgreSQL.
4. If the token expires mid-action (`401 SESSION_EXPIRED`), `AuthContext` opens `SessionExpiredModal` (native `<dialog>` with focus trap). Re-signing in refreshes the token and keeps the user on the same deep-linked route without losing form state.
5. Clicking **Sign out** clears the token, closes the SSE connection, and runs `queryClient.clear()` so cached private data cannot leak via the browser Back button.

### Flow C: When a Consumer Requests Access (`POST /requests`)
1. Consumer browses `/datasets` (debounced search `q`, sensitivity dropdown, `"Approvable now"` filter for `alice`/`bob`-owned datasets, pagination).
2. Clicking a dataset opens `/datasets/:id` (`DatasetDetailPage.tsx`), showing owners, sensitivity, layer, upstream/downstream counts, and an `"Open in lineage"` link. If neither owner is a seeded login, the form displays a clear warning.
3. Consumer enters `purpose` (`>= 20` chars, live counter) and `days` (`1..90` or preset pills `7d/14d/30d/90d`). The submit button disables while in flight and sends an `Idempotency-Key` header to prevent duplicate submissions on double-click.
4. Backend (`requests.ts`) validates with strict `zod` schemas, checks for an existing `pending` request for the same `(requester_id, dataset_id)` (`409 DUPLICATE_PENDING` if found), then inside a single PostgreSQL transaction (`withTransaction`):
   - `INSERT INTO access_requests` with `status = 'pending'`.
   - `INSERT INTO audit_events` (`from_state = null`, `to_state = 'pending'`, `actor_role = 'consumer'`, `requested_days`).
   - `NOTIFY audit_events_channel` with the JSON payload.
5. **Live Broadcast**: `events.ts` receives the `NOTIFY` and pushes the SSE event (`id: <audit_event_id>`, `event: audit_event`) only to the requesting consumer, owners of that dataset's team (`alice` and `bob`), and `auditor`.
6. Consumer sees the new request on `/my-requests` as `pending`, and both `alice` and `bob` see it appear in `/inbox`.

### Flow D: When Two Owners Race to Approve (Atomic `409 Conflict`)
1. Both `alice` and `bob` open `/inbox` and see the same `pending` request.
2. Both click **Approve** at the exact same instant.
3. Backend executes a single atomic conditional update inside `withTransaction`:
   ```sql
   UPDATE access_requests
   SET status = $2, granted_days = $3, decision_reason = $4,
       acted_by_id = $5, acted_by_name = $6, acted_at = NOW(),
       expires_at = $7, updated_at = NOW()
   WHERE id = $1 AND status = 'pending'
   RETURNING *
   ```
4. PostgreSQL's row lock serializes the two `UPDATE`s:
   - **Winner** (e.g. `alice`) gets `1` row back, writes the `audit_events` row (`pending -> approved`, `granted_days`), commits, and emits `NOTIFY` -> **HTTP 200**.
   - **Loser** (`bob`) gets `0` rows back, writes **no** audit row, re-reads the committed row, and returns **HTTP 409** `{ code: "CONFLICT", current_status: "approved", acted_by: "Alice Chen", acted_at, action: "approved" }`.
5. `bob`'s UI immediately displays: `"Alice Chen already approved this 1s ago."`, while `consumer1`'s `/my-requests` page updates live via SSE (no refresh needed) to show `approved`, `granted_days`, a progress bar, and a `tabular-nums` live countdown computed from `expires_at` and `serverOffsetMs` (`DAY_SECONDS` aware).

### Flow E: Bulk Approve / Deny (`POST /requests/bulk`)
1. Owner selects up to `50` pending requests in `/inbox` (UI enforces cap at 50 with an `aria-live="polite"` warning; API rejects `> 50` with `422`).
2. Optimistic UI removes the selected rows immediately.
3. Backend deduplicates IDs and processes each request independently in its own transaction (never all-or-nothing), clamping `granted_days` to `Math.min(granted_days, row.requested_days)`.
4. Response returns per-item results (`ok` / `conflict` / `forbidden` / `invalid`). UI rolls back **only** failed items and opens a summary `<dialog>` showing exact counts and failure reasons.

### Flow F: Revoke & Automatic Expiry (`DAY_SECONDS`)
- **Revoke**: From `/inbox` (`Active approved` tab), an owner revokes an `approved` request with a required reason (`approved -> revoked`), writing an audit row and notifying the consumer live via SSE.
- **Expiry**: `expires_at` is computed using `DAY_SECONDS` (default `86400`; `5` for fast testing). Both the background worker (`expiry.ts`) and lazy `expireOverdueRequests()` on `GET /requests` and `GET /audit` atomically transition overdue `approved` rows (`approved -> expired`), write an `audit_events` row with `actor_role = 'system'`, and emit SSE updates.
- **Illegal Transitions**: Any other transition (e.g., `denied -> approved`, `expired -> revoked`, `approved -> denied`) is rejected with `409`/`422` and writes zero audit rows.

### Flow G: Live Updates (SSE Tickets, `Last-Event-ID` Replay & `resync`)
1. Instead of putting a JWT in the SSE query string, `SseContext.tsx` calls `POST /events/ticket` (authenticated via `Authorization: Bearer`) to get a single-use 30s ticket, then opens `EventSource('/events?ticket=...')`. Fastify logs redact `token=` and `ticket=` query params.
2. Server sends a `: heartbeat` comment every `15s` with `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`.
3. If the client goes offline (detected via `window` `offline`/`online` events or a `35s` heartbeat watchdog), `SseContext` shows a `"Live updates disconnected — reconnecting..."` banner and reconnects with `Last-Event-ID`.
4. Server checks `audit_events WHERE id > lastEventId`: if `<= 200` missed events, it replays them (filtered by role/ownership); if `> 200`, it sends `event: resync` so the client invalidates TanStack Query caches and refetches truth. Rapid bursts within `400ms` are batched before updating the `aria-live="polite"` region.

### Flow H: Lineage Explorer & Transitive Impact (`GET /datasets/:id/impact`)
1. `LineagePage.tsx` is lazy-loaded (`React.lazy` + `Suspense`) so Cytoscape (~466 kB) is excluded from the landing/initial bundle.
2. Renders 300 nodes in 6 barycenter-ordered layer columns on a single `<canvas>` (with a `1000`-node dev toggle using `haystack` edges + pan edge hiding for `>= 45 fps`).
3. Clicking any node highlights upstream and downstream neighbors, dims the rest (`0.12` opacity) via `cy.batch()`, fits the neighborhood smoothly (skipping animation under `prefers-reduced-motion`), and calls `GET /datasets/:id/impact`.
4. `/datasets/:id/impact` runs a single recursive CTE (with `UNION` cycle safety and depth cap) + active-grants join (`<= 3` SQL queries total including auth) to return all downstream datasets and active `approved` requests.

### Flow I: Auditor Timeline & CSV Export
1. Auditor opens `/audit` (`AuditPage.tsx`) to filter `audit_events` by `actor`, `state`, `dataset`, or date range with pagination.
2. Clicking **Export CSV** streams `GET /audit/export` with RFC-4180 quoting and CSV formula-injection escaping (prefixing leading `=`, `+`, `-`, `@`, `\t`, `\r` with `'`).

### Flow J: UI/UX, Theme & Motion System
- **Light Mode**: Color Hunt palette (`#27374D`, `#526D82`, `#9DB2BF`, `#DDE6ED`) with `#FFFFFF` cards.
- **Dark Mode**: Obsidian surfaces (`#060A09` / `#09090B` / `#111113`), monochrome `#1C1C21` active sidebar pill, `#FAFAFA` primary CTA, and `#10B981` / `#34D399` emerald status indicators.
- **Motion**: `MotionConfig reducedMotion="user"` + `LazyMotion` (`domAnimation`), `layoutId` spring nav pills, `SessionExpiredModal` spring entrance, `BlurText`, `SpotlightCard`, `AnimatedContent`, `CountUp`, `document.startViewTransition` route transitions, and `tabular-nums` / `text-wrap: balance`.
