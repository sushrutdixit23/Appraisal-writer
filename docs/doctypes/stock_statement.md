# Stock statement

Reader: `app/sentinel/lib/docs/stockStatement.ts` (type id `stock_statement`, version 1). Shared sheet helpers: `app/sentinel/lib/docs/sheet.ts`.

These are the borrower's own monthly figures, given to the bank for drawing power. They are not audited, and every finding says so.

## Files it takes

Excel (`.xlsx`) or CSV, in either of two layouts:

- **One month per file.** The month comes from a line such as "as on 31.10.2026", "for the month of October 2026" or "month ending 31st October, 2026", else from the first date cell near the top, else from the file name ("stock_Oct-2026.xlsx").
- **Months side by side.** A header row with two or more month cells ("Aug-26", "30-09-2026", "October 2026"); every column under a month is that month.

Rows are matched by their label, first match wins, so a template's own wording does not matter much. Rows that are percentages, margins, cumulative or year-to-date figures, and "paid stock" are skipped, so a drawing-power working is not read as stock.

The unit comes from words such as "(Rs in lakh)", "Amount in crores" or "Rs '000". When none is printed, figures are read as rupees, every fact drops to medium confidence, and the preview says so.

## Facts it stores

All monthly, in rupees.

| Metric | Row labels it looks for |
|---|---|
| `stock_raw_material`, `stock_wip`, `stock_finished_goods`, `stock_in_trade`, `stock_stores_spares` | raw material, work in progress, finished goods, stock in trade / traded goods, stores and spares |
| `stock_total` | total stock, closing stock, inventory. Added up from the parts (medium confidence) when no total is printed |
| `receivables_upto_90`, `receivables_over_90`, `receivables_total` | debtors or receivables by age; total is the two added when not printed |
| `creditors_total` | sundry creditors, trade payables |
| `ss_sales`, `ss_purchases` | sales and purchases during the month |
| `dp_drawing_power`, `dp_limit`, `dp_outstanding` | drawing power, sanctioned limit, balance outstanding |

A dash is blank, "Nil" is a printed zero, and a blank cell stores nothing.

## Checks

- On one statement: stock parts against the printed total (more than 1% apart is a finding); outstanding above drawing power (high), within it (clear), or one of the two not given (not read).
- Across statements (`lib/performance/stock.ts`): the latest save wins for a month; outstanding above drawing power in any month; the statement for the last month of a financial year against audited inventory for that year, standalone first (10% apart medium, 25% high, starting assumptions); a financial year's statement sales against twelve months of GST turnover where GSTR-3B is on file (same bands; statement sales may include GST, so a gap near the tax rate may be only that).

## Not yet proved on real statements

Tested on made-up statements only (`tests/sentinel/fixtures/stock/make.ts`). Banks' templates vary a lot. Before relying on it, read a few real statements from different banks and check every matched row and the unit.
