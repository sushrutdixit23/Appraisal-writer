# GSTR-1

Reader: `app/sentinel/lib/docs/gstr1.ts` (type id `gstr1`, version 1). Across returns: `app/sentinel/lib/performance/gstr1.ts`. Tab: Retail performance, "Mix and buyers".

## Files it takes

The GSTR-1 JSON from the GST portal or offline tool: `gstin`, `fp` (MMYYYY) and any of `b2b`, `b2cl`, `b2cs`, `exp`, `cdnr`, `cdnur`, `nil`, `hsn` (`data`, or `hsn_b2b` and `hsn_b2c`). One return is one GSTIN for one month; an array of returns in one file is read as one document. Amendment tables (`b2ba`, `cdnra` and the like) are listed as not read. PDFs are not read.

## Facts it stores

Monthly, in rupees.

| Metric | Dimension | What |
|---|---|---|
| `gstr1_b2b_taxable`, `gstr1_b2cl_taxable`, `gstr1_b2cs_taxable`, `gstr1_export_taxable`, `gstr1_nil_exempt` | `gstin` | taxable value by table |
| `gstr1_cn_taxable`, `gstr1_dn_taxable` | `gstin` | credit and debit notes (cdnr and cdnur) |
| `gstr1_domestic_taxable_net` | `gstin` | b2b + b2cl + b2cs less credit notes plus debit notes; compared with GSTR-3B 3.1 (a) |
| `gstr1_tax_total` | `gstin` | IGST + CGST + SGST + cess, credit notes netted |
| `gstr1_b2b_buyers` | `gstin` | count of buyer GSTINs |
| `gstr1_buyer_taxable` | `counterparty`, key `own GSTIN:buyer GSTIN` | the 25 largest buyers, notes netted, the rest as `:others` |
| `gstr1_state_taxable` | `state`, key `own GSTIN:state code` | by place of supply (exports and notes not split) |
| `gstr1_hsn_taxable` | `hsn`, key `own GSTIN:HSN` | the 25 largest HSN lines from the HSN summary, the rest as `:others` |

When two files give the same GSTIN and month, the later save replaces the earlier one whole.

## Checks

- On one return: the GSTIN's check digit; buyer GSTINs that fail theirs; the HSN summary more than 5% away from the invoice tables (a filing quality note).
- Across returns: GSTR-1 domestic taxable value against GSTR-3B 3.1 (a) for the same GSTIN and month (more than 2% apart medium, more than 10% high); by financial year, the ten largest buyers' share of taxable sales (above 50% medium, above 75% high) and credit notes against gross taxable value (above 5% medium, above 10% high). Thresholds are starting assumptions in `docs/performance/THRESHOLDS.md`.

A buyer that is among the 25 largest in some months and not others is counted only in the months it is named, so the top-ten share can read slightly low.

## Not yet proved on real returns

Tested on made-up returns only (`tests/sentinel/fixtures/gst/make1.ts`). Before relying on it, read one real GSTR-1 JSON and compare the table totals with the portal's summary.
