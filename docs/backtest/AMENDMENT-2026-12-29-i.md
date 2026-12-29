# Amendment (i), 29 December 2026: early signs, counted apart from what the report admits

**Written before any report was run with these rules.** It adds a second measure. It changes nothing in `PROTOCOL.md` or the earlier amendments: the definition of "flagged" and every rate already published stand.

## Why

Of the 13 cases flagged so far, most were flagged by a sentence in which the report itself says the company has already stopped paying: the auditor's CARO answer on default on borrowings, an unpaid statutory dues answer, or a modified audit opinion. That is worth catching, but it is not an early warning: by then the lenders already know. The question this amendment adds is narrower and harder: **would Sentinel have flagged the report on signs that come before an admitted default?**

## What counts as admitted

A finding is **admitted** when its substance is that a payment has already been missed or that the auditor will not sign off cleanly:

- CARO default on borrowings (2016 clause viii, 2020 clause ix);
- CARO unpaid statutory dues (2016 and 2020 clause vii);
- an auditor's report that is qualified, adverse, a disclaimer, or carries a going-concern material uncertainty;
- a lender's own bad-loan or divergence disclosures (these are about the lender's borrowers, not a missed payment by the lender, but they are what the report admits about its book).

Every other note finding is an **early sign**: related-party loans and trade, interest cover below one, leverage, an auditor resigning, contingent liabilities, loan terms the auditor calls prejudicial, debt falling due, receivables ageing, maturity gaps.

## Signs in the figures (new)

Read from the statements of the same report, the year it covers against the year before. None applies to a bank, NBFC or housing finance company, whose cash flow and leverage mean something else. Thresholds are the published ones or the common lending ones, fixed here:

| Id | Sign | Severity |
|---|---|---|
| `fig_altman_distress` | Altman Z'' below 1.1 (Altman's distress zone) | high |
| `fig_interest_cover` | EBIT below finance costs (interest cover under 1) | high |
| `fig_cfo_negative_twice` | Cash from operations negative in both years | medium |
| `fig_profit_not_cash` | Profit after tax positive while cash from operations is negative | medium |
| `fig_receivable_days` | Receivable days up by at least 30 days and at least 25% | medium |
| `fig_net_debt_ebitda` | Net debt over 6 times EBITDA, or EBITDA zero or negative with net debt above zero | medium |
| `fig_beneish` | Beneish M above -1.78 (only where cost of goods and SG&A are printed) | medium |

## The second measure

A report is **flagged early** if it has at least one early-sign finding of severity high (from the notes or the figures), or at least two medium signs from the figures. Admitted findings are ignored for this measure.

Reported beside the existing rates, on the same reports: cases flagged early (all, and unseen), controls flagged early (false alarms), and lead time for the cases flagged early.

## Limits, stated before running

- **These rules were written by someone who has seen all 37 reports and their outcomes.** The figure thresholds were not tuned on them, but the result on these 37 is in-sample and can only show whether the measure is worth testing. The test is Phase 2 (`PROTOCOL-v2.md`): reports from 1 to 3 years before each failure, from companies not yet read.
- The figures are the ones Sentinel read, not hand-checked. Where a figure is missing, the sign is not raised, and that is counted as not raised, never as clear.

## Result (run on 29 December 2026, after everything above was written)

Output: `runs/2026-12-29-early-signs/`. The existing flags and counts are unchanged on all 37 reports.

| Measure | Cases | Unseen cases | Controls (false alarms) | Hard controls |
|---|---|---|---|---|
| Flagged (the protocol's rule, unchanged) | 13 of 17 | 6 of 7 | 2 of 16 | 0 of 3 |
| **Flagged early (this amendment)** | **10 of 17** | **4 of 7** | **7 of 16** | **2 of 3** |

**Read plainly: the early measure, as written, is not good enough.** It catches most failures on signs that come before an admitted default, but it also flags 7 of 16 healthy companies. Five of those seven false alarms rest on a single sign, interest cover under one in the year read: JSW Steel and Tata Steel in FY2015-16 (the steel downturn), Trent in FY2020-21 (the lockdown year), and two others on two medium figure signs (KPI Green, L&T). A healthy company can have one bad year; a failing one tends to have several.

The rules above are left as they are: changing them now, on the same reports, would be tuning to the answer. What this suggests, to be written down as its own amendment **before** the Phase 2 reports are read:

- interest cover under one in **two consecutive years**, not one;
- a figure sign counts only when a second, independent sign agrees (from the notes, or a different figure sign);
- signs read across the three reports before the event, not one.

Those are hypotheses from this in-sample run, not results.
