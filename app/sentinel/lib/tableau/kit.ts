// Sentinel - the Tableau kit for one company: the same CSV files as the Power BI kit (one per fact table), a Tableau workbook
// that connects to each of them with the ratio measures as calculated fields and seven starter sheets, and a Read me.
// Every figure comes from buildStarSchema, so the Tableau and Power BI kits cannot disagree. Plain ASCII.

import JSZip from "jszip";
import { buildStarSchema, TABLES, tableCsv, type StarInput, type TableSpec } from "../powerbi/starSchema";
import { buildTwb, TWB_VERSION, type SheetSpec, type TableauCalc } from "./workbook";

/** Tableau gets months from the date itself, so the month table that Power BI needs is left out. */
export const TABLEAU_TABLES: TableSpec[] = TABLES.filter((t) => t.name !== "DimDate");

export const CAPTIONS: Record<string, string> = {
  DimGstin: "GSTINs",
  FactAnnual: "Annual results",
  FactQuarterly: "Quarterly results",
  FactGstMonthly: "GST monthly (GSTR-3B)",
  FactGstYear: "Books vs GST by year",
  FactStockMonthly: "Stock statements",
  FactBankMonthly: "Bank statements",
  FactGstr1Monthly: "GSTR-1 monthly",
  FactGstr1Ranked: "GSTR-1 buyers and states",
  FactStoreYear: "Store MIS by year",
  FactStoreRank: "Store MIS by store",
  FactCovenantTest: "Covenant tests",
  FactFindings: "Findings",
};

const both = (a: string, b: string) => `NOT ISNULL([${a}]) AND NOT ISNULL([${b}])`;
const ratioOverBoth = (num: string, den: string, cond: string) => `SUM(IF ${cond} THEN ${num} END) / SUM(IF ${cond} THEN ${den} END)`;

