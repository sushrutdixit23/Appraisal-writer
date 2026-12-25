# Amendment, 25 December 2026 (h): event dates, which cases count, and three new lender checks

Sections 1 and 2 were written **before** any report was run with the changes they describe; sections 3 and 4 record what happened next. The definition of "flagged" is unchanged: at least one high finding.

## 1. Event dates and sources for the seven cases that had none

Amendment (g) found seven seen cases with no event recorded. Each was looked up; sources are in `backtest.json` under `event_source`.

| Case | Event | Date | Counted? |
|---|---|---|---|
| Unitech FY2016-17 | Supreme Court replaces the board with government nominees | 20 Jan 2020 | Yes. Over two years after the report |
| GVK Power & Infrastructure FY2015-16 | NCLT Hyderabad admits ICICI Bank's petition | 12 Jul 2024 | Yes, but see below: about eight years after the report |
| Parabolic Drugs FY2015-16 | NCLT Chandigarh admits an insolvency petition | 23 Aug 2018 | Yes |
| Jaypee Infratech FY2016-17 | NCLT Allahabad admits IDBI Bank's petition | 9 Aug 2017 | **No.** The protocol excludes a report published after its event. Confirmed from the report itself: its notice is dated 29 November 2017 and signed by the resolution professional |
| Hindustan Construction Company FY2017-18 | None found. Lenders restructured its debt outside the insolvency code (completed September 2022). The 2018 insolvency was its affiliate Lavasa. The petitions against HCC on IBBI's list from 2019 were withdrawn | - | **No** |
| Gammon India FY2017-18 | None. IBBI's list of tribunal orders has 25 on Gammon India (2017 to April 2024): dismissed, withdrawn, abated or procedural, none an admission, and tribunals were still hearing new petitions in April 2024, which an admission would have stopped | - | **No** |
| Wockhardt FY2013-14 | None found after the report. A winding-up petition was admitted and stayed in March 2011, before it. IBBI lists no order on it | - | **No** |

All but Unitech's were checked on IBBI's own list of tribunal orders on 25 December 2026, which shows the GVK, Parabolic and Jaypee admissions on the dates given. Unitech's is a Supreme Court order, taken from the company's filing with BSE. `scripts/score-notes.ts` now runs these four reports, lists them with the reason, and leaves them out of every rate. That applies the protocol's existing rule; it is not a new one.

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

## 3. The re-run: all 37 reports, nothing changed

Run on 25 December 2026, after sections 1 and 2 were written. Every report was downloaded again from BSE: the 19 up to FY2018-19 at a predictable public address (`bseplus/AnnualReport/<code>/<code><month and year>.pdf`), the 18 later ones as attached to the company's own announcement. Those announcements also give the publication dates now in `backtest.json`; all five of the later cases were published before their events. Where a company filed twice (Sasken, Shriram Transport) the later filing is used.

1. **The same files?** Not always: page counts differ from December's for 10 of the first 19, and the later 18 are the filed versions, which carry the meeting notice. To separate a change of copy from a change of reader, the December code was run on the new downloads first. It gave December's flags on all 37, and the same counts of high and medium findings on 36 (Shriram Transport FY2020-21, a different edition, has 4 medium findings, not 2).
2. **Today's readers against December's code, on the same files: the same flags and counts on all 37.** DHFL FY2017-18 is still missed; its report prints none of the three disclosures.

| Cases counted | Flagged | 95% interval |
|---|---|---|
| **Unseen cases (the evidence)** | **6 of 7 (86%)** | **49%-97%** |
| The 17 that meet the protocol | 13 of 17 (76%) | 53%-90% |
| Controls flagged | 2 of 16 (13%) | 3%-36% |
| Hard controls flagged | 0 of 3 | 0%-56% |

This shows the result can be repeated. It is **not** new evidence: the companies are the same. Output: `runs/2026-12-25-all-37/`.

## 4. The lender checks on real reports

Nine lenders' reports that are **not** in the backtest were read to test the layouts (FY2016-17 to FY2018-19; Bajaj Finance, Shriram Transport and Cholamandalam are controls in other years). The rules in section 2 were not changed.

- **Divergence:** all three reports found with RBI's table were read exactly: Yes Bank FY2016-17 (gross NPAs 7,489.81 reported, 49,256.81 assessed, in million), Axis Bank FY2016-17 (6,087.51 and 15,565.41 crore) and RBL Bank FY2017-18 (208.05 and 547.35). All three are high. ICICI Bank FY2016-17 states its divergence in a sentence, not the table, and is **not read**.
- **Maturity pattern:** the first version silently dropped a borrowings row whose label broke over two lines, and read last year's table as this year's in one report. Both are fixed: a full row that cannot be placed, or a table headed with an earlier year than another in the report, now leaves the note *not read*. Three of the four NBFC tables are read (Bajaj Finance, Mahindra Finance, Cholamandalam); Shriram's is not. Cholamandalam FY2018-19 raises a medium: 34% of what fell due within a month was not covered by what fell in, before cash and bank lines.
- **Net owned fund:** no report with a shortfall was available, so this check is still tested on written examples only.

**Two older faults this uncovered, both fixed.**

1. *The app did not recognise a bank.* The divergence reader was right, but the test for "is this a lender's report?" looked for an NBFC's wording and said no to Axis, ICICI, RBL and Yes Bank FY2016-17, and to DHFL, a housing finance company. None of the lender checks ran for them. A report is now also a lender's when it prints a capital ratio and names the Banking Regulation Act or the National Housing Bank at least eight times. On the 46 reports to hand this adds those five and Bajaj Finserv, a holding company of lenders, and no ordinary company.
2. *Every lender was held to the NBFC's 15% capital minimum.* Once banks were recognised, Axis (14.95%) and ICICI (13.74%) were wrongly called below the minimum. RBI's 2025 capital directions set 9% for a bank (11.5% with the buffer) and 15% for an NBFC; a housing finance company is held to the minimum its own report prints (DHFL's says 12%).

**Fault 1 concerns DHFL, a missed unseen case.** It is still missed after the fix. With fault 2 unfixed it would have shown one medium finding, which was false.
