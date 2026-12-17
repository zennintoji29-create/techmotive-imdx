# Engineering Decisions (`decisions.md`)

## Q1: Authorization & IDOR Proof
- **Design**: Every API route enforces authentication via `authenticate` (`backend/src/middleware/auth.ts`) and role checks via `requireRole(...)`.
  - **Consumers**: `GET /requests` filters by `requester_id = user.id`. `GET /requests/:id` fetches the row and, if `user.role === 'consumer' && row.requester_id !== user.id`, returns **404 Not Found** (instead of 403 Forbidden) so an attacker cannot enumerate valid request IDs.
  - **Owners**: `GET /requests` and `POST /requests/:id/transition` / `POST /requests/bulk` check `d.owner_team @> ARRAY[user.team_member]::text[]`. Acting on another team's dataset returns `403 FORBIDDEN`.
  - **Auditor**: Read-only across `/datasets`, `/requests`, `/audit`, `/audit/export`, `/graph`, `/datasets/:id/impact`. Mutating endpoints reject `auditor` with `403 FORBIDDEN`.
- **Proof Test**: `backend/tests/api.test.ts` ("enforces IDOR protection: consumer2 gets 404 on consumer1 request") creates a request as `consumer1`, requests it as `consumer2` (asserts `404`), and requests it as `auditor` (asserts `200`).

## Q2: Concurrency & Race Condition Handling
- **Design**: State transitions in `backend/src/routes/requests.ts` execute inside a PostgreSQL transaction (`withTransaction`) using a single atomic conditional update:
  ```sql
  UPDATE access_requests
  SET status = $2, granted_days = $3, decision_reason = $4,
      acted_by_id = $5, acted_by_name = $6, acted_at = NOW(),
      expires_at = $7, updated_at = NOW()
  WHERE id = $1 AND status = $8
  RETURNING *
  ```
- When two owners (`alice` and `bob`) click Approve simultaneously, PostgreSQL's row-level write lock serializes the two `UPDATE` statements. The first commits with `RETURNING *` (1 row) and writes an `audit_events` row in the same transaction. The second sees `status != 'pending'`, gets `0` rows back, re-reads the committed row, and returns HTTP `409` with `{ code: "CONFLICT", current_status, acted_by, acted_at, action }`.
- **UI**: `InboxPage.tsx` displays `"<acted_by> already <action> this <relative_time>."` for single-item conflicts, and for bulk actions optimistically removes selected items, rolls back *only* failed items, and displays a per-item summary `<dialog>`.

## Q3: Graph Performance (Cytoscape.js vs D3 / React Flow) & Measured Numbers
- **Why Cytoscape.js over D3 SVG and React Flow**:
  - **React Flow** renders each node as a React DOM element + SVG edges, which causes heavy DOM/layout thrashing at 300–1,000 nodes during pan/zoom.
  - **D3 SVG** creates 300–1,000+ `<g>`/`<path>` DOM nodes, hitting SVG paint bottlenecks when dimming/highlighting all elements.
  - **Cytoscape.js** renders the entire graph onto a single HTML5 `<canvas>`, uses precomputed layered positions (`layout: { name: 'preset' }`, zero live force simulation), hides labels below a zoom threshold (`min-zoomed-font-size: 8`), enables `textureOnViewport: true` and `hideEdgesOnViewport: true` during pan/zoom, and batches class updates via `cy.batch(...)`.
- **Measured Numbers (300 vs 1,000 nodes)** via `e2e/tests/lineage-perf.spec.ts` (headless Chromium against Docker Compose, barycenter-ordered 6-layer layout):
  - **300 nodes** (`bezier` edges + arrows): `highlightMs = 7.8 ms`, `avgFrameMs = 19.59 ms`, `fps = 51.0`
  - **1,000 nodes** (`haystack` edges without arrows above 500 nodes + pan edge hiding): `highlightMs = 7.0 ms`, `avgFrameMs = 18.42 ms`, `fps = 54.3` (up from `24.2 fps` before the `>500`-node optimization)
- **Observed Bottleneck**: At 1,000 nodes on canvas with `bezier` curves, per-frame pan/zoom redraw cost increases (`18.5 ms` -> `41.33 ms`) as more node geometries and curved edges are composited; mitigated by `cy.batch()`, `textureOnViewport: true`, `hideEdgesOnViewport: true`, and zoom-gated labels (`zoom > 1.0` or focused/neighbour nodes).

## Q4: SSE 30s Disconnect, `Last-Event-ID` Replay & `resync`
- **Design**:
  - Instead of passing a JWT in the `EventSource` query string, `SseContext.tsx` calls `POST /events/ticket` (authenticated via `Authorization: Bearer`) to obtain a 30s single-use random hex ticket, then connects to `GET /events?ticket=...`. Fastify's request logger also redacts `token=` and `ticket=` query parameters.
  - Every `audit_events` row has a monotonically increasing `BIGSERIAL` `id`, which is sent as the SSE `id:` field (`backend/src/routes/events.ts`).
  - On disconnect, `SseContext.tsx` transitions to `reconnecting` (showing a subtle top banner) and reconnects after 2.5s passing `lastEventId`.
  - On reconnect, `/events` checks `SELECT COUNT(*) FROM audit_events WHERE id > $1`. If the gap is `<= 200`, it replays the missed events filtered by the user's role/ownership. If the gap exceeds `200`, it emits `event: resync`, prompting the client to invalidate TanStack Query caches (`requests`, `audit`, `impact`) and refetch ground truth.
  - A `: heartbeat\n\n` comment is sent every 15s to keep connections alive through proxies.
