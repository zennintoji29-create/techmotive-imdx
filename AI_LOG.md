# AI Usage Log

## Incident 1: Incorrect PostgreSQL Permission Assumption

**Area:** Backend / Production Deployment

- **AI contribution:** An AI-assisted migration implementation assumed that the application could modify PostgreSQL role attributes in every environment.
- **What was wrong:** The migration worked locally with Docker PostgreSQL but failed on Render managed PostgreSQL with SQLSTATE `42501`, because the managed database user did not have permission to modify role attributes.
- **How I identified it:** Render deployment logs showed a permission-denied error during database initialization.
- **My correction:** I removed the unsupported role modification and implemented a managed-database fallback using `DATABASE_URL`, while retaining restricted application-role permissions in local Docker.
- **Verification:** TypeScript compilation succeeded, Render `/health` returned `ok`, and all 19 backend tests passed.

## Incident 2: Dark Mode and Accessibility Issues

**Area:** Frontend / Accessibility

- **AI contribution:** AI-assisted styling changes did not account for all theme-dependent table styles and contrast requirements.
- **What was incomplete:** A hardcoded white hover background remained in dark mode. The table header also had a contrast ratio of `4.29:1`, below the WCAG AA requirement of `4.5:1` for normal text.
- **How I identified it:** I noticed the white flash during visual inspection and confirmed contrast violations using axe-core.
- **My correction:** I replaced the hardcoded hover color with `var(--color-muted)` and changed the table header text to `var(--color-fg)`.
- **Verification:** I reran accessibility checks across all nine views and states, resulting in zero reported violations.

## Incident 3: Unsafe SSE Authentication Approach

**Area:** Backend Security / Real-time Updates

- **AI contribution:** An AI-assisted initial SSE implementation used a JWT directly in the EventSource query string.
- **What was unsafe:** Query-string credentials can be exposed through server and proxy access logs.
- **How I identified it:** During security review, I identified the credential exposure risk and also found that offline disconnect recovery was insufficient.
- **My correction:** I replaced direct JWT query authentication with a single-use, 30-second SSE ticket obtained through an authenticated POST endpoint. I also implemented query-parameter log redaction, offline/online listeners and a heartbeat watchdog.
- **Verification:** The Playwright SSE reconnection test passed, including offline recovery, Last-Event-ID replay and resynchronization.

---

## Reflection

These incidents taught me not to treat AI-generated code as automatically production-ready. I learned to verify database permissions against the actual hosting environment, test accessibility instead of relying on visual appearance, and review authentication mechanisms for security risks. I used automated tests, deployment logs and independent validation to identify and correct the issues.
