# GSTR-3B

Reader: `app/sentinel/lib/docs/gstr3b.ts` (type id `gstr3b`, version 1). One return is one GSTIN for one month.

## Files it takes

- **Portal JSON** (`gstin`, `ret_period` as MMYYYY, `sup_details`, `itc_elg`, `intr_ltfee`). An array of returns in one file is read as one document.
- **Filed-return PDF**, read from its text: the header (GSTIN, `Year 2025-26`, `Period March`), table 3.1 rows (a) to (e), table 4 (C) net ITC and table 5.1 interest and late fee. A scanned PDF has no text and is refused before it reaches the reader.

## Facts it stores

All monthly, dimension `gstin`, in rupees.

| Metric | Where |
|---|---|
| `gst_taxable_outward`, `gst_taxable_outward_tax` | 3.1 (a): taxable value; IGST + CGST + SGST + cess |
| `gst_zero_rated`, `gst_zero_rated_tax` | 3.1 (b) |
| `gst_nil_exempt` | 3.1 (c) |
| `gst_inward_reverse_charge` | 3.1 (d), kept for reference, not in turnover |
| `gst_non_gst` | 3.1 (e) |
| `gst_turnover` | (a) + (b) + (c) + (e). Only when (a) was read. A missing (b), (c) or (e) row counts as nil and drops confidence to medium, and the source says which |
| `gst_itc_net` | 4 (C) |
| `gst_interest`, `gst_late_fee` | 5.1 |

## Checks

- On one return: GSTIN check digit; interest or late fee paid.
- Across returns (`lib/performance/monthly.ts`): GSTINs under more than one PAN; months missing between a GSTIN's first and last return (that month's total stays blank); months that paid interest or a late fee in a GST year; two returns for the same GSTIN and month that disagree (the later save wins).
- Against books (`lib/performance/gstBridge.ts`): revenue from operations, standalone where on file, against twelve months of GST turnover. The whole difference shows as "not yet explained" until bridge items are named or GSTR-9C is read.

## Not yet proved on real returns

The JSON layout follows the portal's published field names and the PDF reader follows the printed table labels. Both are tested on made-up returns only (`tests/sentinel/fixtures/gst/make.ts`). Before relying on it, read one real JSON and one real PDF and compare every figure with the portal.
