# GSTR-9C reconciliation statement

Reader: `app/sentinel/lib/docs/gstr9c.ts` (type id `gstr9c`, version 1). PDF text helpers: `app/sentinel/lib/docs/pdfText.ts`.

A GST registrant with turnover above Rs 5 crore files GSTR-9C with its annual return (GSTR-9). It sets the turnover in the audited financial statements against the turnover declared in GSTR-9, with each adjustment and what is left unreconciled, and does the same for taxable turnover, tax paid and input tax credit. Since 2021 it is self-certified rather than certified by an auditor. It is filed per GSTIN, so one company with several States has several, each with that State's turnover.

**Not yet tried on a real borrower's file.** The reader goes by the printed row names, not the row letters, because the letters changed when the form was revised in 2021.

## Files it takes

The filed PDF (or its text), recognised by "GSTR-9C", "Reconciliation" and "audited". It needs a GSTIN that passes its check character and a financial year ("Financial Year 2025-26"); without either it is refused with the reason.

## What it reads

All yearly, in rupees, by GSTIN.

| Table | Row | Fact |
|---|---|---|
| 5 | Turnover (including exports) as per audited financial statements | `g9c_turnover_afs` |
| 5 | Annual turnover after adjustments | `g9c_turnover_adjusted` |
| 5 | Turnover as declared in Annual Return (GSTR-9) | `g9c_turnover_gstr9` |
| 5 | Unreconciled turnover (worked out from the two rows above when not printed) | `g9c_turnover_unreconciled` |
| 7 | Unreconciled taxable turnover | `g9c_taxable_unreconciled` |
| 9 | Unreconciled payment of amount | `g9c_tax_unreconciled` |
| 12 | Unreconciled ITC | `g9c_itc_unreconciled` |

Not read: the reasons the registrant gives (Tables 6, 8, 10, 13, 15) and the additional liability in Part V. The findings point to Table 6 for the reasons.

## Checks

| Id | Finding | Clean | Not read |
|---|---|---|---|
| `g9c.turnover.<GSTIN>` | Unreconciled turnover above 1% of audited turnover medium, above 5% high (starting assumptions) | within 1% | audited turnover, or the unreconciled figure and its two rows, not found |
| `g9c.tax.<GSTIN>` | Any tax left unreconciled (medium) | nil | Table 9 not found (not listed) |
| `g9c.itc.<GSTIN>` | Unreconciled ITC above 1% of audited turnover medium, above 5% high | within 1% | Table 12 not found (not listed) |
