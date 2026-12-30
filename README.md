# Sentinel

**A forensic reader for Indian financial statements. It reads the notes nobody reads, and shows its work.**

**Public page:** [sushrutdixit23.github.io/Appraisal-writer](https://sushrutdixit23.github.io/Appraisal-writer/), a walk through four real reports, including the one Sentinel missed.

Sentinel reads an annual report the way a forensic analyst would: the auditor's statutory answers, the receivables ageing, related-party transactions, contingent liabilities and when borrowings fall due. Each finding comes back with **the page it came from and the words as printed**, and every number is checked in code. A number that cannot be checked is dropped, never repaired. "Not read" is reported separately from "clean".

![Sentinel's notes findings for a project: a high finding on the auditor's fraud answer, quoted with its page, and a list of the notes it could not read](docs/screenshots/findings.jpg)

*The demo company on screen is fictional. The finding below is from a real filing.*

**One real finding.** In Tech Mahindra's FY2025-26 annual report, the auditor's CARO clause (xi)(a) says "no fraud by the Company or on the Company has been noticed or reported during the year". Clause (xi)(b), right under it, says: "A report under sub-section (12) of section 143 of the Companies Act has been filed by us in Form ADT-4 ... However, this has not been considered for our reporting in clause (a) above on the basis of materiality." A reader who stops at (a) sees a clean answer. Sentinel raises it as high, with the page the ADT-4 sentence is printed on (PDF page 438; clause (xi) opens on page 437) and those words. The test that holds it is `tests/sentinel/notes-caro.test.ts`, run against the report's own pages. In the other four FY26 reports it was tested on (TCS, Infosys, Wipro and HCLTech), every CARO answer was the clean one, and Sentinel raised nothing.

> This repository also holds other Zyntask pages. This README covers Sentinel: `app/sentinel/` (screens and logic), `app/api/sentinel/` (server routes), `supabase/migrations/` (database), `tests/sentinel/` (tests), `docs/` (design, evidence, protocols).

> **A personal project.** Sentinel is something I built and am showing as a portfolio piece. It is not a commercial product, and it has not had an outside review of its findings (that is the first item under [What is next](#what-is-next)). Everything below says what was tested and what was not.

### See it in two minutes, with nothing to sign up for

```bash
npm install
npm run demo        # a fictional company, "Alpha Tyres", on a fake backend; no database, key or sign-in
# then open http://localhost:3100/demo-signin
```

Or watch the 30-second silent walk-through, [`docs/media/sentinel-motion.mp4`](docs/media/sentinel-motion.mp4). Every demo screen carries a banner saying the company is fictional.

A designed, send-ready overview is in [`docs/Sentinel-overview.pdf`](docs/Sentinel-overview.pdf) (7 pages, A4).

---

## Contents

1. [Who it is for](#who-it-is-for)
2. [Status at a glance](#status-at-a-glance)
3. [What it does](#what-it-does)
4. [Feature reference](#feature-reference)
5. [The six notes it reads](#the-six-notes-it-reads) (with the CARO clauses and thresholds)
6. [From one company to your book (portfolio)](#from-one-company-to-your-book-portfolio)
7. [How it is different](#how-it-is-different)
8. [Evidence, and its limits](#evidence-and-its-limits)
9. [Screens](#screens)
10. [Brand and design tokens](#brand-and-design-tokens)
11. [Architecture](#architecture)
12. [Running it, testing it](#running-it-testing-it)
13. [Database migrations](#database-migrations)
14. [Documents in this repo](#documents-in-this-repo)
15. [What is next](#what-is-next)

---

## Who it is for

- **First: credit analysts at banks and NBFCs** appraising borrowers. Most borrowers are unlisted, so no database covers them. The borrower or their CA sends the file (PDF, Excel, CSV, XBRL or a trial balance) through an upload link, and the analyst reviews what Sentinel read.
- **Second: equity analysts** who want a forensic layer on companies they already cover, ranked by how much of their book sits under each finding.

**The test for every feature:** does it help someone *find what is wrong in a filing and prove it from the page*? If not, it is a candidate to hide or drop (see [`docs/forensic-positioning.md`](docs/forensic-positioning.md); those are recommendations, nothing has been removed).

## Status at a glance

| Area | State |
|---|---|
| Notes readers (ageing, CARO, ratios, contingent, maturity, related parties) | Built, tested on five real FY26 annual reports |
| Auditor's report checks and Key Audit Matters | Built |
| Portfolio: holdings, weights by position size, weighted digest | Built, tested (unit, route and browser) |
| Covenant tracker, KPIs and forensic scores, peers, results brief, investigations | Built |
| **CMA data workbook for banks** (Forms II to VI: operating statement, balance sheet, current items, MPBF by Tandon methods I and II, funds flow) | Built, tested (unit, route, and recalculated in LibreOffice). Carries only the lines the filed statements give; short-term bank borrowings are a typed input, since filings do not split them out. No projections. |
| Import: text PDF, CSV, Excel, XBRL, scanned PDF (OCR), large-file upload, CA upload link | Built |
| **Annual-report fetch from BSE** | Built, and **run against the live site** on 25 December 2026 from a development machine: TCS's and Bajaj Finance's FY2025-26 reports were found and downloaded (`docs/watcher-check.md`). Not yet run from the hosted app, which BSE may treat differently. |
| **Filing watcher** (BSE announcements) | Built, and **checked against the live feed** on 25 December 2026: five labelling faults were found on 1,449 real announcements and fixed; on 16 further companies the headlines of all 26 risk events raised matched their label (`docs/watcher-check.md`). A rating letter that does not say which way the rating went raises nothing. Not yet run from the hosted app. Results, annual reports and eight risk events (insolvency, default, auditor resignation, late or unapproved results, forensic audit or search, rating cut, pledge, key-person exit), each raised on the alert desk with its clock. Late results and investigations need `supabase/migrations/20261226000000_sentinel_filing_risk_kinds.sql`; until it is run they are reported as not stored and the rest of the batch is kept. |
| **Warnings by year** (three or more annual reports) | Built, tested (unit and browser) on fictional data. A row per check, a column per year; "not there", "not read" and "no report" are three different cells. Not yet looked at by an analyst on a real company's run of reports. It covers the years from the first report on file to the last. |
| **Who it deals with** (named related parties across years and companies) | Built, tested (unit and browser) on fictional data, and tried on real reports: names are read in only 5 of 18 newer reports (FY2020 to FY2025) and 6 of 32 older ones. Where read, 12 of 12 sampled rows were under the right heading. Keeps up to 30 named parties with each report imported from now on; older imports show "names not kept". A name shared with another of your companies is a matching name, not proof of the same party. **Coverage is low on older reports:** of 32 real reports from FY2014 to FY2019, 6 gave names (3 to 17 each), because layouts vary; the rest say none was read. One of the six is Coffee Day FY2019, where it lists Rs 2,226.80 crore lent to Mysore Amalgamated Coffee Estates (Rs 724.63 crore the year before), checked on the page. |
| **Lender disclosures** (RBI divergence, net owned fund, maturity mismatch) | Built, tested, and tried on nine real lenders' reports (FY2017 to FY2019): RBI's divergence table read exactly in all three that print it (Yes Bank, Axis Bank, RBL Bank), and, since a fix made that day, in the app's normal path for banks too; the maturity table read in three of four NBFCs. Net owned fund has been tested on written examples only. A disclosure in prose, or a table printed sideways, is not read (`docs/backtest/AMENDMENT-2026-12-25-h.md`). |
| Accuracy: tie-outs on five real reports | 22 of 22 receivables tables tie to the printed net |
| **Reading brief** ("Read first" on each project) | Built, tested. Orders existing findings by stated points (3 high, 1 medium, +2 new this year, +1 worse) and lists what was not read. Whether the order matches an analyst's judgement is not measured. Breached and tight covenants are included. |
| **Year-on-year change in the notes** | Built, tested (unit and browser). Compares real FY26 reports only against a prior year when one is imported; the real-data test is limited to the layouts of the five FY26 reports. Whether its "changed" matches what a human calls material is not yet measured. |
| **Early-warning-signal checklist** (13 indicators, four statuses, page and quote) | Built, tested. The seven indicators are worded as in Annex II of RBI's 2016 Master Directions on Frauds, the last list RBI published. **That list is no longer in force**: the directions of 31 July 2026 list no indicators and leave each lender to approve its own, so this is a starting template (`docs/rbi-ews-check.md`). Sentinel tests only some of the seven. |
| **Forensic memo, upgraded** | Built, tested (unit and route). Findings in six fixed categories; the size of any printed amount against net worth and profit before tax ("worked out by Sentinel, not a loss estimate"); a covenant headroom table; standalone against consolidated when both are on file (and a blind-spot line when only one is); an optional **lender policy** (JSON of ratio and no-finding rules) that puts "Policy breaches" at the top, where a rule Sentinel could not test is shown as *not tested* and never as met; an optional **MCA charge list** the analyst downloads and loads (open charges, charges created after the balance-sheet date, debt with no open charge; Sentinel does not fetch the register and has not checked the list against it); concern points with the spread of the five reference reports and an "uncalibrated" label; a sign-off block and a "how this memo was made" appendix. The policy and charge rules are the author's reading of what a lender would want: no lender has reviewed them. |
| **Keep / dismiss a finding, with a reason** | Built, tested (unit, route, migration, browser). A dismissal needs a reason and **a second person**: the owner proposes it, and a checker the owner named on the alert desk agrees or sends it back with a note; the person who dismissed it cannot agree with it (the database refuses that too). Until a checker agrees, the finding stands and the memo lists it under "Dismissals waiting for a checker"; once agreed, it is printed under "Dismissed by the analyst" with the checker's note. A dismissal changes no point, count or policy result. Needs `supabase/migrations/20261115000000_sentinel_finding_decisions.sql` and `20261230100000_sentinel_dismissal_checks.sql` run by hand; dismissals made before the second file wait for a checker once it is run. |
| **Evidence view** (the filing's page beside the finding, its quoted figures highlighted) | Built, tested (unit and browser, with pixels checked). The analyst opens the annual report PDF from their own computer; it is drawn in the browser tab with `pdfjs-dist` and is never uploaded or stored. It highlights text that holds a figure the finding quotes, and says plainly when none is found or the file has too few pages. It does not highlight prose, and a scanned PDF with no text layer shows the page with nothing highlighted. The worker file is a copy of the package's in `public/`, checked by a test. |
| **Filing-alert email** | Built, tested with a fake mail sender. Not run against the real mail service. |
| Accuracy: precision and recall of the findings | **Not measured**: needs an outside person to mark the findings. The review pack (a reproducible 100-row sample, an overlap for a second reviewer, an agreement measure, and a recall sheet that lists what Sentinel missed) and a reviewer guide are ready: `docs/scorecard/REVIEWER-GUIDE.md`. The notes card on each project says "not yet measured" for every reader; a result is entered in `app/sentinel/lib/evaluation/measuredAccuracy.ts` only from a marked sheet that `npm run score:notes -- --marked` has read, and only then does the product show a figure. |
| Backtest on known failures against healthy controls | **Run once, 13 Dec 2026, on 37 reports** (`docs/backtest/runs/2026-12-13-all-37/scorecard.md`). Unseen failures flagged before the event: **6 of 7** (95% interval 49%-97%); healthy controls flagged: **2 of 16** (3%-36%). Four of the 21 cases do not meet the protocol (three have no such event, one published its report after it); on the 17 that do, 13 were flagged (76%, 53%-90%): `docs/backtest/AMENDMENT-2026-12-25-h.md`. Small samples, cases chosen by the author with hindsight, and two severity changes made after seeing controls (amendments b and c): it says the idea is worth pursuing, not how accurate a finding is. All 37 were downloaded again and re-run on 25 December: the same flags and the same rates (`docs/backtest/runs/2026-12-25-all-37/`). That shows the result repeats; it is not new evidence. |
| Data checks on the seeded companies | **Built, tested.** Every company's sector is checked against its business and the sectors Sentinel knows (none wrong; two approximations stated). Every seeded period is held to a reviewer's checks (`scripts/audit-report-seed.cjs`, run by `npm run seed:reports`): a consolidated year that copies the standalone one is removed, and a figure that contradicts the report's own other figures is left unread with the reason on the row. The first run removed Future Retail's two consolidated years and left 18 figures unread (lenders' total debt, Cholamandalam's total liabilities, Alok's consolidated debt); see amendment g. On 25 December 2026 all of them were re-read from fresh PDFs: note numbers had been stored as figures for Tata Steel and Coffee Day, and are corrected (`docs/statement-reader-check.md`). |
| Statement figures read from a whole annual report | **Improved on 2026-11-14: TCS 23 of 23 and Infosys 22 of 24 typed figures match** (was 65% and 58%). Not a held-out test: the fixes were developed on these two reports, so other layouts are unproven. |
| Automated tests | 1,296 pass (1 opt-in live-model test skipped; counted on 25 December 2026), plus migration tests (including a fresh-database two-account isolation test and a live-schema comparison file), 96 browser checks and a 19-page accessibility check. Since 2026-12-11 the browser and accessibility checks also run in CI, with screenshots kept as a build artifact |
| Accessibility | axe-core (WCAG 2.0/2.1 A and AA rules) finds no violations on 19 Sentinel pages at desktop width (`npm run test:a11y`, run 2026-12-09; it first found 5 kinds of issue, now fixed). Automated rules catch only part of what a screen-reader user meets; no manual screen-reader or keyboard test has been done. |
| Navigation | 55 of 61 features are reachable from the Projects page in at most three clicks (measured by a crawl, `docs/navigation/README.md`); the menu is ordered by an analyst's route: bring in data, read, decide, export and share, across your book. Six more (the Results brief and its three tools, the Executive dashboard, Confidence calibration) are deliberately left out of the menu to keep it short and work by address only |

## What it does

**The reader (the product)**
- Finds each note in the PDF by content, not by page number or annexure letter, because every company lays them out differently.
- Keeps a row only if it passes an arithmetic check (ageing buckets sum to the total; a printed variance follows from its two figures; maturity buckets sum to the total; related-party columns sum to the total).
- Every finding: severity (high, medium, information), the page, the printed words, and the threshold used. Thresholds are starting assumptions and are labelled as such.
- No model is called to read a filing. The same file gives the same answer every time, at no cost, and the file does not leave the server.

**Around the reader**
- **Import** any way a file arrives: text PDF, CSV, Excel, an exchange XBRL file, scanned PDFs by OCR on the pages you name, a trial balance, large uploads, a link a borrower's CA fills in.
- **Statements**, **Edit periods**, and a source and change history behind every figure.
- **KPIs**: Piotroski F, Altman Z'', Beneish M, accruals ratio (cash-flow method; no cutoff, see `docs/earnings-quality-research.md`), credit ratios (ROE, ROCE, interest cover, net debt/EBITDA, CFO/PAT, DuPont), free cash flow and conversion, capex intensity, tax rate, asset turnover; valuation (P/E, EV/EBITDA, P/B, FCF yield) where a price is on file. Each shows its formula.
- **Business health**: eight checks with their thresholds written out, "no data" instead of a guess.
- **Peers and trends**, with the peer set limited to companies the caller may see.
- **Covenant tracker**: enter a lender's limit once; it is tested against the latest annual figures with the room left.
- **Investigations**: anomaly flags first, then a drafted narrative in which every figure is checked against the data before it is shown. Approve or reject; decisions are remembered.
- **Results brief and calendar** (quarterly engine, estimates and variance, concall commentary read from transcripts with exact quotes), **earnings note** (.docx export), Excel export.
- **Coverage digest**: one ranked list of what needs attention across your companies.

## Feature reference

Everything below exists in the app today. "Verified" means exercised by automated tests; the limits are stated where they matter.

### Getting data in

| Feature | Detail |
|---|---|
| **Text PDF** | The statement pages are read by rules. Every figure comes back with the line and page it was read from; a figure that was worked out (not printed) or read with low confidence is marked "to verify". Periods are identified from the page (FY, quarters, half-years), including prior-year columns. |
| **CSV and Excel** | Two layouts understood: line items down with periods across, or one row per period. Text-encoded files (UTF-8 or Windows-1252) are handled. |
| **XBRL** | An exchange results file (XBRL instance) is read into the same periods and lines as every other source. |
| **Scanned PDFs (OCR)** | Name the pages that hold the statements (at most 25) and they are recognised on the server; every figure comes back marked for review because OCR can misread a digit. |
| **Large files** | Uploaded straight to blob storage with a progress timeline, a timeout and a cancel button, so a 400-page report does not stall the request. |
| **Trial balance** | A trial balance is mapped to statement lines (`autofill/trialBalance.ts`). |
| **CA upload link** | The borrower's accountant gets a private link (no login) and sends the file; it arrives as a *draft* for the analyst to review, never straight into the statements. The link takes one file and runs out after 30 days; the analyst reopens the request to take another (`supabase/migrations/20261214000000_sentinel_request_expiry.sql`, run by hand). An overdue request shows in the digest. |
| **Fetch from BSE** | The newest annual report by BSE scrip code or a pasted bseindia.com address (see above). Run live once from a development machine, not from the hosted app. |
| **Preview before save** | Every file shows each period it holds as *new*, *replaces*, *cannot import* or *skipped*; nothing is saved until ticked, and each row gets the same validation as a typed period (balance-sheet bridge, period checks). |
| **Units** | Crore, lakh, million or as-reported; a file's stated unit is read from the page and converted to the project's unit. The display unit can be switched at any time and ratios are unaffected. |
| **Tally agent** | A script (`npm run tally:agent`) for reading from Tally. Experimental and unverified; flagged for removal in the positioning document. |

### The forensic layer

| Feature | Detail |
|---|---|
| **Notes readers** | Six readers (above), each with its own arithmetic check, a page for every finding, and a statement of which notes were not read. |
| **Early-warning-signal checklist** | A lender's EWS list tested against the latest annual report, one line per indicator with one of four statuses: **hit** (with the page and the printed words or the computed figures), **clear** (the note or figures were read and the signal was absent), **not read** (testable, but not for this company and year, with the reason) and **not readable from filings** (a ROC charge register, a pledge filing, what was left out). Seven indicators are worded as in Annex II of RBI's 2016 Master Directions on Frauds, **checked against the RBI text on rbi.org.in on 8 and 25 December 2026** (`docs/rbi-ews-check.md`). That list is no longer in force: the directions of 31 July 2026 leave each lender's committee to approve its own indicators, so it is a starting template, and the Warning list page lets a lender switch indicators off, reword them and record who approved the list. Six more are Sentinel's own (CARO fraud, default, cash-loss and liabilities clauses, a qualified or adverse opinion, a going-concern uncertainty). Code: `app/sentinel/lib/ews.ts`. |
| **Year-on-year change in the notes** | The latest annual year's notes and auditor's-report findings against the year before, on the same basis: **new** (the note was read last year and the finding was not there), **resolved** (the note is read this year and the finding is gone), **changed** (the figure or severity moved; both figures and pages shown), and **cannot compare** (a note was not read in one of the years, so neither "new" nor "resolved" is claimed). CARO clauses are compared clause by clause (clean to adverse and back, newly read, no longer found) when both years kept those results; an auditor's opinion that moved is stated. Only medium and high findings are compared. Code: `app/sentinel/lib/notesChange.ts`. |
| **Auditor's report checks** | Reads the audit opinion (unmodified, qualified, adverse, disclaimer), emphasis-of-matter and going-concern paragraphs, and the Key Audit Matters, with pages. |
| **Anomaly detectors** | Year-on-year swings, peer-relative outliers (EBITDA and PAT margin), exceptional items, liquidity risk, leverage risk, working-capital stress, and unbilled-revenue growth, against sector thresholds (tyre, technology, FMCG, general). |
| **Transparent confidence** | An investigation's confidence is computed from flag count, corroborating flag types, maximum severity and the size of the peer sample. It is not a number a model guessed. |
| **Forensic scores** | Piotroski F, Altman Z'', Beneish M (threshold -1.78), accruals ratio (a trend to read, with no pass/fail line), each showing its formula and its inputs; "needs figures not on file" instead of a guess. |
| **Peer context** | Rank, percentile, closest peer and industry average on the same period, among companies the caller is allowed to see. Sector-wide pattern detection says when a flag is up across the sector. |

### Analysis an analyst does anyway

| Feature | Detail |
|---|---|
| **Business health** | Eight checks (profitability, liquidity, efficiency, growth, leverage, cash flow, working capital, capital allocation), each with its threshold in the sentence and "no data" where figures are missing. |
| **KPIs and ratios** | Revenue, EBITDA, PAT and margins; ROE, ROCE, interest cover, net debt/EBITDA, CFO/EBITDA, CFO/PAT, DuPont; free cash flow, FCF margin and conversion, capex intensity, effective tax rate, asset turnover; inventory, receivable and payable days and the cash-conversion cycle. |
| **Valuation** | Market cap, EV, P/E, EV/EBITDA, EV/Sales, P/B, FCF yield, EPS and book value per share, only when a price and share count are on file; no valuation is shown rather than a stale one (prices over 7 days old are flagged). |
| **Peers and trends** | Benchmark tables, trend charts, capital structure. Every chart has a table view. |
| **Results brief (quarterly)** | A quarter against the previous quarter, the same quarter last year, the trailing twelve months, and the peers that reported on the **same period end date** (so different fiscal years compare on the same three months). Flags say which line and which threshold. P&L only: quarterly results carry no balance sheet. |
| **Estimates and variance** | Enter or upload what was expected; the brief says beat, in line or miss by line. A typed number is not a street consensus, and the page says so. |
| **Concall commentary** | A transcript is read by a model, and **only statements whose exact quote is found in the transcript by code are kept**; the call is compared with the previous quarter's by topic. Unverified on real calls. |
| **Results calendar** | Which of your listed companies report next, against the statutory deadlines (45 days for a quarter, 60 for the audited year), and what is still to import. |
| **Covenant tracker** | Net debt/EBITDA, debt/equity, interest cover and current ratio against a lender's limit, with the headroom, the next test date, and a flag when under 15% of room is left. A facility agreement may define terms differently from the statements, and the page says so. |
| **Operating metrics** | Attrition, utilisation, headcount and order book entered with the page they were read from; the narrative mentions only the ones recorded. |

### Judgement, review and records

| Feature | Detail |
|---|---|
| **Investigations** | Anomaly flags, then a drafted narrative. **Every figure in the narrative is checked against the data** (a grounding check) and untraced figures are called out. A person approves or rejects; the final text is the human's. |
| **Decision memory** | A flag already answered before is remembered ("we saw this last year and decided X"). |
| **Reviews and comments** | Review cycles, and private links for an outside reviewer to read an investigation and comment without an account; unread comments appear in the digest. |
| **Calibration** | Compares the confidence stated with what reviewers later approved or rejected, once there are decisions to compare. |
| **Source and change history** | The file and page behind every figure, and a record of every edit. |
| **Exports** | Excel (the analyst's format), PDF MIS pack, PowerPoint board deck, and a Word earnings note whose every figure is a computed one. |
| **Digest and watchers** | A ranked list of everything that needs attention (new filings, results due, the auditor's report, the notes, covenants, drafts waiting, reviewer comments, overdue figures, stale data), with an optional webhook. Cron jobs refresh prices and check BSE for new filings on weekdays. |

### Platform

| Feature | Detail |
|---|---|
| **Access** | Your own projects are writable; reference companies (a seeded peer universe) are read-only for everyone; another person's project is invisible and answers as "not found". |
| **Rate limits** | Every expensive route is limited per person per 10 minutes (for example 6 annual-report fetches, 6 OCR runs, 20 narratives, 40 covenant or holdings saves). |
| **Cost visibility** | The tokens and estimated cost of the model calls behind each drafted investigation are stored with it (`generation_usage`). The dollar figure is an estimate: prices drift. |
| **Navigation** | A project-centred sidebar, a command palette (`Ctrl K`) that jumps to any page, project or display unit, a setup checklist on a new project, and a collapsible rail. |

## The six notes it reads

| Note | What it checks | Kept honest by |
|---|---|---|
| Receivables ageing | Share over a year past due; share credit-impaired | Gross less allowance tied to the net printed on the page (22/22 tables tie) |
| Auditor's CARO answers | Clauses on assets, loans, statutory dues, fraud, going concern, group companies | Negation-aware: a clean "no fraud noticed" is not raised; adverse wording is quoted word for word |
| Related-party transactions | Loans, deposits, guarantees; revenue and purchases against the company's own | A row is kept only if its party columns add to its total |
| Contingent liabilities | Prose and table forms, size against net worth, change on last year | Capital commitments excluded; implausible bases leave the finding unranked |
| When borrowings fall due | Share of borrowings due inside a year | Buckets must add to the printed total; materiality against the liabilities in the table |
| Ratios the company discloses | The Schedule III ratio table, cross-checked with Sentinel's own computation | A printed variance must follow from its two figures |

Code: `app/sentinel/lib/autofill/notes/` (one file per reader), `annualChecks.ts` (auditor's report), `pdf.ts` (the statement reader). Findings are stored with the year (`annual_report_notes`) and shown on the project Overview, in the digest, and in the narrative context.

### The CARO clauses read

| Clause | Subject | Severity if not clean |
|---|---|---|
| (i) | Title deeds of immovable property | medium |
| (ii) | Inventory and working-capital limits | medium |
| (vii) | Statutory dues | high |
| (viii) | Unrecorded income | medium |
| (ix) | Default on borrowings | high |
| (xi) | Fraud, including section 143(12) reports filed in Form ADT-4 | high |
| (xvii) | Cash losses | high |
| (xix) | Ability to meet liabilities within a year | high |
| (xx) | Unspent CSR | medium |
| (xxi) | In a consolidated report, group-company qualifications (the entity table is parsed) | high |

The annexure is found by its content (a clause (i) about property, plant and equipment with "full particulars"), not by its letter. Clause text that says "no" or "not" earlier in the same sentence cancels an adverse match, so a clean "no fraud noticed" is not raised.

### Thresholds (starting assumptions, not calibrated)

Every threshold is labelled as a starting assumption wherever it appears, and none has been tuned against outcomes (that is what the backtest is for).

| Reader | Medium | High |
|---|---|---|
| Receivables over a year past due | 5% of gross | 15% of gross |
| Receivables marked credit-impaired | 3% of gross | |
| Borrowings due within a year | 50% | 90% (only if the borrowing is at least 5% of the liabilities listed in the table; otherwise information) |
| Related-party loans, deposits and guarantees | 5% of net worth | 15% of net worth |
| Related-party revenue or purchases | 25% of the company's own | 50% |
| Contingent liability | 10% of net worth | 25% of net worth |
| A disclosed ratio moving | 25% or more year on year | |
| Covenant headroom | under 15% is "tight" | breached |
| Portfolio concern points | 1 per medium finding | 3 per high, capped at 9 per company |

Guards against a misread base: a related-party share above 150% of the company figure, or a contingent liability above 300% of net worth, is shown **unranked** (information) rather than as an alarm, because the company figure it was divided by is probably misread (the statement reader is weakest on full reports).

## From one company to your book (portfolio)

- A **private holdings list**: quantity and average cost per company, added by hand or from a broker CSV (Symbol, Company or BSE code; Quantity; Average cost or Invested value). Rows are matched by BSE code, then ticker, then company name, preferring the person's own project over a reference copy. A row that matches nothing, or two of the person's own projects, is returned with the reason, never guessed.
- **Weights by position size**: market value when every holding has a price, otherwise cost, otherwise equal. The page says which, because mixing priced and unpriced positions would put them on different scales.
- **Concern = weight x findings** (3 points per high, 1 per medium, capped at 9) from the notes of the latest annual report, the auditor's report and covenants. It orders the reading; it is not a measure of risk.
- **Blind spots are stated**: the share of the book with no annual report read, and the share whose next annual report should be out, are shown next to the share under a high finding.
- The **digest opens with "Your book under a finding"**, a re-ranking of findings already counted elsewhere (so it is not double-counted).
- Code: `app/sentinel/lib/portfolio.ts`, `app/sentinel/portfolio/page.tsx`, `app/api/sentinel/holdings/route.ts`, migration `20261113000000_sentinel_holdings.sql`.

**Annual-report fetch from BSE** (Import page): finds the newest annual-report announcement for the company's BSE scrip code, or takes a pasted bseindia.com address, downloads the file and reads it like an upload. Only bseindia.com is fetched, redirects must stay on BSE, files over 60 MB are refused, and the download must start with `%PDF-`. Nothing is saved until the preview is confirmed. Run against the live site once, not from the hosted app (`docs/watcher-check.md`); every failure names the step that failed. Code: `app/sentinel/lib/bseReport.ts`, `app/api/sentinel/annual-report/route.ts`.

## How it is different

| | Reading by hand | Databases and screeners | General AI over a PDF | **Sentinel** |
|---|---|---|---|---|
| Where the answer comes from | Attention and time | Structured headline fields, typically | A language model's reading | **Rules and arithmetic on the page** |
| Cites the page and printed words | If written down | Rarely for notes | Can misquote or mis-cite | **Every finding** |
| Says what it could not read | No record of skips | Silent gaps | Fluent even when wrong | **"Not read" is separate from "clean"** |
| Same file, same answer | Varies | Yes | Varies run to run | **Yes: no model in the reading** |
| Checks its own numbers | If time allows | Source-dependent | Not by construction | **Rows that do not add up are dropped** |
| Works on unlisted borrowers | Yes, slowly | Only what is in the database | Yes | **Yes: upload, or a link the CA fills in** |
| Weighs findings by your position | In the analyst's head | Screens, not findings | No | **Weight x severity, basis stated** |

The middle columns describe the usual shape of each approach, not any one product. What Sentinel deliberately does *not* try to be: a valuation tool, a price feed, a deck generator, a management dashboard.

## Evidence, and its limits

Run on 2026-10-30 over five published FY26 annual reports. Full tables: [`docs/scorecard/run-2026-10-30/scorecard.md`](docs/scorecard/run-2026-10-30/scorecard.md). A zero means *not read*, not *clean*.

| Report | Pages | Ageing | Ratios | CARO | Contingent | Borrowings due | Related parties | High | Medium |
|---|---|---|---|---|---|---|---|---|---|
| TCS | 360 | 8 | 10 | 10 | 3 | 0 | 68 | 0 | 1 |
| Infosys | 383 | 2 | 9 | 9 | 2 | 10 | 0 | 0 | 0 |
| HCLTech | 462 | 4 | 27 | 10 | 1 | 0 | 0 | 0 | 0 |
| Wipro | 548 | 4 | 14 | 9 | 3 | 52 | 0 | 2 | 1 |
| Tech Mahindra | 683 | 4 | 10 | 10 | 10 | 18 | 68 | 2 | 3 |

Reading the notes of a loaded report takes 0.3-0.5 s.

**What these results do not show**
- **Precision**: nobody outside the project has marked the findings against the PDFs. A reviewer guide and a review pack are ready (`docs/scorecard/REVIEWER-GUIDE.md`; `npm run review:sample -- <items.csv>` draws a reproducible stratified 100-row sample and a 30-row overlap for a second reviewer; `--agreement` measures how far two reviewers agree). `npm run score:notes -- --marked <sheet>` then computes precision per reader with a 95% interval.
- **Recall**: nobody has listed everything that should have been found.
- **The backtest**: pre-registered (`docs/backtest/PROTOCOL.md`), extended by dated amendments, and run on 37 reports on 13 December 2026, then again on fresh copies on 25 December with the same result. Only the unseen cases are evidence: 6 of 7 flagged before the event, with 2 of 16 healthy controls flagged. Amendment h (`docs/backtest/AMENDMENT-2026-12-25-h.md`) dates and sources the seven cases that had no event, and leaves out the four that do not meet the protocol.
- **Other reports**: the five were chosen by the author. For a lender's report, capital adequacy, gross and net NPA (or Stage 3) ratios, provision cover, the commercial-paper share of borrowings, and moratorium, standstill and unhedged-borrowing text are read (`autofill/notes/nbfc.ts`, `nbfcCover.ts`), but none of these five is a lender. ALM maturity buckets, net owned fund and RBI divergence have readers, tried on nine real lenders' reports.
- Wipro's "100% of borrowings due within a year" says nothing about its cash; the finding sends the reader to the liquidity discussion.

**How anyone can check it**: open any cited page in the filing and read the words; rerun `npm run score:notes -- <folder of PDFs>`; have an outside person mark `items.csv`.

## Screens

Screenshots were retaken on 2026-12-09 from the real app, in the current layout, running on seeded demo data (a fictional company, "Alpha Tyres"); the wording of the findings mirrors ones the reader raised on real reports.

| | |
|---|---|
| ![Project overview header](docs/screenshots/overview-top.jpg) | Project Overview: the headline figures and health. |
| ![Auditor's report and notes findings](docs/screenshots/findings.jpg) | Findings with their pages, and a statement of which notes were not read. |
| ![Portfolio](docs/screenshots/portfolio.jpg) | Portfolio weighted by position size, with blind spots stated. |
| ![Digest: your book under a finding](docs/screenshots/digest-exposures.jpg) | The digest opens with the book under a finding. |
| ![Digest: from the notes](docs/screenshots/digest-notes.jpg) | The digest's notes section. |
| ![Business health](docs/screenshots/health.jpg) | Eight health checks with thresholds. |
| ![Covenants](docs/screenshots/covenants.jpg) | Covenant tracker: one breached, one tight. |
| ![Fetch from BSE](docs/screenshots/import-bse.jpg) | The BSE fetch card, which says what has and has not been checked. |

Main routes: `/sentinel/projects` (all projects), `/sentinel/projects/[id]` (overview), `.../import`, `.../settings`, `/sentinel/statements`, `/sentinel/kpi`, `/sentinel/analysis`, `/sentinel/results`, `/sentinel/covenants`, `/sentinel/reviews`, `/sentinel/portfolio`, `/sentinel/digest`, `/sentinel/calendar`, `/sentinel/executive`, `/sentinel/calibration`.

## Brand and design tokens

The interface is an "academic press" look: warm paper, oxford navy, restrained gold, serif display type. Defined in `app/sentinel/lib/theme.ts`.

| Token | Value | Use |
|---|---|---|
| paper (`background`) | `#F5F0E4` | page |
| surface (`card`) | `#FBF8F1` | cards, quotes |
| ink | `#1D1B16` | text |
| muted (`inkSoft`) | `#585245` | secondary text |
| sidebar | `#ECE4D2` | navigation rail |
| oxford (`accent`) | `#002147` | wordmark, headings, primary buttons |
| oxford-2 (`accentStrong`) | `#0B3566` | hover |
| oxford wash (`accentSoft`) | `#E3E8EF` | highlighted rows |
| rule | `#D2C9B2` | borders |
| gold | `#A67C1F` | decoration only (markers, focus) |
| green | `#25593A` | healthy, approved |
| ochre | `#7A5200` | watch, caution |
| concern | `#A14A1E` | between watch and critical |
| oxblood | `#7A1E2C` | critical, rejected |

Type: **Cormorant Garamond** (display, wordmark, big figures), **Source Serif 4** (body prose), **Source Sans 3** (interface). Lining, tabular numerals everywhere so ledger columns align.

Voice: plain, specific, and honest about limits. "Not read" is never dressed up as "clean". Thresholds are called starting assumptions.

## Architecture

- **Stack**: Next.js 15 (App Router) and React 19, TypeScript, Supabase (Postgres, auth), Vercel (hosting, Blob for large uploads, cron), Anthropic API (investigation narratives, transcript reading, optional extraction; **never the notes readers**).
- **Server routes** in `app/api/sentinel/`: `annual-report`, `autofill`, `comments`, `covenants`, `cron`, `estimates`, `export`, `extract`, `extract-upload`, `filings`, `holdings`, `market`, `metrics`, `narrative`, `ocr`, `requests`, `review`, `review-links`, `statement`, `submit`, `transcripts`, `workspace`.
- **Privacy model**: sensitive tables (holdings, covenants, data requests, filings, notes) have row-level security enabled with **no policy**, so they are closed to the browser and reached only through server routes using the service role, which scope every query to the caller. Reference companies are read-only for everyone.
- **Optional columns, hand-run migrations**: new columns are optional and routes degrade gracefully (and say what to run) when a migration has not been applied.
### Data model

Tables (all in the `public` schema, prefixed `sentinel_`): `workspaces` (a project: company, sector, unit, basis, BSE code and ticker, price), `statements` (one row per period and basis, with optional text columns for key audit matters, the auditor's-report checks and the notes findings), `investigations`, `recommendations`, `review_cycles`, `operating_metrics`, `estimates`, `transcripts`, `data_requests` and `ingest_drafts` (the CA link), `filings`, `comments` and `review_links`, `covenants`, `holdings`, `field_sources` and `statement_changes` (the audit trail). Model usage is a column on `investigations`, not a table.

- **Cron** (`vercel.json`): market prices (weekdays), filing watcher (weekdays), digest (weekdays). Protected by `CRON_SECRET`.
- **Environment variables** (names only): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, and optionally `DIGEST_WEBHOOK_URL`, `SENTINEL_UPLOAD_LINK`, and, for filing-alert emails, both `RESEND_API_KEY` and `SENTINEL_ALERT_FROM` (a sender address verified with Resend; with either missing no email is sent and the digest still lists the filings).
- **Next.js here has breaking changes** from older versions: read the relevant guide in `node_modules/next/dist/docs/` before changing framework-level code (see `AGENTS.md`).

## Running it, testing it

```bash
npm install
npm run dev                  # http://localhost:3000/sentinel/projects
npm run demo                 # no Supabase, no sign-in: fictional data, open http://localhost:3100/demo-signin
npm run ocr:bench            # score OCR variants on pages with known figures (see docs/ocr.md)
# check a PDF reading against the company's own XBRL file: npm run xbrl:check (see docs/xbrl-check.md)
# how the code is organised and the rules every change keeps: docs/architecture.md
# a company's figures, ratios and findings as JSON, CSV, SQL or Excel: see docs/data-api.md

npm run test:sentinel        # unit and route tests against a fake Supabase and fake model
npm run test:migrations      # every migration, in embedded Postgres
npm run score:notes -- <folder of annual-report PDFs>   # the accuracy scorecard
npm run build
```

Browser checks (Playwright, 91 checks against a seeded fake backend), the accessibility check and a screenshot crawl run with one command, `npm run test:e2e` (first time: `npx playwright install chromium`). CI (`.github/workflows/sentinel.yml`) runs typecheck, lint, unit and route tests, migrations and the build, and in a second job the browser, accessibility and crawl checks, keeping the screenshots as a download on the run, on every push to `main` and every pull request.

## Database migrations

All in `supabase/migrations/`, run by hand in the Supabase SQL editor, safe to run twice. `npm run migrations:bundle` joins them into one paste.

- `20261026000000_sentinel_base_schema.sql`: the five core tables, so an empty database can be built from this repository. Reconstructed from the application's types; **not yet compared with the live tables** (run `supabase/compare-live-schema.sql` in the SQL editor to compare them: read-only, lists every missing, differing or extra column), and does nothing where they already exist.
- `20261027000000_sentinel_rls.sql`: row-level security on those five tables, **read-only from the browser** (the app saves through server routes). Proven by a two-account test on a database built from the repository (`npm run test:migrations`); **not yet applied to the live database**, which needs the two-login check in `docs/sentinel-tech-checklist.md` (C3) first.

- `20261114000000_sentinel_rate_limit.sql`: a request ceiling shared by every server instance (a small table and one function). Optional: without it the app counts requests per instance, as before. **Not yet applied to the live database.**

The latest two feature migrations are not yet applied unless you have run them:

- `20261112000000_sentinel_annual_report_notes.sql`: stores the notes findings with each year.
- `20261113000000_sentinel_holdings.sql`: the private holdings list.

## Documents in this repo

| File | What it is |
|---|---|
| `docs/Sentinel-overview.pdf` | Designed 7-page overview, ready to send |
| `docs/forensic-positioning.md` | Positioning, keep / hide / drop verdicts per feature, the portfolio answer, the build order |
| `docs/scorecard/` | The repeatable accuracy scorecard, its README, ground truth, first run, and `REVIEWER-GUIDE.md` for the outside check |
| `docs/statement-reader-check.md` | Five faults in reading statement figures, found on 46 real reports, and which reference companies they affected |
| `docs/watcher-check.md` | The filing watcher and the annual-report fetch against the live BSE feed: what was wrong, what was fixed, what it cannot see |
| `docs/backtest/` | The pre-registered backtest protocol and case list, and a dated amendment (`EXPANSION.md`) that sorts the research report's 14 cases by what can be tested |
| `docs/data-handling.md` | One page on what is stored, what reaches a model and when, and what has not been audited |
| `docs/sentinel-audit.md`, `sentinel-ground-truth.md`, `sentinel-tech-checklist.md`, `sentinel-ux.md`, `sentinel-viz.md` | Earlier audits, ground truth, technical checklist, UX and visualisation notes |

## What is next

Ranked from a research report on analyst workflows and Indian failures (*Sentinel: Analyst Workflow Research and a Ranked Roadmap*), whose own first recommendation is **validation before features**.

**Needs you, or someone outside the project**
1. ~~Confirm no later bank circular has replaced RBI's 2015 EWS list~~ **settled 25 December 2026: it has.** See `docs/rbi-ews-check.md`. A lender would load its own approved list on the alert desk.
2. **Outside review of the findings** (`docs/scorecard/REVIEWER-GUIDE.md`): the single biggest credibility gap.
3. **Run Fetch from BSE once from the hosted app**, and report what it says: it works from a development machine.
4. **The backtest PDFs** for the cases that can be tested (`docs/backtest/EXPANSION.md`).

**Build, in the report's order**
5. ~~Auditor, Reg 30, rating-action and pledge watcher~~ **built** and checked against the live feed; still to be run from the hosted app.
6. ~~Multi-year comparison of the notes~~ and ~~a flag timeline across three or more years~~ **built**. Still to do: checking what it calls "changed" against what outside reviewers call material.
7. **MCA module**: charges against disclosed borrowings, director changes, late filings (needs a paid data source).
8. ~~CAM section generator~~ **built** as the **credit appraisal note** (Word, Export page): a standard memo layout from public sources (not any one bank's template), filled from filed figures, facilities, stock and bank data, covenants, alerts and an optional MCA charge list, with the turnover and second-method working capital tables. Proposed limits, mitigants and the recommendation are left blank for the officer. (The CMA data workbook is **built**, from filed figures only; projections are not.)
9. ~~Related-party graph across years and entities~~ **built** (named parties only), and the consolidated-versus-standalone check is built.
10. ~~NBFC counterparty notes (RBI divergence, net owned fund, ALM buckets)~~ **built** and tried on nine real reports.

GST and bank-statement reconciliation: integrate with an existing vendor rather than build. Statement extraction on full annual reports was fixed on the two reports with typed truth (see the status table); it still needs testing on unseen layouts.
