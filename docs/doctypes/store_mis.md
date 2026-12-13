# Store MIS

Reader: `app/sentinel/lib/docs/storeMis.ts` (type id `store_mis`, version 1). Across files: `app/sentinel/lib/performance/stores.ts`. Shown at the foot of Retail performance, "Stores".

The MIS is the borrower's own management report, not audited. Findings say so.

## Files it takes

Excel or CSV, in either layout:

- **One row per store and month**: a store code or name column, a month column (`Apr-26`, `2026-04-30`, `30/04/2026`, `April 2026`) and a sales column. Optional: area (`Carpet area`, `sq ft`), bills or transactions, opening date, closing date, city, state.
- **Months across**: a store column and month headings over the sales, with an optional area column that applies to every month.

Headings are found in the first 40 rows. Rows starting "Total" are skipped. The unit comes from words such as "(Rs in lakh)"; when none is printed, sales are read as rupees at medium confidence. The same store and month twice keeps the first row, with a note.

## Facts it stores

Monthly, dimension `store` (the store code as printed).

| Metric | What |
|---|---|
| `store_sales` | sales, in rupees |
| `store_area_sqft` | area in sq ft |
| `store_bills` | bills or transactions |
| `store_opened`, `store_closed` | 1 in the month the store opened or closed, where a date is given |

## Checks

By financial year (`lib/performance/stores.ts`), later saves winning per store, month and metric:

- **Like-for-like stores**: sales in all twelve months of the year and the year before, and no opening or closing date inside either year.
- **Same-store growth**: their sales this year over last year. Below 0% medium, below -5% high.
- **New stores' share of growth**: the year's growth less like-for-like growth, over the year's growth.
- **Sales per sq ft**: the year's sales over the average of opening and closing area (closing alone where the year before is not on file).
- **MIS against audited revenue**: revenue from operations, standalone first. More than 5% apart medium, more than 15% high.
- **Store ranking**: by sales, with like-for-like growth and sales per sq ft.

Thresholds are starting assumptions in `docs/performance/THRESHOLDS.md`.

## Not yet proved on a real MIS

Tested on made-up stores only (`tests/sentinel/fixtures/stores/make.ts`). Before relying on it, read a real MIS and check that the store count and total sales match the borrower's own summary.
