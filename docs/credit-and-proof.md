# Credit page and the outside checks (29 December 2026)

## What the Credit page shows

- **When borrowings fall due**: the maturity table in the notes (Ind AS 107), added up bucket by bucket for every borrowings row, against cash and the year's operating cash. "On demand" counts as due within the year.
- **From EBITDA to what is left**: EBITDA, operating cash, capex, finance costs and the borrowings due in twelve months, ending on what is left.
- **Debt service cover**: operating cash over (finance costs + borrowings due in twelve months), and the profit form (PAT + D&A + finance costs) over the same.
- **Off the balance sheet**: contingent liabilities and loans or guarantees to related parties, as a share of net worth, for the two years the notes print.

A lender gets an explanation in place of the debt wall and the cover, because it borrows to lend.

## How the note figures are kept honest

- A note's amounts are put on the statements' scale from the unit the note prints. A maturity table with no unit is used only at the one scale that lands within 25% of the balance sheet's borrowings, and otherwise it is not drawn.
- A contingent or related-party figure above three times net worth (or above total assets when net worth is negative) is shown as not read.
- The contingent reader no longer reads the next note's table. JSW Steel FY16's audit fees were being shown as a 12.52 crore contingent liability, and Gammon FY18's gratuity table as another. A printed Total is no longer added to its own rows: Srei FY21 now shows 6,968 lakh, not twice that.
- A line that opens with its own item marker ("(i) Borrowings") is no longer joined to the heading above it. That join had hidden borrowings, so total debt was missing for 30 company-years (Gammon, Gensol, IL&FS Transportation, KPI Green, Sintex, Tata Steel and others).

## Outside check 1: the company's own ratios

Since FY 2021-22, Schedule III makes every company print its own ratios with last year's beside them. Sentinel now checks its working against each one, on the usual definitions (year-end or average balances, a percentage or a fraction, times or days). Five seeded companies print the table (Bajaj Finserv, Cigniti, KPI Green, Suzlon and Waaree). Of the 100 printed figures:

- 47 agree;
- 4 differ (Bajaj Finserv's operating margin, both years; Suzlon FY24's net margin; Suzlon FY25's ROCE);
- 49 cannot be checked from what Sentinel keeps: debt service cover needs the year's repayments, payables turnover needs purchases, return on investment needs treasury income, and a two-year average cannot be worked out for the first year read.

The check is on KPIs, under "The company's own ratios".

## Outside check 2: lead time against real events

`npm run lead-time -- <run>/backtest.json` writes [backtest/lead-time.md](backtest/lead-time.md). Of 18 reports from companies that later defaulted or were referred for insolvency, Sentinel raised a finding on 13. On those, the report was public a median of 8.4 months before the event. Three reports came out at or after their event, and the misses are listed too.
