# Data handling: what Sentinel does with a company's documents

One page, written from the code as it stands (December 2026). Where something is a fact about the code it names the file; where it depends on a
service the project does not control, it says so. It is a description, not a certification: no outside security review has been done.

## What is stored, and where

| Data | Where | Who can reach it |
|---|---|---|
| Statements, review cycles, investigations, recommendations (the five core tables) | The project's Supabase (Postgres) | The owner, through the app. A signed-in browser can read its own rows and the public reference companies and can write nothing (`supabase/migrations/20261027000000_sentinel_rls.sql`, **not yet applied to the live database**); every save goes through a server route that checks the caller owns the company (`app/sentinel/lib/access.ts`). |
| Holdings, covenants, estimates, transcripts, data requests, filings, annual-report notes | Same database | Closed to the browser (row-level security on, no policy); reached only through server routes that scope each query to the caller. |
| Change history (who changed which figure, from what to what) | `sentinel_statement_changes` | The owner can read it; written by the server. |
| A large annual-report PDF while it is being read | Vercel Blob, in a per-user folder | The upload route refuses a link outside that folder and deletes the file once it has been read (`app/api/sentinel/extract-upload/route.ts`). |
| Request counts per person | `sentinel_rate_hits` (optional migration) or server memory | The server only. |

Reference companies (public, listed-company filings) are shared by design. A private company's rows are never returned to another account:
`npm run test:migrations` builds an empty database from the repository and checks that two accounts cannot read or change each other's rows.

## What leaves the system, and when

Findings from the annual-report notes and the auditor's report come from fixed rules reading the document's text. **No model reads those
notes.** A model (the Anthropic API) is called in exactly three routes:

- `extract`: the text of the pages that look like financial statements, to propose figures for a person to confirm.
- `transcripts`: the text of an earnings-call transcript the person supplied, to list quotable statements, each checked to be verbatim in the call.
- `narrative`: the computed ratios and flags for one company and its peers, to draft a written explanation, which is then checked for figures it cannot trace.

Nothing is sent to a model unless a person presses the button for that route; the scheduled jobs (`cron/digest`, `cron/filings`, `cron/market`) do not call a model.
Market prices and filings are fetched from public sources (BSE's announcements API, NSE's public bhavcopy archive, and Yahoo Finance's public chart endpoint, in
`app/sentinel/lib/market.ts` and `filings.ts`); the requests carry a ticker or scrip code, not any private company data.

**Not verified here:** the model provider's retention, logging and training terms for API traffic. They are set by the provider's current terms
and by whatever agreement the deploying organisation has with it; read them before putting a client's documents through the three routes above.

## Keys and access

- The server uses a Supabase service-role key, which bypasses row-level security. Access control for server routes is therefore the explicit
  ownership check in `loadWorkspaceFor`, which answers 404 for another person's company; it is tested route by route (`tests/sentinel/route-*.test.ts`).
- Keys are environment variables on the host. None is in the repository.
- Sign-in is Supabase Auth; the server identifies the caller from the bearer token on each request.

## What is not done

- No outside penetration test or code audit.
- Row-level security on the five core tables is written and tested but **not yet applied to the live database**; until it is, the server-side
  checks are the only protection for those tables against someone holding the public key.
- No per-organisation teams or maker/checker roles: one account owns a company.
- No data-retention or deletion schedule beyond what the owner deletes (deleting a project removes its periods, investigations and
  recommendations).
- The hosting account was blocked at last check (Vercel: "Account is blocked"), so no public deployment is live.

## If a client asks for more

The honest answer today is: run it on their own Supabase and model account, apply the migrations (the bundle is `npm run migrations:bundle`),
run the two-login check in `docs/sentinel-tech-checklist.md` (C3), and read the model provider's terms. Do not describe the system as certified or audited.
