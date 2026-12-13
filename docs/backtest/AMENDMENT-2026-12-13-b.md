# Amendment, 13 December 2026 (b): four event checks capped at medium

Written after the first false-alarm run (`runs/2026-12-13-controls`) and **before** any further report is run. It changes one thing: the severity of four checks. The definition of "flagged" (at least one high finding) is unchanged.

## What the run showed

Ten of the fifteen pre-registered controls were run. Six were flagged. The by-check table traced the flags to four checks that read disclosed events in the report's prose:

| Check | Cases | Controls |
|---|---|---|
| disclosure_lender_default | 1 | 4 |
| disclosure_regulator_action | 1 | 3 |
| disclosure_debt_restructuring | 1 | 2 |
| disclosure_insolvency | 0 | 2 |

Reading the quoted sentences shows why. A lender's annual report uses the same words about its own borrowers: Cholamandalam (p. 40) reports an application it filed under the Insolvency and Bankruptcy Code; Bajaj Finance (p. 127) describes its customers' restructuring and delayed payments. A sentence-level rule cannot tell whether the company is the debtor or the creditor.

## The change

From this amendment on, those four checks report at **medium** at most. They still appear on every report with their pages and quoted sentences, so a reader sees them; they can no longer flag a report by themselves. No trigger, exclusion or other check changes.

## What this costs, and what it does not prove

On the reports already run, every case that was flagged had another high finding (an auditor CARO answer or a disclosed ratio), so the cases flagged stay 4 of 6, and the controls flagged fall from 6 of 10 to 1 of 10. That is **in-sample**: the change was chosen after seeing these sixteen reports, so the re-run on them shows the change works as intended, not that it generalises.

The test of it is the reports not yet run: the five remaining controls (Shoppers Stop, Bajaj Finserv, Aditya Birla Capital, HDFC Ltd, Suzlon Energy Ltd) and the six unseen cases. A real cost is possible there: a failing borrower whose only warning is a disclosed default, with a clean CARO answer, is no longer flagged. The unseen-case run will show whether that happens.