- **Verification (`e2e/tests/sse-reconnect.spec.ts`)**: Passed in 30.8s across 2 consecutive runs. Simulated a 30s browser network disconnect via `context.setOffline(true)`, approved the pending request server-side as `alice`, re-enabled the network (`setOffline(false)`), and verified `consumer1` on `/my-requests` updated from `pending` to `approved` without refresh. Also verified `/events?lastEventId=0` replays `event: audit_event` with monotonic `id:` and `event: resync` triggers TanStack Query invalidation and refetch.

## Q5: Prioritization & Cuts
- **Implemented & Verified**: Auth + IDOR + role guards (`backend/tests/api.test.ts` tests 1–2), `graph.json` baked into Docker image + seeded (300 nodes, 573 edges), atomic request state machine + 409 conflict payload (`backend/tests/api.test.ts` tests 3–4, `e2e/tests/conflict.spec.ts`), bulk partial failure + per-item day clamping (`backend/tests/api.test.ts` test 5), `DAY_SECONDS` expiry worker + lazy read check (`backend/tests/api.test.ts` test 8), DB-enforced append-only `audit_events` via `imdx_app` role grants + triggers (`backend/tests/api.test.ts` test 6), single-CTE `GET /datasets/:id/impact` (`backend/tests/api.test.ts` test 7: `<= 3` queries), SSE `/events` with `Last-Event-ID` replay + `Cache-Control: no-cache, no-transform` + `X-Accel-Buffering: no` + 15s heartbeat + `ALLOWED_ORIGINS` CORS (`e2e/tests/sse-reconnect.spec.ts`), mobile-first Consumer UI (authenticated Lighthouse mobile on `/datasets`: Performance 100, Accessibility 100, Best Practices 100, SEO 91), Owner optimistic bulk inbox + persistent conflict banner (`e2e/tests/conflict.spec.ts`), Cytoscape 300/1000-node Lineage (`e2e/tests/lineage-perf.spec.ts`), Auditor timeline + CSV export (`backend/src/routes/audit.ts`), and production deploy configs (`render.yaml`, `frontend/vercel.json`).
- **Stand-ins & Free-Tier Caveats**: Render free-tier instances sleep on inactivity (causing cold-start latency on wake) and pause the background `setInterval` expiry worker while asleep; lazy `expireOverdueRequests()` on `GET /requests` and `GET /audit` ensures stale approvals still expire on read. `AI_LOG.md` is intentionally left as a 3-entry template for the human author to fill in.

## Q6: UI/UX Design, Motion, Reduced Motion & Accessibility
- **Design System (`design-system/imdx-console/MASTER.md`)**: Built with `ui-ux-pro-max` (`--variance 2 --motion 5 --density 7`): Minimalism & Swiss Style light theme (`#0F172A` primary, `#0369A1` accent/CTA, `#F8FAFC` background, `#FFFFFF` card, `#E2E8F0` border, `#DC2626` destructive), paired with `Fira Sans` body and `Fira Code` headings/tabular numerals.
- **Motion & Reduced Motion**: CSS transitions animate only `transform` and `opacity` (`120ms` hover/press, `200ms` UI controls, `280ms` panel/drawer; enter `cubic-bezier(0.2, 0, 0, 1)`, exit `cubic-bezier(0.4, 0, 1, 1)`). Route navigation uses `document.startViewTransition` with graceful fallback. `@media (prefers-reduced-motion: reduce)` disables animations/transitions globally and skips `cy.animate` in `LineagePage.tsx`.
- **Accessibility**: All icons are `lucide-react` SVGs (`aria-hidden="true"` when decorative); badges pair color + icon + text; mobile views (`<= 767px`) use stacked cards, `<= 4` bottom-nav items, and `>= 44px` touch targets; native `<dialog>` handles focus trapping/Esc dismissal; `aria-live="polite"` announces SSE updates and bulk-cap limits. Verified with `axe-core` WCAG 2.1 AA across all 7 views (**0 violations**, 0 serious/critical) and authenticated Lighthouse mobile on `/datasets` (**Perf 100, A11y 100, Best Practices 100, SEO 91**).


## Q7: Production Deployment (Render + Vercel)
- **Live URLs**:
  - Frontend (Vercel): `https://imdxtch.vercel.app` (and `https://frontend-rouge-seven-81.vercel.app`)
  - Backend API (Render): `https://imdx-api.onrender.com`
- **Managed PostgreSQL Role Decision (`42501` fix)**:
  - Render's managed PostgreSQL tenant role (`imdx_admin`) does not have `SUPERUSER` privileges, so `ALTER ROLE imdx_app WITH NOSUPERUSER ...` failed with SQLSTATE `42501` on initial deploy.
  - Updated `backend/src/db/migrate.ts`, `backend/src/db/pool.ts`, and `backend/src/services/events.ts` to omit `NOSUPERUSER` in role DDL and fall back cleanly to `DATABASE_URL` (which is already a non-superuser on Render) when `42501` is returned, while `audit_events` `BEFORE UPDATE/DELETE/TRUNCATE` triggers continue enforcing append-only immutability at the database layer.
  - Local Docker Compose still creates and connects as the restricted `imdx_app` role (verified by `backend/tests/api.test.ts` and `backend/tests/security.test.ts`).
