# Amendment, 15 December 2026 (g): which cases are eligible to count, and a check of the seed's figures

Written after a review of every company in the backtest and the report seed against its own figures and against the protocol. It runs no report and changes no check, severity or definition of "flagged". It records what the review found, so the published rates are read with it.

## 1. Seven cases have no event, and one was very likely published after its event

`PROTOCOL.md` counts a company as a case when it had a dated, public failure (insolvency admission, regulatory supersession, or a SEBI fraud order), and excludes a report published after that date. Amendment (f) added seven seen cases with their event dates "not checked … and left empty": Unitech FY17, Jaypee Infratech FY17, Hindustan Construction Company FY18, Gammon India FY18, GVK Power & Infrastructure FY16, Wockhardt FY14 and Parabolic Drugs FY16. They are counted in the all-cases rate of `runs/2026-12-13-all-37`.

- **Jaypee Infratech FY2016-17** is on RBI's list of 13 June 2017 (amendment (e)), and its 2016-17 annual report came out after that date. Under the protocol it is excluded. Amendment (f) already says it was "very likely published after its insolvency admission".
- **Wockhardt FY2013-14**: no insolvency, supersession or SEBI fraud order is recorded for Wockhardt, and none is known to this review. It does not meet the protocol's definition of a case unless an event and its source are added.
- **HCC, Gammon India, GVK Power and Parabolic Drugs**: each was in debt distress, but no event date or source is recorded, so whether each meets the definition, and whether its report came before the event, is unchecked.
- **Unitech FY2016-17**: the government's takeover of its board (2019-20) would meet the definition, but no date or source is recorded.

The same run's rows, recounted (no report re-run):

| Cases counted | Flagged | 95% interval |
|---|---|---|
| All 21, as published | 14 of 21 (67%) | 45%-83% |
| Without Jaypee FY17 (published after its event) | 14 of 20 (70%) | 48%-85% |
| Without the seven that have no event recorded | 11 of 14 (79%) | 52%-92% |
| **Unseen cases only (the evidence)** | **6 of 7 (86%)** | **49%-97%** |
| Controls flagged (false alarms) | 2 of 16 (13%) | 3%-36% |

The unseen rate, the only one the protocol treats as evidence, is unaffected: all seven seen cases are seen. The all-cases figure moves by twelve points with eligibility, so it should not be quoted without this table. Until each of the seven has an event date and a source in `backtest.json`, it counts for nothing either way.

## 2. Figures in the report seed that contradicted the reports' own other figures

`tests/sentinel/e2e/report-seed.json` (the 33 backtest companies loaded into the demo and, by `npm run seed:reports -- --sql`, into a database) was read by the rules before the fixes of this date. Held to a reviewer's checks (`scripts/audit-report-seed.cjs`, now run by `make-report-seed.cjs` on every new seed):

- **Future Retail, consolidated FY20 and FY21**: revenue, profit and total assets were exactly the standalone figures, and debt was exactly twice the standalone debt (17,525 = 2 x 8,763; 21,659 = 2 x 10,830), which also left debt larger than total liabilities. Both balance sheets had been read and their borrowings added. The two years are removed; Future Retail is compared on standalone figures.
- **Lenders on a Division III balance sheet** (Bajaj Finance, Bajaj Finserv, Aditya Birla Capital, Cholamandalam, Srei; FY20 to FY22): total debt was the "Borrowings (other than debt securities)" line alone, leaving out debt securities, deposits and subordinated liabilities. Left unread (14 figures).
- **Cholamandalam, standalone FY21**: total liabilities read as 7.96 crore against 74,548 crore of assets. Left unread.
- **Alok Industries, consolidated FY16**: debt 8,761 crore, under half the standalone 18,610 crore for the same year. Left unread.
- **Videocon Industries FY2016-17**: a fifteen-month period (the one before ended 31 December 2015). Noted on the row; the trend code already never pairs it with the year before.

Every sector tag in the seed was checked against the company's business and the sectors Sentinel knows; none was wrong. Two are approximations, stated here: IL&FS Transportation Networks is a road developer and operator, tagged `epc` (the nearest sector); Aditya Birla Capital and Bajaj Finserv are holding companies whose consolidated accounts include insurance, tagged `nbfc`.

The reader fixes behind these (lender debt lines; borrowings added on one balance sheet only; a statement's title deciding its basis; liabilities smaller than debt left unread) change what the readers return for statement figures. The notes findings that decide "flagged" read the notes, not these figures, but the lender checks that use total debt may change. **The backtest has not been re-run with them**; the PDFs are not in this repository. A re-run, unedited, should follow.
