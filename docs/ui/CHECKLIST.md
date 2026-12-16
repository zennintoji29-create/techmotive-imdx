# UI/UX Pre-Delivery Checklist (`ui-ux-pro-max`)

Verified against `design-system/imdx-console/MASTER.md` and `pro-rules.md` after Phase 6 redesign.

## 1. Process & Design System
- [x] **PASS** — Ran `ui-ux-pro-max` `search.py --design-system --persist -p "IMDX Console" --variance 2 --motion 5 --density 7` + 6 supporting domain/stack searches; `design-system/imdx-console/MASTER.md` is the token source of truth.
- [x] **PASS** — Light-first Minimalism & Swiss Style tokens (`#0F172A` primary, `#0369A1` accent/CTA, `#F8FAFC` background, `#FFFFFF` card, `#E2E8F0` border, `#DC2626` destructive) applied in `frontend/src/index.css`.
- [x] **PASS** — Typography: `Fira Sans` body + `Fira Code` headings/monospace (`font-display: swap` via Google Fonts in `frontend/index.html`) with system fallbacks.

## 2. Visual Quality & Consistency
- [x] **PASS** — No emojis used as UI icons; all icons use `lucide-react` SVG components (`aria-hidden="true"` when decorative).
- [x] **PASS** — Sensitivity and status badges pair color + icon + text label (`frontend/src/components/Badge.tsx`), never relying on color alone.
- [x] **PASS** — `cursor: pointer` on all buttons, links, checkboxes, and interactive rows.
- [x] **PASS** — Tabular numerals (`font-variant-numeric: tabular-nums`) on countdown chips, character counters, and timestamps.
- [x] **PASS** — No generic AI purple-blue gradients, glassmorphism blobs, or layout-shifting hover scales.

## 3. Interaction & Motion
- [x] **PASS** — Transitions use `transform` and `opacity` with `120ms` hover/press, `200ms` small UI, `280ms` panel/drawer, enter `cubic-bezier(0.2, 0, 0, 1)`, exit `cubic-bezier(0.4, 0, 1, 1)`.
- [x] **PASS** — Route navigation uses `document.startViewTransition` with graceful fallback (`Layout.tsx`) and subtle 8px slide+fade.
- [x] **PASS** — `prefers-reduced-motion: reduce` honored globally in `index.css` and in `LineagePage.tsx` (`cy.animate` skipped when reduced motion is active).
- [x] **PASS** — Every async state designed: loading skeletons, empty states, error states with retry, 409 conflict banners, offline/reconnecting SSE banner, and expired-session re-login modal.

## 4. Layout & Responsive Behavior
- [x] **PASS** — Verified at `1440px` desktop and `360px` mobile (`docs/ui/after-datasets-1440.png`, `docs/ui/after-datasets-360.png`, `docs/ui/after-inbox-1440.png`, `docs/ui/after-audit-1440.png`).
- [x] **PASS** — Mobile bottom nav (`<= 4` items), `>= 44px` touch targets, `env(safe-area-inset-bottom)` padding, and stacked mobile dataset cards (`<= 767px`) with zero horizontal scroll.
- [x] **PASS** — Sticky bulk action bar on Owner Inbox (`InboxPage.tsx`) with max-50 counter and per-row clamp preview.

## 5. Accessibility & Performance Verification
- [x] **PASS** — `axe-core` WCAG 2.1 AA scan across all 7 views (`/login`, `/datasets`, `/datasets/:id`, `/my-requests`, `/inbox`, `/lineage`, `/audit`): **0 violations** (0 serious/critical).
- [x] **PASS** — Keyboard-only Tab walkthrough confirmed visible focus rings (`KB_FOCUS_RING_VISIBLE: true`).
- [x] **PASS** — Native `<dialog>` elements (`SessionExpiredModal`, bulk result dialog) provide built-in focus trapping and `Esc` dismissal; `aria-live="polite"` regions announce status changes and bulk cap warnings.
- [x] **PASS** — Authenticated Lighthouse mobile on `/datasets`: **Performance 100, Accessibility 100, Best Practices 100, SEO 91**.
- [x] **PASS** — Cytoscape lineage perf (`e2e/tests/lineage-perf.spec.ts`): 300 nodes = **51.0 fps** (`highlightMs = 7.8 ms`), 1000 nodes = **54.3 fps** (`highlightMs = 7.0 ms`).
