# How Sentinel is built (for a second pair of hands)

Written so that someone who did not write it can find their way in a morning. Where something is not verified, it says so.

## What it does, in one paragraph

A person imports a company's annual report (PDF, sheet, XBRL, Tally export, or a fetch from BSE). Sentinel reads the statements and the notes with **rules, not a model**, stores the figures with the page they came from, computes ratios and checks, and shows each result with the page and the printed words behind it. A model is called in three routes only: `extract` (it labels figures that are on a text PDF's page; it never supplies one that is not there, and the result is a draft for a person to review), `narrative` (commentary, checked against the stored figures by `narrativeGrounding.ts`) and `transcripts` (earnings-call statements, of which only those whose quote code can find in the transcript are kept).

## The rules that shape every change

These are product rules, not style. Tests enforce most of them.

1. **Computed, not guessed.** A number is either printed in the filing or computed from numbers that are. A row that does not tie (a total that does not add up) is dropped, not shown.
2. **Four states, never three.** *Clean*, *finding*, *not read*, *not applicable*. "Not read" is not clean. A reader that could not recognise a note says so instead of returning an empty list.
3. **A finding carries its page and the words as printed.** Public material quotes only filing words. No accusation words ("fraud", "red flag on the company"); a finding is a reason to read a page.
4. **Thresholds are labelled "starting assumption".** They are defaults in `config.ts` and `health.ts`, not findings of fact.
5. **A blank is never a zero.** Missing figures are `null` all the way to the screen, the CSV and the JSON.
6. **OCR figures are always low confidence** and always marked for review.
7. **Nothing is saved from a read without a person.** The import routes return what they read for a preview; they do not write.

## Layout

```
app/sentinel/            the pages (client components; each is one screen)
app/sentinel/lib/        all the logic. Mostly pure functions, no network, easy to test
app/sentinel/lib/autofill/        reading a file into periods and figures
app/sentinel/lib/autofill/notes/  the note readers: ageing, caro, contingent, maturity, relatedParty, ratios
app/sentinel/lib/viz/    the chart kit (line, columns, donut, peer rank) with a Table twin for each
app/sentinel/lib/excel, pdf, pptx/ the downloadable files
app/sentinel/lib/evaluation/      measuring the readers (scorecards, OCR bench, review sample)
app/api/sentinel/        server routes. Each one authenticates, checks access, then calls lib code
supabase/migrations/     SQL, one file per change (18 files)
scripts/                 command-line tools: scoring, demo, seeding, Tally agent
tests/sentinel/          unit and route tests; tests/sentinel/e2e has the browser checks
docs/                    what was measured, and the limits
```

`app/sentinel/apply_*.py` are three one-off patch scripts from an earlier stage. Nothing references them; they are candidates for deletion.

## How a request flows

1. The page gets the signed-in person's Supabase session (`app/lib/supabase.ts`) and sends the access token as `Authorization: Bearer`.
2. The route (`app/api/sentinel/...`) calls `authenticate`, then `loadWorkspaceFor` (`lib/server.ts`). Who may see which company is one set of rules in `lib/access.ts`: owners read and write, the seeded reference companies are read-only to everyone, and someone else's company answers "not found", so its existence is not disclosed.
3. The route uses the service-role client for the database. **Row-level security is therefore not what protects the routes; `access.ts` is.** Row-level security for the five core tables is a real migration (`20261027000000_sentinel_rls.sql`): read-only from the browser, proven by a two-account test on a database built from the repository. It is **not yet applied to the live database**; the browser no longer writes those tables, so applying it changes nothing the app does.
4. Lib code does the work and the route returns JSON or a file.

Most routes, and every route that calls a model, are rate-limited per person (`rateLimit` in `lib/server.ts`).

## How a filing becomes findings

`readFile.ts` picks the reader by file type. For a PDF: `extraction.ts` finds which pages are the statements (not the contents page that mentions them), reads the unit from those pages, and `autofill/pdf.ts` maps lines to fields by label (`labels.ts`; longer labels win so "Total assets" cannot borrow "Total current assets"). `periods.ts` and `plan.ts` decide which column is which year. `apply.ts` converts units. For a scanned page, `ocr.ts` runs Tesseract with several preprocessing variants and keeps the one Tesseract is most confident in; an optional remote engine is in `ocrRemote.ts` (`docs/ocr.md`).

The auditor's report is read in `annualChecks.ts`. The notes are read in `autofill/notes/*`, one reader per file, combined in `notes/index.ts`, and stored with the year as JSON text in `sentinel_statements.annual_report_notes`.

On top of the stored findings, three views order and compare without deciding anything new: `ews.ts` (the early-warning checklist), `notesChange.ts` (what changed since last year, with absent-vs-not-read handled), and `readingBrief.ts` (which pages to open first, by stated points).

## Ratios and charts

`ratios.ts` holds the pure ratio functions; each returns `null` when an input is missing or the ratio would mislead. `config.ts` lists them (`DERIVED_RATIOS`) with their thresholds. `tidy.ts` turns the same values into the rows behind the Excel, CSV, SQL and JSON exports (`docs/data-api.md`); the workbook's Cross-check sheet recomputes ten ratios with Excel formulas so two routes reach the same number.

Charts are in `lib/viz`: colours and sizes come from `tokens.ts`, never green against red, motion respects the system setting, and every chart has a table view with the same numbers.

## Running it

| Command | What it does |
| --- | --- |
| `npm run demo` | the whole app on port 3100 with a fake database and model and a fictional company; no accounts needed. Sign in at `/demo-signin` |
| `npm run dev` | the real app; needs `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `ANTHROPIC_API_KEY` in `.env.local` |
| `npm run lint` | Sentinel code only (`lint:all` also covers the older Engage pages, which have findings) |
| `npm run test:sentinel` | unit and route tests; `-- --test-name-pattern="text"` runs a subset |
| `npm run test:migrations` | every migration in an embedded Postgres, then the one-paste bundle twice |
| `npm run migrations:bundle` | one SQL file of all migrations, in order, to paste into the Supabase SQL editor |
| browser checks | `npm run test:e2e` starts the fake backend and a dev server, runs `tests/sentinel/e2e/browser.cjs`, restarts the fake (a second run against the same one fails), then runs the accessibility check and the screenshot crawl |
| `npm run score:*`, `ocr:bench`, `review:sample` | the measurement tools behind `docs/scorecard` and `docs/ocr.md` |

CI (`.github/workflows/sentinel.yml`) runs typecheck, lint, the unit tests, the migration tests and a build, and in a second job `npm run test:e2e` (browser checks, accessibility, screenshot crawl).

## Known gaps

- Migrations are applied by hand in the Supabase SQL editor; there is no migration runner in the deploy. `npm run migrations:bundle` joins them into one file to paste (the bundle includes the row-level-security file, so read its header first); the migration tests build an empty database from that bundle twice and check two accounts cannot read or change each other's rows. The five base tables are defined in `20261026000000_sentinel_base_schema.sql`, reconstructed from the application's types and **not yet compared with the live tables**.
- The BSE fetch, the RBI wording and a real OCR model have not been run against the live services.
- Statement figures were measured on two reports the fixes were built on; the notes readers have had no outside review (`docs/scorecard/REVIEWER-GUIDE.md`).
- Sentinel shares a Next.js app, a Supabase project and a sign-in with an older product ("Engage") in `app/`; those pages are not part of Sentinel.
