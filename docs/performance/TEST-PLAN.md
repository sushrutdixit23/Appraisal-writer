# Test plan for the performance module

Three kinds of proof, in order of strength.

## 1. Outside figures (strongest)

| Phase | Check | Passes when | Data |
| --- | --- | --- | --- |
| P2 | Two listed retailers (Avenue Supermarts, Trent), latest two annual reports and eight quarterly results | FY revenue and PAT equal the audited figures; four quarters add to the year within 1 crore; Sentinel's YoY equals the growth printed in the directors' report or MD&A within 0.1 percentage point; store count and area equal the printed figures; where the company prints its own pre-Ind AS 116 EBITDA or revenue per sq ft, Sentinel's is within 2% | Supplied by the user. The FY21 copies held out by the back-test are not used |
| P3 | One business's twelve GSTR-3B returns | Twelve months of table 3.1 equal the portal's own totals; where GSTR-9C is filed, the bridge reproduces its unreconciled amount | Supplied by the user with the business's consent |
| P4, P5 | Three engines | Six headline numbers (FY sales, YoY %, TTM, 12M MA latest, gross margin %, GST gap %) are equal in Sentinel, the Excel workbook's formulas and Power BI's DAX | The same company's export |

## 2. Fixtures (every pull request)

Synthetic files built from each form's published layout, under `tests/sentinel/fixtures/`. Each reader's tests
show all four states: clean, finding, not read and not applicable. Fixtures never copy a real borrower's
figures.

## 3. Unit tests

Pure functions in `lib/performance/` and `lib/docs/` are tested on small hand-worked cases, written out in the
test so a reviewer can check the arithmetic.

## What does not count as proof

A chart that looks right, a model's opinion, or a figure that only agrees with itself.
