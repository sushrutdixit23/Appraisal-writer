# Performance dashboards

Eight pages. The app shows them as tabs of one Performance page, each tab appearing once its data exists.
The Excel workbook carries pages 1 to 3 on its Dashboard sheet. The Power BI kit starts with pages 1, 2 with 6,
and 3.

## Rules for every chart

1. Bar and column axes start at zero. A line chart may start above zero only when its title says "indexed" or
   shows the range.
2. A part year is labelled YTD with its months ("FY27 YTD, Apr-Sep") and is never set beside a full year as if
   comparable.
3. Audited figures and borrower-made figures (MIS, stock statements) are never mixed in one series without the
   subtitle saying so.
4. Every KPI tile shows its period, its source document and a link to the page or row it came from.
5. Every chart has a table view (the app's `lib/viz` components already do this). Units are in the title.
6. Good and bad are never shown by red against green alone; a direction word or arrow goes with the colour.

| # | Page | KPI tiles | Visuals | Fed by | Phase |
| --- | --- | --- | --- | --- | --- |
| 1 | Executive overview | Sales, YoY %, TTM sales, gross margin %, EBITDA after rent, fixed-charge cover | Annual sales columns with YoY labels; quarterly line against same quarter last year; margin trend; findings strip | Statements | P2 |
| 2 | Margins and rent | Gross margin, EBITDA margin as reported and after rent, rent % of sales, fixed-charge cover | Paired columns as reported / after rent; waterfall sales to EBITDA after rent; lease liabilities against equity | Leases note | P2 |
| 3 | Monthly sales and GST check | Monthly sales, 12M MA, same month LY %, YTD vs last YTD, GST gap %, months with late fee | Monthly columns with 12M MA line; YoY heat table; Oct+Nov festive comparison; GST to books waterfall; sales by state | GSTR-3B | P3 |
| 4 | Working capital and drawing power | Inventory days, payables days, DP used %, March stock vs audited | Monthly inventory days; stock and sales indexed; DP against limit; audited vs stock statement bars | Stock statements | P6 |
| 5 | Cash and routing | Routing ratio, cash withdrawal %, inflows from other lenders, bounces | Bank credits vs GST sales; routing ratio with threshold line; flagged transactions table | Bank statements | P7 |
| 6 | Stores | Stores, area, sales per sq ft, SSSG, new-store share of growth | Store count and area columns; sales per sq ft line; growth bridge; store ranking; cohorts | Annual report, store MIS | P2, P9 |
| 7 | Mix and buyers | Top-ten B2B share, B2C share, top HSN lines, credit notes % | B2B/B2C split bar; HSN ranking; top buyers table; credit notes line | GSTR-1 | P8 |
| 8 | Evidence and coverage | Findings by severity, documents read and not read | Severity meter; coverage table by document and month; findings with page links | Every document | P1 on |
