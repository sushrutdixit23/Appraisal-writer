# Back-test protocol v2: earlier reports, a population nobody picked, and matched controls

**Written 29 December 2026, before any v2 report has been read.** The v1 protocol (`PROTOCOL.md`) and its amendments stand for the 37 reports already run. This one is for new reports only. Nothing here is changed once the first v2 report is read; a change after that is a new amendment and says so.

## What it answers

1. Would Sentinel have flagged a listed company **one and two annual reports before** it entered insolvency?
2. Would it have done so on **early signs** alone (amendment i), not only on what the report already admits?
3. How often does it flag **healthy companies** of the same kind, size and year?

## Cases: taken from IBBI's own lists, not chosen

- **Source.** IBBI's two quarterly lists, as published on ibbi.gov.in: *Corporate Insolvency Resolution Processes yielding Resolution Plans* and *CIRPs ending with orders for Liquidation*, the latest editions available when the list is built. The person running the test downloads them; the PDFs and their "as on" dates are recorded in `v2/sources.md`.
- **Population.** Every row whose CIN starts with **L** (a listed company) and whose process **commenced between 1 April 2019 and 31 March 2024**. One row per CIN, the earliest commencement. Companies already in `backtest.json` are left out, because the readers have been run on them.
- **Sample.** 30 companies, drawn by `scripts/backtest-population.cjs` with a fixed seed (20261229), so anyone with the same two PDFs gets the same 30. If fewer than 30 are eligible, all are taken.
- **Reports.** For each case, the last two annual reports whose publication (taken as 30 September after a 31 March year end) came **before** the commencement date: "one before" and "two before". The script names each file.
- **Event date** is the commencement date in IBBI's list. A case whose reports cannot be found on BSE, NSE or the company's site is recorded as *not found*, with the places looked, and is not replaced.

**Known gap, stated now.** Processes still running, or closed by withdrawal or appeal, are in neither list, so they cannot be drawn. A company that settled with its creditors before admission is not a case at all.

## Controls: matched by a rule, one at a time

For each case, two controls, found **before any report of either is read by Sentinel**:

1. listed on BSE or NSE in the same **BSE industry** as the case, for the year of the "one before" report;
2. closest in **revenue from operations** for that year (taken from the exchange's own financial results page), larger or smaller;
3. not in either IBBI list, with no default disclosed to the exchange, through the case's event date plus two years.

The control's report is for the same financial year as the case's "one before" report. If no company meets rule 1, the next level up of BSE's classification is used, and that is recorded. Controls are written into `v2/controls.csv` with the reason for each pick, before reading.

## What is counted

Unchanged from v1 and amendment (i), applied to each report:

- **flagged** = at least one high finding (v1's rule);
- **flagged early** = amendment (i)'s rule, admitted findings left out.

Reported separately for "one before" and "two before": the catch rate on cases, the false-alarm rate on controls, each with a 95% Wilson interval, and every flag traced to the check that raised it. A reader that did not recognise its note is *not read*, never *clean*.

## Changes to the early rule, fixed now for v2

Amendment (i)'s in-sample run flagged 7 of 16 healthy companies, mostly on one bad year of interest cover. For v2 **two rules are run side by side, both fixed here**:

- **early-i**: amendment (i) exactly as written;
- **early-v2**: as early-i, except that interest cover under one counts as high only when the report's prior-year column is also under one; otherwise it counts as medium. A single medium figure sign still needs a second sign.

Both are reported. Neither may be changed after the first v2 report is read.

## What it will not show

- **Sample size.** 30 cases give a catch-rate interval of about ±17 points at 70%. That is enough to tell "most" from "few", not 70% from 80%.
- **Hindsight.** The author knows these companies failed. The rules above are fixed before reading, which limits this, and cannot remove it.
- **Readers' coverage.** CARO 2016 and 2020 are read; older reports (CARO 2003) are not, and a case whose reports predate CARO 2016 is read without that reader.
- **An outside check.** The test that does not rely on the author: a practising credit analyst picks 10 companies blind, Sentinel reads them, and they mark what it got right and wrong. Set up in `docs/scorecard/`, not done yet.
