# Recording and posting plan

Written after a full test on 2026-12-08. Nothing here is a claim about accuracy beyond what the evidence column says.

## 1. Pre-flight: what was tested, and what it showed

| Check | Result |
| --- | --- |
| Unit and route tests (`npm run test:sentinel`) | 875 pass, 0 fail, 1 skipped (876 in all) (the live-model test, which needs a real key) |
| Every migration in embedded Postgres (`npm run test:migrations`) | all 9 groups ok |
| Typecheck (`tsc --noEmit`) | clean |
| Production build (`npm run build`) | compiled, 62 pages |
| Production server (`next start`) | every page returned 200; the export, OCR and statement APIs returned 401 with no login |
| Browser checks on a fresh server (`tests/sentinel/e2e`) | 91 of 91 |
| Accessibility (`npm run test:a11y`, axe-core, WCAG 2 A/AA, desktop) | 19 pages, 0 violations after fixes (first run: unlabeled selects, chip ARIA, link-in-text, 2 low-contrast copper text uses). Not a manual screen-reader test |
| Recording path walked in the demo (sign-in, project, Read first, early warnings, What changed, KPIs and rings, Peers and trends, data download) | all steps ok, no page errors; screenshots read by eye |
| The downloaded data workbook, recalculated from scratch in LibreOffice | 56 ratio rows agree with Sentinel's, 24 are "an input is missing" (correct), 0 differ |
| OCR bake-off (`npm run ocr:bench`) | 78.5% to 95.8% exact on made pages; see `docs/ocr.md` for the limits |

Not tested, and why:

- **Lint.** Was broken (the config could not load `eslint-config-next`); fixed on 2026-12-08. `npm run lint` now covers Sentinel's code and is clean (0 errors, 0 warnings) and runs in CI. `npm run lint:all` also covers the older Engage pages, which still have about 110 findings (mostly unescaped quotes and `any`); they are outside Sentinel and untouched.
- **Extraction on real annual reports in this session.** The PDFs are not in the build environment. The committed scorecard (`docs/scorecard/run-2026-11-14`) stands as the last measurement; it was not a held-out test.
- **Anything against your real Supabase, the BSE fetch, the RBI wording, or a real OCR model.** Not reachable from here.
- **The sign-in.** The Supabase project must be restored and `http://localhost:3000/**` added to its redirect URLs (see the earlier answer).

## 2. Which company

| Option | Why it fits | Why it might not | Use it for |
| --- | --- | --- | --- |
| **Alpha Tyres (fictional, `npm run demo`)** | Every feature has data: five years, a qualified opinion, a CARO flip, a new finding, covenants, peers. Safe: nothing about a real firm | Labelled illustrative, so it proves the product, not the accuracy | The feature tour |
| **TCS FY26** | Statement figures matched 23 of 23 typed fields; 8 receivables tables tie out; 10 CARO answers and 68 related-party rows read; one medium finding. Nothing alarming to defend | A quiet company makes a quiet story. Not a held-out test | The real-company proof of reading and sourcing |
| **Infosys FY26** | 22 of 24 matched, and the one wrong figure has a known cause (unbilled revenue is in a note, not on the balance sheet) | | A short "it shows its limits" moment |
| Tech Mahindra | Two high findings, both CARO answers in the auditor's own words | Not independently reviewed. Naming a real firm with a high finding on the strength of an unreviewed reading is the one way this post could do real harm, to that firm and to you | Do not headline until a person has read the pages |
| Wipro | Two high findings: borrowings due within a year | The table reading may be an artefact of how that table is laid out | Same |

**Recommendation:** the fictional company for the tour, TCS for the real proof, Infosys for one honest limit. Hold Tech Mahindra and Wipro until the review in step 3 is done.

## 3. Steps, in order

**A. Get it running on real data (about 30 minutes)**
1. Supabase dashboard: restore the paused project. Authentication, URL Configuration: add `http://localhost:3000/**` to Redirect URLs.
2. In `C:\Users\Admin\Appraisal-writer`: `git pull`, `npm install`, `npm run dev`. Sign in. Open `http://localhost:3000/sentinel/projects` (not the page you land on).
3. Download the TCS and Infosys FY26 annual reports from each company's investor page.
4. New project for each, then Import files for the annual report. Scanned pages: Import, OCR, name the statement pages; every OCR figure is low confidence by design.

**B. Cross-check before anything is recorded (this is the part that makes the post defensible)**
1. Open the filing at the statement pages. For each of the 10 figures below, compare the number on screen with the number on the page: revenue, PBT, PAT, total assets, total equity, total debt, cash, receivables, current assets, current liabilities (current year and prior year). Any mismatch: do not record; send me the page number.
2. On Statements, download **Data for Excel and Power BI**. Open the **Cross-check** sheet: every row should say *agrees* or *not computed*. A *DIFFERS* row is a reason to look at the line, not to trust either number.
3. For each finding you intend to show on screen: open the filing at the page Sentinel names and confirm the quoted words are there, verbatim. A finding you cannot find on its page is cut from the video.
4. Tech Mahindra and Wipro, if you want them: read the CARO clause (xi) page and the borrowings table yourself first. Show them only if the reading holds, and only in the filing's own words.

**C. Record (in this order, about 3 minutes)**
1. Open on the fictional project's *Read first*: "the page to open first, and why" (10 s).
2. Click a finding: the page and the printed words (10 s).
3. *What changed since last year* and *Early warning*: new, changed, not read (15 s).
4. KPIs: tiles, the formula one press away, the balance sheet mix rings (15 s).
5. Cut to TCS: the same views, then the receivables tie-out. Say what was not read as plainly as what was (30 s).
6. Download the Excel workbook, open the Cross-check sheet, show *agrees* (15 s).
7. Close on "it reads the notes nobody reads, and shows its work".

**D. Before posting**
- The banner "illustrative demo data" must be visible whenever the fictional company is on screen. It must not appear on a real company: use the real project, not demo mode, for TCS.
- Say "starting assumption" for any threshold. Say "a reason to read the page", never "a red flag on the company". No accusation words.
- Show filing words only as quotations, with the page.
- One honest line on limits: statement figures were measured on two reports that the fixes were built on; the notes readers have not had an outside review; OCR figures are always for review.
- Do not claim a16z, or any named firm, endorses or relates to it.

## 4. Stop conditions

Do not post if: any figure fails step B1, any shown finding fails B3, the Cross-check sheet shows DIFFERS for a company you show, or the sign-in or import fails on the real project and you are tempted to show demo data as if it were real.