/** The Power BI kit's ratio measures in Tableau's language. Each ratio adds up only the rows that have every input, as there. */
export const CALCS: TableauCalc[] = [
  { table: "FactAnnual", name: "Gross Margin %", percent: true, description: "(Sales - cost of goods sold) / sales, over years that have both.", formula: ratioOverBoth("[Sales] - [CostOfGoodsSold]", "[Sales]", both("Sales", "CostOfGoodsSold")) },
  { table: "FactAnnual", name: "EBITDA Margin %", percent: true, description: "EBITDA / sales, over years that have both.", formula: ratioOverBoth("[EBITDA]", "[Sales]", both("Sales", "EBITDA")) },
  { table: "FactAnnual", name: "EBITDA after Rent", description: "EBITDA less lease payments from the cash flow, over years that have both.", formula: `SUM(IF ${both("EBITDA", "LeasePayments")} THEN [EBITDA] - [LeasePayments] END)` },
  { table: "FactAnnual", name: "Rent % of Sales", percent: true, description: "Lease payments / sales, over years that have both.", formula: ratioOverBoth("[LeasePayments]", "[Sales]", both("Sales", "LeasePayments")) },
  { table: "FactAnnual", name: "Fixed-charge Cover", description: "EBITDA / (finance costs + lease payments). Lease interest is in both, so this reads slightly low on purpose.", formula: ratioOverBoth("[EBITDA]", "[FinanceCosts] + [LeasePayments]", `${both("EBITDA", "FinanceCosts")} AND NOT ISNULL([LeasePayments])`) },
  { table: "FactGstYear", name: "Books vs GST Gap %", percent: true, description: "(Books revenue - GST turnover) / books revenue, years with all twelve months only.", formula: "SUM([Gap]) / SUM([BooksRevenue])" },
  { table: "FactStockMonthly", name: "Drawing Power Used %", percent: true, description: "Outstanding / drawing power, over the months that have both. Above 100% the account is drawn beyond what the stock supports.", formula: ratioOverBoth("[Outstanding]", "[DrawingPower]", both("DrawingPower", "Outstanding")) },
  { table: "FactStockMonthly", name: "DP Headroom", description: "Drawing power - outstanding, for the months that have both. Negative means drawn beyond drawing power. Read it one month at a time.", formula: `SUM(IF ${both("DrawingPower", "Outstanding")} THEN [DrawingPower] - [Outstanding] END)` },
  { table: "FactStockMonthly", name: "DP Used (Worked) %", percent: true, description: "Outstanding / drawing power to use (Sentinel's working from the facility terms, capped at the limit), over the months that have both.", formula: ratioOverBoth("[Outstanding]", "[DrawingPowerToUse]", both("DrawingPowerToUse", "Outstanding")) },
  { table: "FactStockMonthly", name: "Borrower DP over Working %", percent: true, description: "The borrower's drawing power / Sentinel's working - 1, over the months that have both. Above zero the borrower claims more than the terms give.", formula: `${ratioOverBoth("[DrawingPower]", "[DrawingPowerWorked]", "NOT ISNULL([DrawingPower]) AND [DrawingPowerWorked] > 0")} - 1` },
  { table: "FactStockMonthly", name: "Debtors over 90 Days %", percent: true, description: "Receivables over 90 days / receivables, over the months that have both.", formula: ratioOverBoth("[ReceivablesOver90]", "[Receivables]", both("Receivables", "ReceivablesOver90")) },
  { table: "FactBankMonthly", name: "Sales Routing %", percent: true, description: "Receipts from customers / GST sales incl. tax, whole months with both only. It sees only the accounts on file.", formula: "SUM([RoutedCustomerCredits]) / SUM([RoutedGstSales])" },
  { table: "FactBankMonthly", name: "Cash Withdrawal %", percent: true, description: "Cash withdrawals / debits, over the months that have both.", formula: ratioOverBoth("[CashWithdrawals]", "[Debits]", both("Debits", "CashWithdrawals")) },
  { table: "FactGstr1Monthly", name: "B2C Share %", percent: true, description: "B2C / (B2B + B2C), from GSTR-1.", formula: "SUM([B2C]) / (ZN(SUM([B2B])) + ZN(SUM([B2C])))" },
  { table: "FactGstr1Monthly", name: "Credit Notes %", percent: true, description: "Credit notes / (B2B + B2C + exports + debit notes), from GSTR-1.", formula: "SUM([CreditNotes]) / (ZN(SUM([B2B])) + ZN(SUM([B2C])) + ZN(SUM([Exports])) + ZN(SUM([DebitNotes])))" },
  { table: "FactGstr1Monthly", name: "Amended Later %", percent: true, description: "Revised value of invoices and notes that later GSTR-1 returns amended / (B2B + B2C + exports) of the months amended.", formula: "SUM([AmendedGross]) / (ZN(SUM([B2B])) + ZN(SUM([B2C])) + ZN(SUM([Exports])))" },
  { table: "FactGstr1Ranked", name: "Top-10 Buyer Share %", percent: true, description: "The ten largest buyers' share of the year's GSTR-1 sales. Blank unless one financial year is in the view.", formula: 'IF COUNTD([Period]) = 1 THEN SUM(IF [Kind] = "Buyer" AND [Rank] <= 10 THEN [Share] END) END' },
  { table: "FactCovenantTest", name: "Covenants Breached", integer: true, description: "Covenant tests whose status is Breach.", formula: 'SUM(IF [Status] = "Breach" THEN 1 ELSE 0 END)' },
  { table: "FactCovenantTest", name: "Tightest Headroom %", percent: true, description: "The least room left on any covenant test in the view; negative once a covenant is breached.", formula: "MIN([Headroom])" },
  { table: "FactStoreYear", name: "Same-store Growth %", percent: true, description: "Like-for-like sales / the same stores a year before - 1, from the store MIS.", formula: `${ratioOverBoth("[LikeForLikeSales]", "[LikeForLikePrior]", "NOT ISNULL([LikeForLikeSales]) AND [LikeForLikePrior] > 0")} - 1` },
  { table: "FactStoreYear", name: "MIS vs Audited %", percent: true, description: "Store MIS sales / audited revenue from operations - 1, whole years with both only.", formula: `${ratioOverBoth("[MisSales]", "[AuditedRevenue]", "[WholeYear] AND [AuditedRevenue] > 0")} - 1` },
  { table: "FactFindings", name: "Open Findings", integer: true, description: "Findings in the finding state.", formula: 'SUM(IF [State] = "finding" THEN 1 ELSE 0 END)' },
  { table: "FactFindings", name: "High Findings", integer: true, description: "Findings of high severity.", formula: 'SUM(IF [State] = "finding" AND [Severity] = "high" THEN 1 ELSE 0 END)' },
];

