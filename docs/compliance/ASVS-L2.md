# OWASP ASVS 4.0.3, Level 2: where Sentinel stands

Status is one of **Met** (the code does it; the evidence column says where), **Partly**, **Not met**, **Platform** (done by Supabase or Vercel, not by Sentinel's code) or **N/A**. Only the requirements a lender's reviewer usually asks about are listed; a full 286-line ASVS sheet can be filled from this on request.

## Summary

- Met: server-side access control on every API route, deny-by-default database rows, maker-checker enforced by the database, hashed share-link tokens, timing-safe cron secret, upload size limits, uploaded files deleted after reading, an alert history the database will not let anyone edit.
- Open, in the order a reviewer will raise them: (1) multi-factor sign-in is not enforced, (2) the Content-Security-Policy still allows inline styles, (3) the session token lives in browser storage, (4) only statement edits and alert steps are logged, not every read or export, (5) no static analysis in CI, (6) rate limits do not cover every route.

## V1 Architecture

| Req | Requirement (short) | Status | Evidence / next step |
|---|---|---|---|
| 1.4.1 | Access control enforced at a trusted server layer | Met | Every route under `app/api/sentinel/` authenticates (`authenticate` in `app/sentinel/lib/server.ts`) and checks the company with `loadWorkspaceFor` (owner writes, reference companies are read-only) or `roleOn` for the alert desk (`app/sentinel/lib/alertsServer.ts`). |
| 1.4.4 | One vetted access-control mechanism | Met | `app/sentinel/lib/access.ts` (`accessLevel`) is the single rule; the database row-level security in `supabase/migrations/20261027000000_sentinel_rls.sql` mirrors it for the tables the browser reads. |
| 1.14.x | Separation of tiers | Platform | Browser on Vercel's CDN, API routes as Vercel Functions, data in Supabase Postgres. The service-role key is only read on the server (`getAdmin`). |

## V2 Authentication

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 2.1.1 | Passwords at least 12 characters | Partly | Set by the Supabase project's auth settings, not the code. Next: set the minimum to 12 and turn on leaked-password protection in Supabase Auth before a bank pilot. |
| 2.2.1 | Anti-automation on sign-in | Platform | Supabase Auth rate-limits sign-in attempts. |
| 2.8 / 4.3.1 | Multi-factor for users with access to sensitive data | Not met | Supabase supports TOTP MFA; Sentinel does not require it yet. Next: require an MFA factor (aal2) in `authenticate` for any lender deployment. |
| 2.10.4 | No secrets in source | Met | Keys come from environment variables only (`SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET`, `RESEND_API_KEY`). None is committed. |

## V3 Session management

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 3.2.x | Session tokens generated and stored safely | Partly | Supabase issues short-lived JWTs; the browser client keeps them in local storage (`app/lib/supabase.ts`, `persistSession`). An injected script could read it; the nonce-based script policy (14.4.3) now blocks injected scripts, and the cookie client would close the rest. Next: move to the cookie-based Supabase SSR client. |
| 3.3.1 | Sign-out invalidates the session | Platform | Supabase `signOut` revokes the refresh token. |
| 3.5.2 | API calls use the token, not cookies | Met | Every `/api/sentinel` call sends `Authorization: Bearer`; there is no cookie session for CSRF to ride on. |

## V4 Access control

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 4.1.1 | Enforced server-side | Met | As 1.4.1. |
| 4.1.3 | Least privilege | Met | A checker sees only the alerts of companies they were named on, nothing else of the company (`companiesFor`, `roleOn`). |
| 4.1.5 | Fail closed | Met | A missing `CRON_SECRET` refuses every cron call (`app/sentinel/lib/cron.ts`). Tables the browser must not read have row-level security on with no policy. |
| 4.2.1 | No direct object reference to others' data | Met | Another person's company, alert or decision answers 404, the same as one that does not exist. Tested in `tests/sentinel/route-*.test.ts` (for example `route-alerts.test.ts`, `route-decisions.test.ts`). |
| 4.3.x | Segregation of duties for sensitive actions | Met | Alert close-out needs two people: the owner proposes, a named checker agrees. The database trigger `sentinel_alerts_guard` refuses a maker checking their own proposal, a revoked checker, a change to a closed alert and a moved due date, even for a direct SQL write. Tested in `scripts/test-migrations.mjs`. |

## V5 Validation and encoding

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 5.1.x | Input validated on the server | Partly | Ids are checked as UUIDs (`isUuid`), alert actions by `parseAction`, indicator lists by `parseIndicatorCsv`, holdings CSV by size and format. Not every older route has been reviewed line by line. |
| 5.3.3 | Output encoded for its context | Met | Pages render through React, which escapes text. No `dangerouslySetInnerHTML` with user text in Sentinel pages. |
| 5.3.x | CSV formula injection | Partly | The alert history export defuses cells that start with `= + - @` (`historyCsv` in `app/sentinel/lib/alerts.ts`, tested). The older statement CSV exports have not been reviewed for this. |
| 5.3.4 | Database queries parameterised | Met | All queries go through the Supabase client (PostgREST), which parameterises. No string-built SQL at run time. |

## V6 Stored cryptography

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 6.2.x | Approved algorithms | Met | Share links (review and data-request) store only a SHA-256 hash of the token (`hashToken`), so a database leak does not leak working links. |
| 6.1.x | Data at rest encrypted | Platform | Supabase and Vercel state that stored data is encrypted at rest. Confirm against each provider's current security documentation before quoting to a lender. |

## V7 Errors and logging

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 7.1.1 | No credentials or session tokens in logs | Partly | Not seen in a search of `console.error` calls in Sentinel routes; no formal review yet. |
| 7.2.x | Security-relevant events logged | Partly | Logged: every statement create, edit and delete with old and new values (`sentinel_statement_changes`), and every alert step (`sentinel_alert_events`, append-only). Not logged: sign-ins (Supabase keeps its own auth log), reads, exports. Next: an access log for exports and reads of a company. |
| 7.3.3 | Logs protected from change | Met for alerts | The alert history table refuses update and delete by trigger. Statement history is protected by row-level security, not by a trigger. |

## V8 Data protection

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 8.1.1 | Sensitive data not cached in shared caches | Met | API responses are per-user (bearer token); the alert export sets `Cache-Control: no-store`. |
| 8.3.x | Data sent to third parties is known | Met | Listed in VENDOR-PACK.md. Annual report text is sent to Anthropic only by the AI features (AI extraction, narrative, transcripts). The rules-based reading of notes, the checks, the alert desk and the digest send nothing out. |
| 8.3.8 | Retention | Partly | Uploaded PDFs are deleted from Blob storage after they are read (`app/sentinel/lib/upload.ts`). Extracted figures and alerts are kept until the owner deletes the company. Next: a stated retention period per lender contract. |

## V9 Communications

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 9.1.x | TLS for all traffic | Platform | Vercel and Supabase serve HTTPS only. Outbound calls (BSE, Resend, Anthropic) are `https://`. |
| 9.1.1 | HSTS | Met | `Strict-Transport-Security` on Sentinel's pages and API (`next.config.ts`). |

## V10 Malicious code and dependencies

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 10.3.2 / 14.2.1 | Dependencies kept current | Met | Dependabot opens update pull requests; CI (`.github/workflows/sentinel.yml`) runs type checks, lint, 1,000+ tests, migration tests and a build on each. |
| 10.1.1 | Code analysis | Not met | No SAST in CI. Next: add CodeQL to the workflow. |

## V11 Business logic

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 11.1.4 | Anti-automation limits | Partly | Shared per-user rate limits in the database (`rateLimitShared`, `supabase/migrations/20261114000000_sentinel_rate_limit.sql`) on 21 of the 37 Sentinel routes, chiefly those that write or call an outside service. The two public link routes (upload, reviewer) use `rateLimitPublic`, which refuses with 503 rather than fall back to a per-instance count when the database cannot answer. Next: cover the read routes too. |
| 11.1.x | Business steps in order | Met | An alert moves open, proposed, then closed or escalated, and nothing else; enforced in the app (`applyAction`) and the database (`sentinel_alerts_guard`). Two people pressing at once cannot both win (`.eq("status", from)` on the update). |

## V12 Files

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 12.1.1 | Size limits | Met | PDF uploads 100MB and PDF only (`app/api/sentinel/extract-upload/route.ts`), OCR 30MB, transcripts 20MB. |
| 12.4.1 | Uploaded files not served from the app's origin | Met | Files go to Vercel Blob with a random suffix, are read by the server, and deleted. |

## V13 API

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 13.1.3 | Every route authenticated | Met | User routes need a bearer token; cron routes need `CRON_SECRET`, compared in constant time; share links need a token whose hash is on file and not expired or revoked. |

## V14 Configuration

| Req | Requirement | Status | Evidence / next step |
|---|---|---|---|
| 14.4.3 | Content-Security-Policy | Met, with inline styles allowed | `middleware.ts` sends a policy with a fresh nonce on every Sentinel page and the two public link pages (`app/sentinel/lib/csp.ts`): scripts run only with that nonce (`'strict-dynamic'`), no plugins, no framing, connections to this origin and the Supabase project only. `style-src` keeps `'unsafe-inline'` because about 1,600 elements set inline styles, which a nonce cannot cover. Styles and fonts may also come from Google Fonts, because the app-wide stylesheet imports them. Tested in `tests/sentinel/csp.test.ts`; a production build was checked to put the nonce on every script tag. |
| 14.4.4 | `X-Content-Type-Options: nosniff` | Met | `next.config.ts`, Sentinel pages and API. |
| 14.4.5 | Referrer policy | Met | `Referrer-Policy: no-referrer`, because share links carry a token in the address. |
| 14.4.7 | Framing denied | Met | `X-Frame-Options: DENY`. |
| 14.3.2 | No debug output in production | Met | Errors return a message, not a stack trace. |
