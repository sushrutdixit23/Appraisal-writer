# Bank statement

Reader: `app/sentinel/lib/docs/bankStatement.ts` (type id `bank_statement`, version 1). Across statements: `app/sentinel/lib/performance/bank.ts`. Tab: Retail performance, "Cash and routing".

## Files it takes

The Excel or CSV export from net banking. The reader finds the header row in the first 60 rows: a date column (transaction date before value date), a narration or description column, and either separate debit and credit columns or one amount column with Dr/Cr. A balance column is used when present. It handles:

- dates as `05/10/2026`, `05-10-26`, `05-Oct-2026` or ISO, read day first;
- the newest transaction listed first (put back in date order, with a note);
- a narration carried onto the next line;
- an "Opening Balance" row, and balances marked `Cr` or `Dr`.

PDF statements are not read yet; ask for the Excel or CSV export.

The account is named by the last four digits of the account number printed above the header ("ending 1234"), else from digits in the file name. Facts are stored per account (dimension `account`), so several accounts can be added up.

## Facts it stores

Monthly, per account, in rupees unless noted. A month the statement covers only in part is marked medium confidence and listed under "not read" as a part month.

| Metric | What |
|---|---|
| `bank_credits_total`, `bank_debits_total` | all credits and debits |
| `bank_credits_customers` | credits not read as a lender, an own transfer, interest or a reversal. Cash deposits count here |
| `bank_credits_lender` | narrations naming a loan, disbursal or a finance company |
| `bank_credits_own` | own-account transfers, sweeps, FD closures |
| `bank_credits_other` | interest and reversals or refunds |
| `bank_cash_deposits`, `bank_cash_withdrawals` | cash in and cash out (ATM, cash withdrawal, self cheque) |
| `bank_closing_balance` | last balance in the month |
| `bank_bounces_own`, `bank_bounces_customer` | counts: the borrower's own cheques or mandates returned (inward return, insufficient funds, NACH or ECS return), and customers' cheques returned (outward return). Return charges are not counted |
| `bank_days_on_file` | days of the month the statement covers |

The narration split is a reading of words, so every split figure is medium confidence and every finding lists its rows.

## Checks

- On one statement: the running balance against the previous balance plus credits less debits (a break is high; rows reordered within one day are allowed); own returns (high); customers' returns (medium); credits from lenders (medium); cash withdrawals as a share of debits (above 10% medium, above 25% high).
- Across statements: months missing between an account's first and last statement; sales routing, receipts from customers against GSTR-3B sales including tax in whole months (below 70% for 3 months running medium, below 50% high, RBI early warning list); cash withdrawals by financial year; own returns by month. Thresholds are starting assumptions in `lib/performance/thresholds.ts`.

Routing sees only the accounts on file, so a low ratio may mean sales go to another account. The finding says so.

## Not yet proved on real statements

Tested on made-up exports only (`tests/sentinel/fixtures/bank/make.ts`). Before relying on it, read real exports from the borrower's banks and check the header match, the narration split and the balance check against the bank's own PDF.
