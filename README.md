# IMDX Data Access Console

End-to-end internal data access governance console with role-based access control, atomic concurrency-safe approvals, immutable PostgreSQL audit logging, Server-Sent Events (SSE) live updates via single-use tickets, transitive lineage & impact analysis, and an interactive Cytoscape.js lineage explorer.

## Architecture

```
+--------------------+     HTTP / SSE (?ticket=)     +-------------------------+     pg (imdx_app)     +-------------------+
|  React + Vite SPA  | <---------------------------> |  Fastify API (Node 22)  | <-----------------> |  PostgreSQL 16    |
|  (Nginx :5173)     |   Bearer JWT + TanStack Query |  (:3001)                |   admin on boot     |  (:5432)          |
+--------------------+                               |  - Expiry Worker        |   (imdx_admin)      |  - 300 datasets   |
                                                     |  - LISTEN / EventBus    |                     |  - 573 edges      |
                                                     +-------------------------+                     |  - append-only    |
                                                                                                     |    audit_events   |
                                                                                                     +-------------------+
```

## Quick Start (Docker Compose)

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Build, start PostgreSQL + API + Web (API runs idempotent `migrate` + `seed` on startup):
   ```bash
   make run
   ```
   Plain Docker Compose fallback (if `make` is not installed):
   ```bash
   docker compose up --build
   ```

## URLs

- **Web Console**: http://localhost:5173
- **Backend API**: http://localhost:3001
- **Health Check**: http://localhost:3001/health

## Test Credentials (Fake Data Only)

All seeded accounts use password: `password123`

| Username | Name | Role | Owner Team |
| :--- | :--- | :--- | :--- |
| `consumer1` | Maya Lin | `consumer` | — |
| `consumer2` | Liam Patel | `consumer` | — |
| `alice` | Alice Chen | `owner` | `["alice", "bob"]` |
| `bob` | Bob Rivera | `owner` | `["alice", "bob"]` |
| `auditor` | Elena Vance | `auditor` | — (read-only on all) |

## Environment Variables (`.env.example`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | Fastify API port |
| `DATABASE_URL` | `postgresql://imdx_admin:...` | Admin connection used for migrations, triggers & seed |
| `APP_DATABASE_URL` | *(derived from `DATABASE_URL`)* | Restricted `imdx_app` role URL (no UPDATE/DELETE/TRUNCATE on `audit_events`) |
| `JWT_SECRET` | `dev-only-...` | HS256 signing secret |
| `JWT_EXPIRES_IN` | `15m` | Short-lived JWT expiry |
| `DAY_SECONDS` | `86400` | Seconds per logical day (set to `5` for fast expiry testing) |
| `EXPIRY_POLL_MS` | `2000` | Background expiry worker interval (ms) |
| `ALLOWED_ORIGINS` | `http://localhost:5173` | Comma-separated allowed CORS origins (no `*` in `NODE_ENV=production`) |
| `VITE_API_URL` | `http://localhost:3001` | API base URL baked into frontend build (`ARG VITE_API_URL`) |

## Running Tests

```bash
# Backend integration tests (requires running PostgreSQL)
cd backend && npm test

# Playwright E2E + Lineage perf tests (requires running stack on :5173 and :3001)
cd e2e && npx playwright install chromium && npm test
```

## Deployment Notes

- **Frontend (`frontend/vercel.json`)**: Static Vite SPA. Deploy `frontend/` to **Vercel** (uses `frontend/vercel.json` SPA rewrites) with `VITE_API_URL` pointing to the hosted API URL.
- **Backend + PostgreSQL (`render.yaml`)**: Deploy via **Render** Blueprint (`render.yaml`, Docker runtime with repo-root context so `Track2_Fullstack_Frontend/graph.json` is baked into `/app/data/graph.json`). On startup, `server.ts` runs idempotent `runMigrations()` + `runSeed()` using `DATABASE_URL`, connects the app pool as restricted `imdx_app` (derived via `APP_DB_USER`/`APP_DB_PASSWORD` or `APP_DATABASE_URL`), and fails fast if `NODE_ENV=production` connects as a superuser, lacks a strong `JWT_SECRET`, or sets wildcard `ALLOWED_ORIGINS`.

## Requirements Table

