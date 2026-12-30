# Retail performance metrics

Every metric Sentinel shows on the Performance pages, in the Excel performance workbook and in the Power BI kit
is defined here once. The code in `app/sentinel/lib/performance/` follows these definitions; a test names the
row it checks. Each metric is computed, never estimated by a model. A blank stays blank: a metric whose inputs
are missing is shown as "not read", never as zero.

Periods follow the company's fiscal year (`fiscal_year_start_month`, April for most Indian companies). FY26 is
April 2025 to March 2026. A year that is not complete is labelled YTD with its months, for example
"FY27 YTD (Apr-Sep)", and is never compared with a full year.

## Sales and growth

| Key | Name | Formula | Grain | Source |
| --- | --- | --- | --- | --- |
| `sales` | Sales | Revenue from operations (books) or comparable GST turnover (GST, see below) | month, quarter, year | Statements, GSTR-3B |
| `yoy_pct` | YoY growth | (period / same period last year) - 1 | quarter, year, month | Same source both years |
| `same_month_ly_pct` | Same month last year | (month / same month a year earlier) - 1 | month | GSTR-3B, stock statement, MIS |
| `ttm_sales` | Trailing twelve months | Sum of the last 12 months, or the last 4 quarters | month, quarter | Monthly facts or quarterly statements |
| `ma12_sales` | 12-month moving average | ttm_sales / 12, shown from the 12th month on | month | Monthly facts |
| `ytd_sales` | Year to date | Sum from the fiscal year's first month to the month shown | month | Monthly facts |
| `ytd_vs_ly_pct` | YTD against last YTD | (ytd / same months last year) - 1 | month | Monthly facts |
| `festive_pct` | Festive window growth | (Oct + Nov) / (Oct + Nov a year earlier) - 1. Diwali moves between the two months, so they are always read together | year | Monthly facts |

## GST turnover

| Key | Name | Formula | Source |
| --- | --- | --- | --- |
| `gst_turnover` | Comparable GST turnover | GSTR-3B table 3.1 rows (a) taxable + (b) zero rated + (c) nil and exempt + (e) non-GST, taxable values only, all GSTINs of the borrower's PAN | GSTR-3B |
| `gst_gap_pct` | GST gap | (audited revenue from operations - gst_turnover after bridge items) / audited revenue | GSTR-3B, statements |
| Bridge items | Reconciling lines | Supplies between the company's own GSTINs (counted in GST, not in consolidated revenue), non-GST income in revenue, credit note timing, gift voucher redemptions, Ind AS 115 deferrals, export and SEZ timing | GSTR-9C where filed, else named by the analyst |

## Margins and rent

| Key | Name | Formula | Source |
| --- | --- | --- | --- |
| `gross_margin_pct` | Gross margin | (sales - cost of goods sold) / sales. COGS = purchases of stock in trade + materials consumed + change in inventories | Statements, workingCapital note reader |
| `ebitda_margin_pct` | EBITDA margin as reported | EBITDA / sales | Statements |
| `ebitda_after_rent` | EBITDA after rent | EBITDA - lease payments (principal + interest on lease liabilities, from the cash flow or the lease note) | Statements, leases note reader |
| `rent_pct_sales` | Rent as % of sales | lease payments / sales | Leases note reader |
| `fixed_charge_cover` | Fixed-charge cover | EBITDA / (finance costs + total lease payments from the cash flow). Lease interest sits in both, so this reads slightly low: conservative on purpose, because the cash-flow split between principal and interest is not printed the same way in every report | Statements, leases note reader |

## Working capital

| Key | Name | Formula | Source |
| --- | --- | --- | --- |
| `inventory_days` | Inventory days | inventory / COGS x days in period (365, or the month's days for monthly) | Statements, stock statements |
| `payables_days` | Payables days | trade payables / COGS x days in period | Statements, stock statements |
| `stock_vs_audited_pct` | March stock against audited inventory | (stock statement inventory at year end / audited inventory) - 1 | Stock statement, statements |
| `dp_used_pct` | Drawing power used | outstanding / drawing power | Stock statement |

## Stores

| Key | Name | Formula | Source |
| --- | --- | --- | --- |
| `store_count` | Stores | As printed at year end | Annual report, MIS |
| `retail_area_sqft` | Retail area | As printed, converted to sq ft (lakh and million sq ft read) | Annual report, MIS |
| `sales_per_sqft` | Sales per sq ft | sales / average of opening and closing area. A first year with no opening area uses closing area and is flagged | Statements, stores note |
| `sssg_pct` | Same-store growth | Printed by the company, or computed in P9: sales growth of stores open in all 12 months of both years | Annual report, store MIS |

## Cash and routing (P7)

| Key | Name | Formula | Source |
| --- | --- | --- | --- |
| `routing_ratio` | Sales routing | bank credits from customers / GST sales including tax, per month | Bank statements, GSTR-3B |
| `cash_withdrawal_pct` | Cash withdrawals | cash withdrawals / total debits | Bank statements |
| `conduct_status` | Account conduct | days the drawn accounts stay continuously above the lower of the working capital limits and drawing power: SMA-1 from 30, SMA-2 from 60, out of order from 90; also out of order after 90 days with no credits, or credits short of interest charged over 90 days (RBI stressed assets directions para 15, IRACP directions para 5(7)) | Bank statements, facility terms, stock statements |

## Mix and buyers (P8)

| Key | Name | Formula | Source |
| --- | --- | --- | --- |
| `top10_b2b_share` | Top ten B2B buyers | taxable value to the ten largest B2B GSTINs / total taxable value | GSTR-1 |
| `b2c_share` | B2C share | B2C taxable value / total taxable value | GSTR-1 |
| `buyer_gross_retention` | Sales kept | last year's B2B sales to buyers (GSTIN) who bought again this year / all last year's B2B sales to named buyers, over the months of the year both years have on file | GSTR-1 b2b, cdnr |
| `buyer_net_retention` | Net retention | what last year's buyers bought this year / what they bought last year, same months | GSTR-1 b2b, cdnr |
| `credit_note_pct` | Credit notes | credit note taxable value / gross taxable value | GSTR-1 |
| `amended_later_pct` | Amended later | revised value of a month's invoices and notes that later returns amended, each counted positive / that month's B2B + B2C + exports. The original value is not in the amendment, so this measures how much was rewritten, not by how much | GSTR-1 amendment tables |
