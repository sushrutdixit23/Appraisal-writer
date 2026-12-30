# Tax audit report (Form 3CA or 3CB, with Form 3CD)

Reader: `app/sentinel/lib/docs/taxAudit.ts` (type id `tax_audit_3cd`, version 1). PDF text helpers: `app/sentinel/lib/docs/pdfText.ts`.

A company whose turnover is above the section 44AB limit has its accounts audited for tax. The auditor's report is Form 3CA (accounts already audited under another law, as a company's are) or 3CB, and the particulars are Form 3CD, about 44 clauses. It is filed on the income tax portal, which prints it to PDF. A lender reads it because an auditor has checked it against the books, and because several clauses show cash stress that the financial statements do not.

**Not yet tried on a real borrower's file.** The reader follows the form as notified and the portal's printed layout as published. The first real report should be read against its pages before any figure is relied on.

## Files it takes

The filed PDF (or its text). It is recognised by "Form No. 3CD" together with "section 44AB". The year comes from clause 7 ("Previous year from 01/04/2025 to 31/03/2026"), else from the assessment year (2026-27 is the year to March 2026). A file with neither is refused with the reason.

## What it reads

| Clause | What | Facts (yearly) |
|---|---|---|
| 1, 3 | Name and PAN | summary only |
| 40 | Total turnover (this year and the one before), gross profit / turnover, net profit / turnover, stock-in-trade / turnover | `tar_turnover`, `tar_turnover_prior`, `tar_gross_profit_pct`, `tar_net_profit_pct`, `tar_stock_pct` (percentages kept as fractions) |
| 26 (i)(B)(b) | Sums under section 43B incurred in the year and not paid by the return's due date, by sub-clause | `tar_43b_unpaid`, `tar_43b_unpaid_bank_interest` (43B(d), (da), (e)), `tar_43b_unpaid_msme` (43B(h)) |
| 20(b) | Employees' PF, ESI and other contributions: due date and date paid | `tar_pf_esi_late` (sum received for the rows paid late) |
| 22 | Interest not allowed under section 23 of the MSMED Act | `tar_msme_interest` |
| 3CA / 3CB | Observations or qualifications | finding only |

Not read: the other clauses (cash loans under 269SS and 269T in clause 31, TDS in clause 34, quantitative details in clause 35 and the rest). They are the next to add once a real file shows their printed layout.

## Checks

| Id | Finding | Clean | Not read |
|---|---|---|---|
| `3cd.unpaid_43b` | Anything unpaid. High when it is interest to a bank or financial institution, or a payment to a micro or small supplier (43B(h)); medium otherwise | nothing listed under (B)(b) | clause 26 not found |
| `3cd.pf_esi_late` | A contribution paid after its due date (medium). Not applicable when the table has no rows | all paid by their due dates | clause 20(b) not found |
| `3cd.msme_interest` | Interest above nil (medium) | nil | clause 22 not found (not listed) |
| `3cd.observations` | The auditor lists observations or qualifications (medium), quoted | nil or none | the sentence was not found (not listed) |

On the Borrower performance page the clause 40 turnover is set beside the audited statements, GSTR-9C and twelve months of GSTR-3B for the same year (`lib/performance/taxAnnual.ts`).