| Requirement | Status | Evidence / Verification |
| :--- | :--- | :--- |
| `graph.json` untouched & seeded (300 nodes, 573 edges) | Passed | `docker compose down -v` + `migrate.js` + `seed.js` seeded 5 users, 300 datasets, 573 edges |
| Auth (5 users, JWT, rate-limit, 401 `SESSION_EXPIRED`) | Passed | `backend/tests/api.test.ts` (test 1) |
| IDOR protection (404 on other consumer's request) | Passed | `backend/tests/api.test.ts` (test 2) |
| Datasets search/filter/pagination + indexes | Passed | `backend/src/routes/datasets.ts`, `schema.sql`, verified in `conflict.spec.ts` |
| Requests state machine & atomic race 409 | Passed | `backend/tests/api.test.ts` (tests 3 & 4), `e2e/tests/conflict.spec.ts` |
| Bulk approve/deny (`<=50`, per-item results, clamped days) | Passed | `backend/tests/api.test.ts` (test 5) |
| Expiry worker + lazy read check + `DAY_SECONDS` | Passed | `backend/tests/api.test.ts` (test 8, `DAY_SECONDS=1`) |
| Append-only `audit_events` (triggers + role grants + CSV) | Passed | `backend/tests/api.test.ts` (test 6: `imdx_app` non-superuser + `UPDATE`/`DELETE`/`TRUNCATE` rejected by both role and triggers) |
| SSE `/events` (`Last-Event-ID`, `resync`, 15s heartbeat) | Passed | `e2e/tests/conflict.spec.ts` + `e2e/tests/sse-reconnect.spec.ts` (30s offline + replay + resync) |
| Impact `GET /datasets/:id/impact` (single recursive CTE) | Passed | `backend/tests/api.test.ts` (test 7: `<= 3` SQL queries) |
| Frontend routes, mobile-first 360px, a11y, Cytoscape 300/1000 | Passed | `tsc && vite build`; `axe-core` 0 violations across 7 views; `e2e/tests/lineage-perf.spec.ts` (300 nodes: 51.0 fps / 7.8 ms; 1000 nodes: 54.3 fps / 7.0 ms) |
| Playwright E2E (`conflict.spec.ts`, `lineage-perf.spec.ts`, `sse-reconnect.spec.ts`, `phase2-flows.spec.ts`) | Passed | 4/4 passed against clean Docker Compose (`:5173` & `:3001`) |
| Backend integration + security + edge-case suites (`api.test.ts`, `security.test.ts`, `edge-cases.test.ts`) | Passed | 19/19 passed against clean Docker Compose |
| Lighthouse mobile (authenticated `/datasets`) | Passed | Logged in as `consumer1` via CDP (`http://localhost:5173/datasets`): Perf 100, A11y 100, Best Practices 100, SEO 91 |

## UI Screenshots (`docs/ui/`)

- Datasets catalog (Desktop 1440px): [after-datasets-1440.png](docs/ui/after-datasets-1440.png)
- Datasets catalog (Mobile 360px): [after-datasets-360.png](docs/ui/after-datasets-360.png)
- Owner Inbox (Desktop 1440px): [after-inbox-1440.png](docs/ui/after-inbox-1440.png)
- Auditor Timeline (Desktop 1440px): [after-audit-1440.png](docs/ui/after-audit-1440.png)
- Pre-Delivery Checklist: [CHECKLIST.md](docs/ui/CHECKLIST.md)

## Stand-ins & Assumptions

| Item | Detail |
| :--- | :--- |
| Seeded owner logins vs `graph.json` teams | Per the brief, only 2 owner accounts (`alice`, `bob`) are seeded; `graph.json` has 15 owner teams, so datasets owned by the other 14 teams have no seeded approver login. `DatasetsPage` marks `alice`/`bob` datasets as `Approvers available` and `DatasetDetailPage` warns consumers before submitting requests for other teams. |
| Render free-tier sleep & cold-start | On Render's `free` plan, the API service spins down after inactivity; the first request after sleep incurs a cold-start delay while the container wakes and runs idempotent `runMigrations()` + `runSeed()`. |
| Expiry worker caveat on free tier | Because the background `setInterval` expiry worker pauses while a free-tier container is asleep, overdue approvals are also checked lazily on every `GET /requests` and `GET /audit` read via `expireOverdueRequests()`. |
| Single-instance SSE bus | `events.ts` uses `LISTEN/NOTIFY` + in-process `EventEmitter`; works out of the box for single-node and multi-node Postgres setups. |
| `graph.json` baking | `backend/Dockerfile` copies `Track2_Fullstack_Frontend/graph.json` to `/app/data/graph.json` at image build time (no runtime volume mount needed). |
