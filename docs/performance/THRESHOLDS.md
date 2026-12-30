# Thresholds: starting assumptions

These are fixed before any real borrower file is read, so a result cannot shape its own rule (the same discipline
as the back-test). Every finding that uses one says "starting assumption" next to the number. They change only
by a pull request that says why.

| Check | Medium | High | Why this level |
| --- | --- | --- | --- |
| GST gap after bridge items | above 10% | above 25% | Bridge items rarely explain more than a few percent once named; a gap above a quarter of revenue means one of the two figures is wrong |
| Missing GSTR-3B month in a year asked for | 1 month | 3 months or more | A missing month breaks every trailing measure |
| Interest or late fee paid in GSTR-3B (table 5.1) | any month | 3 months or more in a year | RBI early warning item 13, delay in payment of dues |
| GSTIN whose PAN is not the borrower's | any | - | The turnover may belong to another entity |
| March stock statement against audited inventory | above 10% | above 25% | A stock statement above the audited figure suggests drawing power was inflated |
| Stock statement sales against GST sales, same months | above 10% | above 25% | Same reasoning as the GST gap |
| Inventory growing faster than sales | inventory days up 20% year on year | up 40% | RBI early warning item 25 |
| Sales routing (bank credits / GST sales incl. tax) | below 70% for 3 months running | below 50% for 3 months running | RBI early warning item 41 |
| Cash withdrawals | above 10% of debits in a month | above 25% | RBI early warning item 44 |
| GSTR-1 against GSTR-3B taxable supplies, same GSTIN and month | more than 2% apart | more than 10% apart | The two returns report the same sales; small gaps come from amendments and timing, a large one from tax declared in GSTR-1 but not paid in GSTR-3B (added in P8) |
| GSTR-1 amendments: revised value of a month's invoices and notes amended in later returns / that month's sales | above 5% | above 15% | Some amendments are routine corrections; rewriting a large part of a month's sales after filing changes the record a lender relied on (added with amendment reading) |
| GSTR-1 amendments to invoices or notes more than 6 months old | any | (medium only) | Late rewrites can move sales between years or between buyers |
| Ten largest B2B buyers' share of taxable value, in a year | above 50% | above 75% | A few buyers leaving would take most of the sales with them (added in P8) |
| Share of last year's B2B sales to buyers who bought again this year, over the months both years have on file | below 80% | below 60% | Sales that have to be won again every year are weaker security for working capital (added Dec 2026) |
| One buyer that did not buy again, as a share of last year's B2B sales | above 5% | (medium only) | A large customer gone is a question for the borrower: lost, or billed through another GSTIN (added Dec 2026) |
| GSTR-9C unreconciled turnover, or unreconciled ITC, as a share of audited turnover | above 1% | above 5% | The books and the GST returns tell different stories about sales or credit (added Dec 2026) |
| Credit notes as % of gross taxable value, in a year | above 5% | above 10% | Heavy returns or discounts after the sale, or sales booked and reversed (added in P8) |
| Same-store sales growth from the store MIS, in a year | below 0% | below -5% | Like-for-like stores selling less than a year earlier means growth is coming only from new stores (added in P9) |
| Store MIS sales for a year against audited revenue | more than 5% apart | more than 15% apart | The MIS is the borrower's own; online, franchise and other income explain a few percent, not more (added in P9) |
| Fixed-charge cover | below 1.5x | below 1.1x | Common sanction covenant floor for retail |
| Rent as % of sales | above 12% | above 18% | Indian organised retail usually runs 6 to 10% |
| Quarters do not add to the year | more than 1 crore apart | - | A reading check: Q4 is printed as the year minus nine months |
