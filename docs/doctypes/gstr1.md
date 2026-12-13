# GSTR-1

Reader: `app/sentinel/lib/docs/gstr1.ts` (type id `gstr1`, version 2). Across returns: `app/sentinel/lib/performance/gstr1.ts`. Tab: Retail performance, "Mix and buyers".

## Files it takes

The GSTR-1 JSON from the GST portal or offline tool: `gstin`, `fp` (MMYYYY) and any of `b2b`, `b2cl`, `b2cs`, `exp`, `cdnr`, `cdnur`, `nil`, `hsn` (`data`, or `hsn_b2b` and `hsn_b2c`). One return is one GSTIN for one month; an array of returns in one file is read as one document. Amendment tables `b2ba`, `b2cla`, `b2csa`, `cdnra`, `cdnura` and `expa` are read as their own figures (version 2, below); the advance tables `ata` and `txpda` are listed as not read. PDFs are not read.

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

| `gstr1_amend_items` | `gstin` | how many invoices and notes this return amended, 0 included, so a return read for amendments can be told from one saved before version 2 |
| `gstr1_amend_taxable`, `gstr1_amend_count` | `segment`, key `own GSTIN:YYYY-MM` of the month amended | the revised taxable value (credit notes negative) and count of amended invoices and notes, per month they amend |

When two files give the same GSTIN and month, the later save replaces the earlier one whole. Amendment facts are stored under the month of the return that filed them, so this rule still holds; the month they amend is in the key.

### Amendments (version 2)

An amendment row gives the invoice or note as revised, with the original number and date (`oidt`, `ont_dt`; `omon` for b2csa). It does not give the original value. Sentinel keeps monthly totals, not invoices, so it cannot subtract the original and add the revision: the earlier month stays as first filed, and the amendment is shown beside it as "Amended later (revised value)". An amendment with no readable original date is counted and noted, not tied to a month.

Returns saved before version 2 were read without their amendments. To read them, delete the return from the saved list and add the same file again (a file already saved is refused as a duplicate).

## Checks

- On one return: the GSTIN's check digit; buyer GSTINs that fail theirs; the HSN summary more than 5% away from the invoice tables (a filing quality note).
- Across returns: GSTR-1 domestic taxable value against GSTR-3B 3.1 (a) for the same GSTIN and month (more than 2% apart medium, more than 10% high); by financial year, the ten largest buyers' share of taxable sales (above 50% medium, above 75% high) and credit notes against gross taxable value (above 5% medium, above 10% high); amendments: the revised value of a month's invoices and notes amended later, each counted positive, against that month's sales (above 5% medium, above 15% high), and amendments reaching back more than 6 months (medium). Thresholds are starting assumptions in `docs/performance/THRESHOLDS.md`.

A buyer that is among the 25 largest in some months and not others is counted only in the months it is named, so the top-ten share can read slightly low.

## Not yet proved on real returns

Tested on made-up returns only (`tests/sentinel/fixtures/gst/make1.ts`). Before relying on it, read one real GSTR-1 JSON and compare the table totals with the portal's summary.