export const SHEETS: SheetSpec[] = [
  { name: "Sales by year", table: "FactAnnual", mark: "Bar", dimension: "Period", measure: "sum:Sales" },
  { name: "EBITDA margin by year", table: "FactAnnual", mark: "Line", dimension: "Period", measure: "calc:EBITDA Margin %" },
  { name: "GST turnover by month", table: "FactGstMonthly", mark: "Bar", dimension: "month:MonthStart", measure: "sum:Turnover" },
  { name: "Drawing power used", table: "FactStockMonthly", mark: "Line", dimension: "month:MonthStart", measure: "calc:Drawing Power Used %" },
  { name: "Cash withdrawals", table: "FactBankMonthly", mark: "Line", dimension: "month:MonthStart", measure: "calc:Cash Withdrawal %" },
  { name: "Covenant headroom", table: "FactCovenantTest", mark: "Bar", dimension: "Covenant", measure: "calc:Tightest Headroom %", horizontal: true },
  { name: "Open findings", table: "FactFindings", mark: "Bar", dimension: "Severity", measure: "calc:Open Findings", horizontal: true },
];

export type TableauKitInput = StarInput & { company: string; unitLabel: string; generatedOn: string };

export function tableauReadme(input: TableauKitInput, counts: Record<string, number>): string {
  const tables = TABLEAU_TABLES.map((t) => `- **${CAPTIONS[t.name] ?? t.name}** (data\\${t.name}.csv, ${counts[t.name] ?? 0} rows): ${t.description}`).join("\n");
  const calcs = CALCS.map((k) => `- ${CAPTIONS[k.table] ?? k.table}: **${k.name}**. ${k.description}`).join("\n");
  const sheets = SHEETS.map((s) => `- ${s.name}`).join("\n");
  return `# Sentinel Tableau kit: ${input.company}

Made ${input.generatedOn}. Amounts are in ${input.unitLabel}, except SalesPerSqftRupees (rupees a year). Shares are
fractions (0.15 is 15%). A blank cell means the figure was not read; it is never zero. Stock statements, bank statements,
GSTR-1 and store MIS are the borrower's own documents; their files have a header and no rows when none is on file.
The CSV files are the same as in the Power BI kit.

## Open it

1. Unzip the kit, for example to C:\\Sentinel. Keep Sentinel.twb and the data folder side by side.
2. Open Sentinel.twb in Tableau Desktop ${TWB_VERSION.replace("26.", "2026.")} or later.
3. If Tableau says it cannot find a file, choose that CSV in the data folder. Each table is its own data source, so it may
   ask once for each.

## Data sources

${tables}

Each data source is one CSV file, with no joins. The fiscal year starts in month ${input.fyStartMonth}, set on each data source
(Data > Date Properties), so Tableau's fiscal years and quarters on MonthStart match Sentinel's. To compare two sources on
one sheet, blend them on MonthStart.

## Calculated fields

${calcs}

Year-on-year, trailing twelve months and year to date are not written as fields: add them to a sheet with Quick Table
Calculation (Year over Year Growth, Moving Calculation over 12 months, Running Total restarting every fiscal year).

## Starter sheets

${sheets}

Keep bar and column axes starting at zero, and label a part year as YTD.

## Checked and not checked

The workbook was checked against Tableau's published workbook schema (twb_2026.1.0.xsd from
github.com/tableau/tableau-document-schemas), and the CSV files and figures by Sentinel's own tests against made-up
figures. Tableau says the schema check does not prove a workbook opens: it does not check connections or formulas, and
the workbook has not been opened in Tableau yet. If it does not open, connect to the CSV files with Connect > Text file
and copy the calculated fields above.
`;
}

export async function buildTableauKit(input: TableauKitInput): Promise<{ zip: Buffer; twb: string; counts: Record<string, number> }> {
  const tables = buildStarSchema(input);
  const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
  const twb = buildTwb({ tables: TABLEAU_TABLES, captions: CAPTIONS, calcs: CALCS, sheets: SHEETS, fyStartMonth: input.fyStartMonth });
  const zip = new JSZip();
  for (const spec of TABLEAU_TABLES) zip.file(`data/${spec.name}.csv`, tableCsv(spec, tables[spec.name] ?? []));
  zip.file("Sentinel.twb", twb);
  zip.file("README.md", tableauReadme(input, counts));
  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { zip: buffer, twb, counts };
}
