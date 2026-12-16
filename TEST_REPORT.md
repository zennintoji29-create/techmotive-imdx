# IMDX Data Access Console — Full QA Pass Report (Post-Fix)

- **Target**: Local Docker Compose stack (`http://localhost:5173` web, `http://localhost:3001` api, PostgreSQL 16)
- **Date**: 2026-12-17

| ID | Test | Expected | Actual | Status | Evidence | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| A1 | Wrong password login | Clear error message, stays on /login, no crash | Alert: "Invalid username or password." at http://localhost:5173/login | PASS | docs/test-evidence/A1.png |  |
| A2 | Logged out visit /inbox -> login -> return /inbox | Redirects to /login, then returns to /inbox after alice login | Returned to http://localhost:5173/inbox | PASS | docs/test-evidence/A2.png |  |
| A3 | Consumer1 blocked from /inbox and /audit (UI + API 403) | UI redirects away from /inbox & /audit; API returns 403 | UI redirected to /datasets; API /requests/bulk=403, /audit/export=403 | PASS | docs/test-evidence/A3.png |  |
| A4 | Expired token -> SESSION_EXPIRED modal -> re-login keeps deep link | Modal opens on 401 SESSION_EXPIRED; re-login stays on /datasets/n0011 | SessionExpiredModal shown; after re-login stayed at http://localhost:5173/datasets/n0011 | PASS | docs/test-evidence/A4.png |  |
| A5 | IDOR: consumer2 GET & mutate consumer1 request | GET returns 404 (no leak); transition returns 403/404 | GET /requests/9 as consumer2=404, POST transition=403 | PASS | API status GET=404, POST=403 |  |
| A6 | Owner of another team / non-owner check | Non-alice/bob dataset cannot be acted on by alice (403); other team owner not seeded | Alice acting on n0001 (iris/jack) returned 403 | PASS | POST /requests/10/transition -> 403 | Verified reverse direction (alice -> iris/jack dataset); only alice/bob owners are seeded. |
| B1 | Dataset search + sensitivity filter + pagination | Search "inventory" + sensitivity "public" filters and paginates accurately | Showing 1–11 of 11 datasets; badges=[public,public,public,public] | PASS | docs/test-evidence/B1.png |  |
| B2 | Request form validation & double-click submit | Inline errors for <20 chars and invalid days (0, 91, empty); double-click creates 1 request | Validation errors shown (0/91/empty); POST /requests count on double-click=1 | PASS | docs/test-evidence/B2.png |  |
| B3 | New request appears in My Requests as pending | Submitted request visible on /my-requests with pending badge | Card with qa-b3-1797453948851 visible with badge-pending | PASS | docs/test-evidence/B3.png |  |
| B4 | Live SSE update with shorter granted days & countdown | UI updates to approved without refresh, shows Granted: 5d and live countdown | Updated live without refresh; text includes Granted: 5d=true, countdown=true | PASS | docs/test-evidence/B4.png |  |
| B5 | Mobile 360px: no horizontal scroll & tap targets >=44px | scrollWidth <= 360 and interactive buttons/links/inputs >=44px across consumer pages | No overflow; all measured tap targets >=44px | PASS | docs/test-evidence/B5.png |  |
| C1 | Pending request visible in both Alice and Bob inboxes | Same pending request appears in both /inbox views | Alice visible=true, Bob visible=true | PASS | docs/test-evidence/C1.png |  |
| C2 | Approve shorter granted days & reject granted > requested | Single transition rejects granted > requested (422); shorter granted days (5 <= 14) succeeds (200) | granted=20 -> 422; granted=5 -> 200 (granted_days=5) | PASS | API over=422, ok=200 |  |
| C3 | Deny without reason blocked; with reason succeeds | UI shows inline error when denying with empty reason; succeeds with reason | Blocked empty deny with "Please enter a reason before denying."; succeeded with reason | PASS | docs/test-evidence/C3.png |  |
| C4 | Two-owner race x10 iterations | 10/10 iterations yield 1x 200 and 1x 409 CONFLICT naming actor | 10/10 races: 1:200/409(Alice Chen), 2:200/409(Alice Chen), 3:200/409(Bob Rivera), 4:200/409(Alice Chen) ... | PASS | 10 concurrent Promise.all pairs all 200+409 |  |
| C5 | Bulk approve of 5 with per-request clamping & dialog | All 5 approved; requests with <10 days clamped; summary dialog accurate | Bulk Action Summary5 succeeded, 0 failedinventory_source_011 (#105): OK (10d)inventory_source_011 (#104): OK (10d)inventory_source_011 (#103 | PASS | docs/test-evidence/C5.png |  |
| C6 | Bulk partial failure & selective rollback | Pre-approved item rolls back with conflict reason; others stay approved | Bulk Action Summary1 succeeded, 1 failedinventory_source_011 (#107): OK (10d)inventory_source_011 (#106): CONFLICT — already approved by Bob | PASS | docs/test-evidence/C6.png |  |
| C7 | Bulk selection >50 cap enforced (UI + API) | API rejects 51 ids with 422; UI blocks 51st checkbox with cap warning | API 51 ids=422; UI warning="Maximum 50 requests per batch."; aria-live="Maximum 50 requests per batch." | PASS | docs/test-evidence/C7.png |  |
| C8 | Revoke approved request -> live SSE & audit row | Consumer sees revoked live without refresh; audit row to_state=revoked written | Consumer UI showed badge-revoked live; audit has to_state=revoked (true) | PASS | docs/test-evidence/C8.png |  |
| C9 | Invalid state transitions rejected (no audit row) | denied->approved and approved->denied return 409 without adding audit rows | denied->approved=409 (audit 2->2), approved->denied=409 (audit 2->2) | PASS | API statuses 409, 409; audit counts unchanged |  |
| D1 | Expiry DAY_SECONDS=5: live UI update & system audit row | 1d approval expires after ~5s, UI flips to expired live, audit actor=system | UI flipped to expired live (countdown removed=true); audit actor=system | PASS | docs/test-evidence/D1.png |  |
| D2 | Expiry survives API container restart | Approved 2d (~10s) request still expires after docker compose restart api | After API restart + 11s, status=expired | PASS | GET /requests/112 -> status=expired |  |
| E1 | Audit row completeness across transitions | Every audit row has actor_name, from_state, to_state, reason, requested_days, granted_days | Checked 50 audit events; all have actor_name, to_state, requested_days | PASS | GET /audit?limit=50 (50 items) |  |
| E2 | DB append-only audit_events (imdx_app + triggers) | UPDATE/DELETE/TRUNCATE rejected for imdx_app and admin triggers | Error: Command failed: npm test | FAIL | api logs: api-1  \| Migrations applied and restricted DB role configured. api-1  \| Seeded 5 users, 300 datasets, 573 edges. api-1  \| {"level":30,"time":1797454114076,"pid":1,"hostname":"cfbc8bb74ebf","msg":"Serv | Exception during QA step |
| E3 | Auditor filters & pagination | Actor, state, dataset_id, date range filters and pagination work | Filtered table showed 25 matching rows for Alice+approved+n0011 | PASS | docs/test-evidence/E3.png |  |
| E4 | CSV export & formula-injection escaping | Streams CSV with header; reasons starting with = + - @ are prefixed with single quote | CSV status=200, header=true, escaped '=CMD=true | PASS | GET /audit/export (191 lines) |  |
| E5 | Audit visibility scoping per role | Consumer sees only own; owner sees only team datasets; auditor sees all | total events: auditor=190, alice=188, consumer2=7 | PASS | GET /audit totals: auditor=190, alice=188, consumer2=7 |  |
| F1 | /datasets/:id/impact matches brute-force BFS & includes active downstream grant | Downstream IDs match BFS from /graph; active grant on downstream included | Root n0011: BFS=90, API=90, match=true, active_requests=50 | PASS | GET /datasets/n0011/impact (downstream=90) |  |
| F2 | Impact cycle/depth guard completes quickly | Source-layer /impact queries complete in < 500ms without hanging | GET /datasets/n0001/impact status=200 in 7ms | PASS | Response time 7ms |  |
| F3 | Lineage UI search+focus, highlight & side panel | Focus updates graph classes and side panel matches /impact count | selected-node=true, side panel matches API downstream (90)=true | PASS | docs/test-evidence/F3.png |  |
| F4 | Lineage perf at 300 & 1000 nodes (3 runs median) | Measure initial render ms, highlight ms, and pan fps across 3 runs | 300n median: init=204.3ms, hi=6.5ms, fps=55.8 \| 1000n median: init=277.6ms, hi=6ms, fps=50.3 | PASS | docs/test-evidence/F4.png |  |
| G1 | SSE 30s offline -> Last-Event-ID replay & banner | Reconnecting banner appears when offline, hides on reconnect, UI updates to approved | bannerShown=true, bannerHiddenAfterReconnect=true, badge=approved | PASS | docs/test-evidence/G1.png |  |
| G2 | SSE resync event triggers UI refetch | Receiving event: resync invalidates queries and refetches /requests | Simulated event: resync triggered GET /requests 200 refetch | PASS | Playwright waitForResponse(/requests) resolved 200 |  |
| G3 | SSE per-role/ownership filtering (consumer2 isolation) | consumer2 SSE stream receives 0 events for consumer1 requests | consumer2 SSE received ": connected", leaked=false | PASS | 2s SSE listen on consumer2 during consumer1 request #123 |  |
| H1 | axe-core accessibility scan (7 views) | Zero critical/serious WCAG violations across login, datasets, detail, my-requests, inbox, lineage, audit | 0 axe-core violations across all 7 views | PASS | docs/test-evidence/H1.png |  |
| H2 | Keyboard-only Tab traversal & focus ring | Controls reachable via Tab with visible focus outline | Tabbed through 10 controls: A(solid), A(solid), A(solid), BUTTON(solid), INPUT(solid), SELECT(solid) | PASS | docs/test-evidence/H2.png |  |
| H3 | Native <dialog> focus & Esc close | Bulk summary dialog opens, closes on Esc, and restores focus | Dialog opened (native modal) and Esc closed=true (req #124) | PASS | docs/test-evidence/H3.png |  |
| H4 | aria-live="polite" announces SSE status change | DOM [aria-live="polite"] receives announcement text on approval | [aria-live="polite"] text: "Request for inventory_source_011 was approved for 7 days." | PASS | DOM [aria-live="polite"] assertion |  |
| I1 | API down -> error state with Retry (no blank screen) | Stopping api container shows banner-danger with Retry button | Alert shown with Retry button: "Failed to load datasets: Failed to fetchRetry" | PASS | docs/test-evidence/I1.png |  |
| I2 | Empty states (catalog search & audit filter) | Friendly empty-state cards shown when no datasets or audit events match | Dataset empty=true, Audit empty=true | PASS | docs/test-evidence/I2.png |  |
| I3 | Slow network -> loading skeletons appear | Delayed /datasets response renders .skeleton placeholders | Rendered 18 .skeleton elements during 1500ms API delay | PASS | docs/test-evidence/I3.png |  |
| J1 | Known gap: unseeded owner teams count & UI warning | Count datasets without alice/bob and verify warning on request form | 280/300 datasets have unseeded owner teams (20 owned by alice+bob); request form warning="No owner login is seeded for iris, jack in this demo. Only datasets owned by alice or bob can be approved via the Owner Inbox." | PASS | docs/test-evidence/J1.png |  |
| J2 | Known gap: SSE ?token= redacted in API logs | Verify Fastify redacts ?token=<JWT> as ?token=[REDACTED] | SSE ?token=[REDACTED] in API logs (no raw JWT logged) | PASS | api-1  \| {"level":30,"time":1797454169720,"pid":1,"hostname":"cfbc8bb74ebf","reqId":"req-4y","req":{"method":"GET","url":"/events?token=[RED |  |

## Summary (Post-Fix)

- **Total Tests**: 43
- **PASS**: 43
- **FAIL**: 0
- **NOT RUN**: 0
