# Amendment, 25 December 2026 (h): event dates, which cases count, and three new lender checks

Written **before** any report is run with the changes it describes. The definition of "flagged" is unchanged: at least one high finding.

## 1. Event dates and sources for the seven cases that had none

Amendment (g) found seven seen cases with no event recorded. Each was looked up; sources are in `backtest.json` under `event_source`.

| Case | Event | Date | Counted? |
|---|---|---|---|
| Unitech FY2016-17 | Supreme Court replaces the board with government nominees | 20 Jan 2020 | Yes. Over two years after the report |
| GVK Power & Infrastructure FY2015-16 | NCLT Hyderabad admits ICICI Bank's petition | 12 Jul 2024 | Yes, but see below: about eight years after the report |
| Parabolic Drugs FY2015-16 | NCLT Chandigarh admits an insolvency petition | 23 Aug 2018 | Yes |
| Jaypee Infratech FY2016-17 | NCLT Allahabad admits IDBI Bank's petition | 9 Aug 2017 | **No.** The protocol excludes a report published after its event. The report's own date has not been confirmed from the filing |
| Hindustan Construction Company FY2017-18 | None found. Lenders restructured its debt outside the insolvency code (completed September 2022). The 2018 insolvency was its affiliate Lavasa | - | **No** |
| Gammon India FY2017-18 | None confirmed. Creditor petitions from 2018 exist; no admission was found, and IBBI's own record could not be opened from here | - | **No**, until a record shows one |
| Wockhardt FY2013-14 | None found after the report. A winding-up petition was admitted and stayed in March 2011, before it | - | **No** |

The dates come from tribunal and regulator records and press reports found by search, not from reading each order in full. `scripts/score-notes.ts` now runs these four reports, lists them with the reason, and leaves them out of every rate. That applies the protocol's existing rule; it is not a new one.

**A weakness this exposes.** The protocol tests a control for 24 months after its report, but sets no limit for a case. GVK FY2015-16 would pass as a control by the 24-month rule: nothing happened to it for eight years. Counting its flag as a catch is generous. The rule is not changed after the fact; the figures are given both ways.

The published run of 13 December, recounted (no report re-run):

| Cases counted | Flagged | 95% interval |
|---|---|---|
| All 21, as published | 14 of 21 (67%) | 45%-83% |
| **The 17 that meet the protocol** | **13 of 17 (76%)** | **53%-90%** |
| Those with the event within 24 months (without GVK and Unitech) | 11 of 15 (73%) | 48%-89% |
| **Unseen cases only (the evidence)** | **6 of 7 (86%)** | **49%-97%** |
| Controls flagged | 2 of 16 (13%) | 3%-36% |

The case flagged and now left out is HCC. The three missed and left out are Gammon, Jaypee and Wockhardt. Leaving them out raises the all-cases rate, which is one more reason to quote only the unseen one.

## 2. Three lender checks, fixed here before they are run

In `app/sentinel/lib/autofill/notes/lenderDisclosures.ts`, for a lender's own report only.

| Check | Rule | Severity |
|---|---|---|
| `lender_divergence` | The RBI's assessed gross NPAs against those reported. The table must add up as read | High at 25% or more, or when the adjusted profit is a loss. Medium from 5%, the RBI's own line for disclosure |
| `lender_owned_fund` | A statement that net owned fund is negative, eroded or below the minimum | High |
| `lender_alm_month`, `lender_alm_year` | What falls due out against what falls due in, from the maturity-pattern note: more than 20% short within a month, or 10% within a year | Medium only, so neither can flag a report |

**A warning for whoever reads the next run.** The author knew when writing these that DHFL FY2017-18, an unseen case and a lender, had been missed. If a new check flags it, that is a catch by a rule written after the miss. It must be reported apart and **not** counted as an unseen catch.

## 3. What a re-run needs

The 37 PDFs. They are not in the repository. A re-run also picks up the statement-reader fixes of amendment (g). Until then the run of 13 December 2026 stands as the last one, made with the older readers.
