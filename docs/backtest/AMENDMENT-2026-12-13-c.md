# Amendment, 13 December 2026 (c): related-party dealings with insiders raised to high

Written after the capped run (`runs/2026-12-13-controls-capped`) and **before** any further report is run. It changes one thing: the severity of two related-party checks. The definition of "flagged" (at least one high finding) is unchanged.

## What the run showed

Gensol Engineering FY24 was not flagged, although the related-party reader found the pattern that preceded its collapse, all at medium:

- p. 158: loans, advances or guarantees given in the year to management, their relatives or companies they control: 7 parties, 232.66 in all.
- p. 156: the largest related-party customer is a company the promoters control (Blu-Smart Mobility), 85.23, up from 18.7 the year before.
- p. 156: the largest related-party supplier is a company the promoters control (Gosolar Venture), 12.47, up from 0.

The loans check was high only at 5% of net worth or more. On full annual reports net worth is often not read (see PROTOCOL.md, "Statement figures"), so the test rarely had a figure to compare against. The customer and supplier check was medium in every case.

## The change

From this amendment on:

| Check | Before | After |
|---|---|---|
| rpt_loans_to_insiders (loans, advances or guarantees to key management, their relatives or companies they control) | medium; high at 5% of net worth | high |
| rpt_top_sale_insider, rpt_top_purchase_insider (largest related-party customer or supplier is a company the promoters or management control) | medium | high |

Section 186 loans and guarantees outside the group (`s186_outside_group`) are unchanged: medium, high at 15% of net worth. No trigger, exclusion or other check changes.

## What this costs, and what it does not prove

On the sixteen reports already run, the cases flagged rise from 4 of 6 to 5 of 6 (Gensol), and the controls flagged stay at 1 of 10. That is **in-sample** twice over: the change was chosen after seeing Gensol, so Gensol being flagged now shows the change works as intended, not that it generalises.

The controls staying clean is weak evidence too. The related-party reader recognised its note on only one of the ten controls run (Bajaj Finance); on the other nine it read nothing, so these checks had almost no chance to raise a false alarm. A real cost is likely once the reader reads more layouts: small loans to key management (staff loans, advances against salary) and ordinary sales to a promoter's group company will now flag a report on their own. There is no materiality floor, because the table's unit is not known reliably.

The test of it is the reports not yet run: the five remaining controls (Shoppers Stop, Bajaj Finserv, Aditya Birla Capital, HDFC Ltd, Suzlon Energy Ltd) and the six unseen cases. If those controls are flagged by these checks, that is recorded as a false alarm, not tuned away before the run is committed.
