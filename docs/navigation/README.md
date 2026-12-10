# Sentinel navigation: reachability and click depth

**What this is.** A crawl of the running site (a real browser, Chromium at 1440 by 900, signed in as a seeded user on the fake backend) that starts at **Projects**, follows the links a person could click, and then looks for each of 60 features in a catalogue (`tests/sentinel/e2e/features.json`). A feature counts as reachable only if it was found on screen after clicking the links the crawl recorded. A page you read counts its link clicks; a button or control adds one more click to press it. The crawler is `tests/sentinel/e2e/crawl.cjs`; the raw output is `before.json` and `after.json` here; the pictures are in `before/` and `after/`.

**What it does not show.** It does not show that a button does its job (the browser tests do that: 91 of 91 pass), that the labels make sense to someone new (see the findability test below, which has not been run), or anything on a phone, which was left alone as you asked. The catalogue is my list of features from reading the code; a feature missing from it is missing from the crawl.

## Result

| | Features | Reachable | Furthest from Projects |
|---|---|---|---|
| Before | 54 | 51 | 3 clicks |
| After | 60 | 60 | 3 clicks |

The honest reading: **depth was never the problem.** Every page was already two clicks from Projects, and every control already within three. What was wrong was three features the crawl could not find:

1. **Data as JSON** (the findings API's file download): built, documented, no button anywhere. Now a button on Statements and on the new Export page.
2. **The form that checks a new period on the server** (`/sentinel/data-entry`): no link led to it, and its own comment wrongly said it was in the side nav. Now linked from Edit periods and in the command palette (Ctrl K, "Add a period").
3. **The display-unit switch** was flagged by the first crawl, but that was my catalogue looking for a button where the control is a radio group. It was reachable all along; the catalogue is corrected.

Everything else changed in how it is **grouped and found**, not in how far it is.

## What changed

- **Side nav in the order an analyst works.** Overview, then *Bring in data* (Import files, Edit periods), *Read* (Statements, KPIs, Peers and trends, Results brief), *Decide* (Investigations, Covenants, Reviews), *Export and share* (Export), Settings. Before, the groups were *Data* and *Analysis*, with Investigations and Reviews sitting among the reading pages and no place for exports.
- **Across your book** replaces "Portfolio" as the heading for the five pages that look across companies, in the order a morning goes: Coverage digest, Portfolio, Executive dashboard, Results calendar, Confidence calibration.
- **A new Export page** puts every download for a company in one place: five data files (Excel tables with the Cross-check sheet, facts CSV, findings CSV, SQL, JSON), four reports (statements workbook, KPI pack PDF, board deck PowerPoint, draft earnings note in Word), and the three ways to share a link. The buttons on Statements, KPIs and the Results brief stay where they were.
- **Every nav item says what it is for** (a hover note) and is found by the words people use in the command palette, for example "powerpoint" or "json" finds Export.
- **Restyle, with the existing tokens only.** Each stage heading carries the identity's own gold diamond; the project block is a card with an Oxford-blue edge; links are tighter so more of the nav shows without scrolling. No new colours, fonts or libraries. Desktop only; the phone rules were not touched.
- **A guard against it happening again.** A unit test fails if a page under `app/sentinel` is in no nav and has no named way in.

## Every feature, before and after

Clicks from Projects. "Did not exist" means the page or button is new.

| Feature | Found as | Before | After | Path taken |
|---|---|---|---|---|
| See your companies | shown on the page | 0 | 0 | Projects |
| Browse the reference companies | shown on the page | 0 | 0 | Projects |
| Create a project | button or control | 2 | 2 | Projects > + New project > [Create project] |
| Search or run a command (Ctrl K) | button or control | 1 | 1 | Projects > [Open command palette] |
| Switch display unit (As reported / Cr / Lakh / Mn) | button or control | 1 (the first crawl looked for a button; it is a radio group) | 1 | Projects > [the unit buttons] |
| Health checks | shown on the page | 1 | 1 | Projects > Open Alpha Tyres |
| Read-first brief | shown on the page | 1 | 1 | Projects > Open Alpha Tyres |
| Auditor's report findings | shown on the page | 1 | 1 | Projects > Open Alpha Tyres |
| Notes to the accounts: CARO, ageing, contingent, related parties | shown on the page | 1 | 1 | Projects > Open Alpha Tyres |
| Early warning signals (RBI list) | shown on the page | 1 | 1 | Projects > Open Alpha Tyres |
| What changed since last year | shown on the page | 1 | 1 | Projects > Open Alpha Tyres |
| Operating metrics (add your own) | button or control | 2 | 2 | Projects > Open Alpha Tyres > [Add metric] |
| Financial statements | shown on the page | 2 | 2 | Projects > Open Alpha Tyres > Statements |
| Download income statement as CSV | button or control | 3 | 3 | Projects > Open Alpha Tyres > Statements > [Download CSV] |
| Export formatted Excel workbook | button or control | 3 | 3 | Projects > Open Alpha Tyres > Statements > [Export Excel] |
| Data for Excel and Power BI (with Cross-check sheet) | button or control | 3 | 3 | Projects > Open Alpha Tyres > Statements > [export-data-xlsx] |
| Data as CSV | button or control | 3 | 3 | Projects > Open Alpha Tyres > Statements > [export-data-csv] |
| Findings as CSV | button or control | 3 | 3 | Projects > Open Alpha Tyres > Statements > [export-data-csv-findings] |
| Data as SQL | button or control | 3 | 3 | Projects > Open Alpha Tyres > Statements > [export-data-sql] |
| Data as JSON (findings API) | button or control | not reachable | 3 | Projects > Open Alpha Tyres > Statements > [Data as JSON] |
| Import files: annual report PDF, Excel, trial balance | shown on the page | 2 | 2 | Projects > Coverage digest > Lakh Industries - results filed 2026-10-09 |
| Fetch latest annual report from BSE | button or control | 3 | 3 | Projects > Coverage digest > Lakh Industries - results filed 2026-10-09 > [Fetch the latest annual report] |
| Read a scanned PDF with OCR | shown on the page | 2 | 2 | Projects > Coverage digest > Lakh Industries - results filed 2026-10-09 |
| Ask the company or its CA for figures (upload link) | button or control | 3 | 3 | Projects > Coverage digest > Lakh Industries - results filed 2026-10-09 > [Create upload link] |
| Edit periods | shown on the page | 2 | 2 | Projects > Open Alpha Tyres > Edit periods |
| Add a period (server-checked form) | shown on the page | not reachable | 3 | Projects > Open Alpha Tyres > Edit periods > Use the form that checks the figures on the server |
| Key figures, health, peer standing, trend | shown on the page | 2 | 2 | Projects > Open Alpha Tyres > KPIs |
| Export KPI report as PDF | button or control | 3 | 3 | Projects > Open Alpha Tyres > KPIs > [Export PDF] |
| Export KPI deck as PowerPoint | button or control | 3 | 3 | Projects > Open Alpha Tyres > KPIs > [Export PPTX] |
| See how a figure is worked out | button or control | 3 | 3 | Projects > Open Alpha Tyres > KPIs > [How is Revenue] |
| Trend comparison | shown on the page | 2 | 2 | Projects > Open Alpha Tyres > Peers and trends |
| Peer benchmark | shown on the page | 2 | 2 | Projects > Open Alpha Tyres > Peers and trends |
| Copy or download peer table | button or control | 3 | 3 | Projects > Open Alpha Tyres > Peers and trends > [Copy CSV] |
| Results brief against estimates and peers | shown on the page | 2 | 2 | Projects > Open Alpha Tyres > Results brief |
| Read pasted management commentary | button or control | 3 | 3 | Projects > Open Alpha Tyres > Results brief > [read-transcript] |
| Save analyst estimates | button or control | 3 | 3 | Projects > Open Alpha Tyres > Results brief > [save-estimates] |
| Download draft earnings note (.docx) | button or control | 3 | 3 | Projects > Open Alpha Tyres > Results brief > [download-note] |
| Covenant tests | shown on the page | 2 | 2 | Projects > Coverage digest > Alpha Tyres - Working capital line: covenant breached |
| Add a covenant | button or control | 3 | 3 | Projects > Coverage digest > Alpha Tyres - Working capital line: covenant breached > [Add covenant] |
| Investigation queue | shown on the page | 2 | 2 | Projects > Coverage digest > Alpha Tyres - FY25 |
| Generate draft narrative | button or control | 3 | 3 | Projects > Coverage digest > Alpha Tyres - FY25 > [Generate draft narrative] |
| Discuss a flag; share a review link | button or control | 3 | 3 | Projects > Coverage digest > Alpha Tyres - FY25 > [discussion-toggle] |
| Start a review cycle | button or control | 3 | 3 | Projects > Open Alpha Tyres > Reviews > [Start review] |
| Fetch latest share price | button or control | 3 | 3 | Projects > Portfolio > no price > [fetch-price] |
| Check for new filings | button or control | 3 | 3 | Projects > Portfolio > no price > [check-filings] |
| Convert reporting unit | button or control | 3 | 3 | Projects > Portfolio > no price > [Convert to this unit] |
| Delete project | button or control | 3 | 3 | Projects > Portfolio > no price > [Delete project] |
| Record holdings; weight findings by position | shown on the page | 1 | 1 | Projects > Portfolio |
| Upload a holdings file | shown on the page | 1 | 1 | Projects > Portfolio |
| Coverage digest: what needs attention across the book | shown on the page | 1 | 1 | Projects > Coverage digest |
| Figures requested but not received | shown on the page | 1 | 1 | Projects > Coverage digest |
| Results calendar | shown on the page | 1 | 1 | Projects > Results calendar |
| Confidence calibration and AI cost | shown on the page | 1 | 1 | Projects > Confidence calibration |
| Executive dashboard | shown on the page | 1 | 1 | Projects > Executive dashboard |
| Export and share: every download in one place | shown on the page | did not exist | 2 | Projects > Open Alpha Tyres > Export |
| Data as JSON (from the Export page) | button or control | did not exist | 3 | Projects > Open Alpha Tyres > Export > [export-data-json] |
| KPI pack PDF (from the Export page) | button or control | did not exist | 3 | Projects > Open Alpha Tyres > Export > [export-kpi-pdf] |
| Board deck PowerPoint (from the Export page) | button or control | did not exist | 3 | Projects > Open Alpha Tyres > Export > [export-kpi-pptx] |
| Draft earnings note Word (from the Export page) | button or control | did not exist | 3 | Projects > Open Alpha Tyres > Export > [export-note] |
| Statements workbook (from the Export page) | button or control | did not exist | 3 | Projects > Open Alpha Tyres > Export > [export-statements] |

Screenshots, same pages, before and after: `before/` and `after/` (for example `before/sentinel_projects_id.png` and `after/sentinel_projects_id.png`).

## By address only, on purpose (added 2026-12-10)

These three pages (six features) were taken out of the side menu to keep it short; the pages are intact and work at their address. The crawl lists them as unreachable by link, which is now the intended state, so the "60 of 60" above is no longer true of the current menu: it is 55 of 61 (the forensic memo download, added on the Export page, brought the catalogue to 61; re-crawled 2026-12-10). `docs/forensic-positioning.md` is the reasoning.

| Page | Address | Features |
|---|---|---|
| Results brief | `/sentinel/results` | Results brief against estimates and peers; read pasted management commentary; save analyst estimates; download the draft earnings note |
| Executive dashboard | `/sentinel/executive` | Executive dashboard |
| Confidence calibration | `/sentinel/calibration` | Confidence calibration and AI cost |

In `tests/sentinel/e2e/features.json` these carry `"urlOnly": true`.

## Command-line only, on purpose

These have no button, and should not: they run for a developer or an operator, read local files, or need a secret that must not sit in a browser.

| Command | What it is for | Why it has no button |
|---|---|---|
| `npm run score:extraction`, `score:notes`, `score:confidence` | Score the readers against checked answers | A developer's accuracy check, run on a set of reports |
| `npm run xbrl:check` | Compare the PDF reading with the filing's XBRL | Needs the real filing files; a developer's check |
| `npm run ocr:bench` | Compare OCR engines | Needs an OCR engine and sample scans |
| `npm run review:sample` | Cut a sample of findings for an outside reviewer | Produces a pack for people outside the tool |
| `npm run tally:agent` | Send a trial balance from Tally to an upload link | Runs on the machine that has Tally open |
| `npm run seed:reference` | Load the reference universe | An operator's one-off setup |
| `npm run migrations:bundle`, `test:migrations` | Build and test the database script | An operator runs it in the database |
| `npm run test:sentinel`, `lint` | The tests and the lint | Development |
| Cron routes `/api/sentinel/cron/digest`, `/filings`, `/market` | The scheduled jobs | Called by the scheduler with a secret; the buttons "Check filings now" and "Fetch latest price" on Settings do the same work by hand |
| `/sentinel-review/<token>` | What an outside reviewer sees | Opened only from a link made on purpose |

## Findability test (not run)

**This is the part I cannot do.** It needs two or three people who have never seen Sentinel. Sit each in front of the signed-in site on the reference companies, say nothing about where things are, and ask them to do the eight tasks below. Note, per task: found it or not, the number of clicks, and where they looked first. Do not coach; if they have not found it in two minutes, mark it not found and show them.

1. Find the list of early warning signals for a company.
2. Download the company's data as a file a programmer could read (JSON).
3. Bring in an annual report from a PDF.
4. See what changed since last year.
5. Find out whether a loan covenant is breached.
6. Get the draft earnings note as a Word file.
7. See which holdings carry findings, weighted by position size.
8. Change the figures from crore to lakh.

**What would count as a pass:** each person finds at least seven of the eight within three clicks, and the same task is not missed by everyone. A task most people miss points at a label to change, and the answer belongs here.
