# Amendment (j), 30 December 2026: early-v3, five general fixes for false alarms

**Written before any report was run with these rules.** It adds a third early measure, `early-v3`. It changes nothing already published: the definition of "flagged", amendment (i)'s early measure and PROTOCOL-v2's early-v2 rule all stand and are still reported.

## Why

Amendment (i)'s early measure flagged 7 of 16 healthy companies. Each false alarm was traced to its cause before this was written:

| Healthy company | What raised it | Cause |
|---|---|---|
| JSW Steel FY16, Trent FY21 | Interest cover below 1 | One bad year (the steel downturn; Covid closures) |
| Tata Steel FY16 | Interest cover below 1, two years | The group's figures (European steel); the parent covers its interest about five times |
| L&T FY16 | Operating cash negative twice, profit not cash, net debt over 6x EBITDA | The group includes a lender (L&T Finance), whose loan book growth reads as cash used |
| Bajaj Finserv FY22 | The auditor resigned | The auditor's own CARO answer says the outgoing auditor raised no issues, objections or concerns |
| Cigniti FY22 | 100% of borrowings due within a year | Short-term working-capital debt, covered by the cash the company holds |
| KPI Green FY24 | Profit not cash, receivable days up | Sales grew 59%: year-end receivables are measured against a year whose early months sold far less |

**This is in-sample.** The causes were found by looking at these companies, so early-v3's result on these 37 reports will flatter it. Each fix below is a general rule a credit analyst would apply to any company, not an exception for one name, and early-v3 is fixed here so it can be tested on reports it has not seen (PROTOCOL-v2's IBBI sample).

## The rules of early-v3

Start from early-v2 (interest cover below 1 counts as high only when the year before was below 1 too; a single bad year is medium), then:

1. **A strong parent.** Where the report also prints the parent's own (standalone) figures, a sign that shows only in the group's (consolidated) figures counts as medium when the parent is comfortably clear of it: interest cover at least 2.5 in both years; operating cash positive in both years; net debt at most 3 times EBITDA. The sign is still shown, labelled as the group's.
2. **The auditor's resignation, read with its answer.** A resignation counts as medium, not high, when the same passage says the outgoing auditor raised no issues, objections or concerns (CARO 2020 clause xviii), or that the auditor left because a rule on auditor tenure or rotation required it. A resignation with no such statement stays high.
3. **Short-term debt against cash.** All borrowings falling due within a year counts as medium, not high, when cash and equivalents are at least the company's total borrowings.
4. **Receivables against sales growth.** When sales grew, receivable days are measured against the year-end run rate of sales: revenue times the square root of one plus growth. The 30-day and 25% thresholds are unchanged.
5. **Words that say it did not happen.** A disclosure sentence that says the company "has not" raised, issued, allotted, defaulted or delayed is not a finding; nor is a lender-default sentence about charges the company levies on its own customers. (These were medium findings and changed no verdict; fixed so they cannot add up later.)

Not adopted: **judging a sign against sector peers in the same year.** In this sample it would have hidden Bhushan Steel FY16, a real failure, because the whole steel sector covered its interest poorly that year. The Overview shows the peer median beside the sign as context; it does not change the count.

## What is reported

Beside amendment (i) and early-v2, on the same reports: cases flagged early-v3 (all and unseen), controls flagged early-v3, and the list of reports whose early verdict changed.

## Kept from now on

Each of the 7 healthy companies above becomes a permanent test that fails if any later change flags it again for the same cause. Each of the 10 cases amendment (i) caught early becomes a test that fails if a change loses it. A future rule change must pass both before it is merged.

## Limits, stated before running

- In-sample, as above: these 37 reports were used to find the causes.
- Rule 1 needs the parent's own figures; a report that prints only group figures keeps the group's signs at full weight.
- Rule 3 uses cash only; current investments are not read as a separate line, so it understates what a company can repay.
- Rule 4 assumes steady growth through the year.

## Result, added after the run (30 December 2026)

The rules above were run unchanged on the 37 reports (`docs/backtest/runs/2026-12-30-early-v3/`).

- Cases flagged early-v3: 10 of 17, the same 10 amendment (i) caught; unseen cases 4 of 7. No catch was lost.
- Controls flagged early-v3: **4 of 16**, down from amendment (i)'s 7 of 16. In-sample.
- The reader fix of rule 2 also changes the main measure: Bajaj Finserv FY22 is no longer flagged, so controls flagged fall from 2 to 1 of 16 there. In-sample too; the published unseen result (6 of 7 cases, 2 of 16 controls) stays the pre-registered one.

What each fix did:

| False alarm | Fixed? | Why |
|---|---|---|
| JSW Steel FY16, Trent FY21 | Yes | Rule from early-v2: one bad year of interest cover is medium |
| Bajaj Finserv FY22 | Yes | Rule 2: the auditor's CARO answer says no issues were raised |
| Tata Steel FY16 | No | Rule 1 made interest cover group-only (the parent covers it 4 times over), but net debt is 10.2 times group EBITDA and 3.8 times the parent's, so two medium signs still add up |
| L&T FY16 | No | Rule 1 made all three signs group-only, but as written a group-only sign still counts as one of the two medium signs that flag a report |
| Cigniti FY22 | No | Rule 3: cash read (24 crore) is below borrowings (47 crore); its current investments are not read as a line |
| KPI Green FY24 | No | Rule 4: measured against the run rate of sales, receivable days still rose from 83 to 121 |

The rules are left as written. KPI Green's rise is real in its figures and stays flagged.
