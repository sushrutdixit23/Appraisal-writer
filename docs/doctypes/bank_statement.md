# Bank statement

Reader: `app/sentinel/lib/docs/bankStatement.ts` (type id `bank_statement`, version 2). Text PDFs: `app/sentinel/lib/docs/bankPdf.ts`. Across statements: `app/sentinel/lib/performance/bank.ts`. Tab: Retail performance, "Cash and routing".

## Files it takes

The Excel or CSV export from net banking. The reader finds the header row in the first 60 rows: a date column (transaction date before value date), a narration or description column, and either separate debit and credit columns or one amount column with Dr/Cr. A balance column is used when present. It handles:

- dates as `05/10/2026`, `05-10-26`, `05-Oct-2026` or ISO, read day first;
- the newest transaction listed first (put back in date order, with a note);
- a narration carried onto the next line;
- an "Opening Balance" row, and balances marked `Cr` or `Dr`.

### Text PDFs (version 2)

A statement downloaded as a PDF from net banking is read when it has a text layer. A scanned PDF has none and is refused with the same message as other scans; ask for the download or the Excel export. Password-protected PDFs are refused too: open it, print to PDF without the password, and upload that.

`bankPdf.ts` turns the PDF's lines into the same rows an export gives, then the reader above does the rest. It:

- keeps the lines above the first column heading (bank name, account number, unit) for the account name and unit;
- skips the letterhead and heading the bank repeats on each later page, page numbers, "computer generated" footers, page totals and carried-forward lines, and stops at a closing summary;
- reads a line as a transaction when it starts with a date (`05/08/2026`, `05-08-26`, `05-Aug-2026`, `05 Aug 2026`, ISO) and ends in amounts printed with two decimals; a value date before the amounts is dropped, a cheque number without decimals stays in the narration;
- joins a narration carried onto the next line, and a dated line whose amounts are printed on the line below;
- takes the opening balance from a summary line ("Opening Balance : 2,00,000.00"), a dated "Opening Balance" line, or a "Balance B/F" line, with Dr making it negative.

**Debit or credit.** A PDF's text drops empty cells, so "date, narration, 3,00,000.00, 5,00,000.00" does not say which column the amount sat in. The reader compares each balance with the one before it (in date order, so newest-first statements work): up by the amount is a credit, down is a debit. When that cannot decide, a Dr or Cr printed beside the amount is used. When debit, credit and balance are all printed (one of them 0.00), they are taken as printed. A first line with no opening balance before it and no Dr or Cr is left out, with a note naming its date and page. Where the balance breaks (a missing row or an edited figure), the nearer side is taken and the balance check reports the break as usual. The read notes say how many lines were sided which way.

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

From reader version 3 the document's summary also keeps `daily`: one row per day with a transaction, `[date, balance after the day's last transaction (minus = drawn, null with no balance column), credits that day, interest charged that day]`. Interest charged is a debit whose narration names interest (`int`, `intt`, `interest`). Statements saved by an earlier version have no `daily`; delete and add them again to include them in the conduct checks.

## Checks

- On one statement: the running balance against the previous balance plus credits less debits (a break is high; rows reordered within one day are allowed); own returns (high); customers' returns (medium); credits from lenders (medium); cash withdrawals as a share of debits (above 10% medium, above 25% high).
- Across statements: months missing between an account's first and last statement; sales routing, receipts from customers against GSTR-3B sales including tax in whole months (below 70% for 3 months running medium, below 50% high, RBI early warning list); cash withdrawals by financial year; own returns by month. Thresholds are starting assumptions in `lib/performance/thresholds.ts`.

Routing sees only the accounts on file, so a low ratio may mean sales go to another account. The finding says so.

## Account conduct (`lib/performance/conduct.ts`)

The accounts whose balance runs in debit on some day are taken as the cash credit or overdraft accounts and added together, day by day, against the lower of the working capital limits in force and the drawing power Sentinel works out from the previous month's stock statement (the limit alone when there is none). Balances carry over days with no transaction inside a statement's dates; a day with no statement for an account breaks every count.

- SMA-1 after 30 days continuously above that line, SMA-2 after 60: RBI (Commercial Banks - Resolution of Stressed Assets) Directions, 2025, para 15.
- Out of order: above it for 90 days, or within it but no credits for 90 days, or credits short of the interest charged over the previous 90 days including the day: RBI (Commercial Banks - Income Recognition, Asset Classification and Provisioning) Directions, 2025, para 5(7). Para 42(2) makes an account that remains out of order an NPA.
- Days are counted as para 31's Illustration I counts overdue days: over on 31 March gives SMA-1 on 30 April, SMA-2 on 30 May and out of order on 29 June.

Findings: `bank.conduct.status` (the last day on file; SMA-1 medium, SMA-2 and out of order high, raised on the alert desk with the status in its key), `bank.conduct.over_line` (the longest run), `bank.conduct.no_credits`, `bank.conduct.interest_cover`. The bank months carry peak drawn, the line, days above it, the longest run, interest charged and the status, on the Cash and routing tab, the workbook's Bank sheet and Power BI's FactBankMonthly. This reads the statements on file, not the bank's own day-end run, and it cannot tell which facility an account belongs to.

## Not yet proved on real statements

Tested on made-up exports and PDFs only (`tests/sentinel/fixtures/bank/make.ts`, `makePdf.ts`: an HDFC-like, an SBI-like newest-first and a Dr/Cr-column layout). PDF layouts differ more between banks than exports do; `scripts/sentinel-check-bank-pdf.ts` reads real statements on your own computer and prints what it found, without uploading anything. Before relying on it, read real exports from the borrower's banks and check the header match, the narration split and the balance check against the bank's own PDF.
