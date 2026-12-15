// Sentinel - the Power BI kit: the star schema as CSV files, a TMDL script that builds the whole model (tables, types, sort
// orders, relationships and DAX measures) when pasted into Power BI Desktop's TMDL view, the measures again as plain DAX for
// anyone building by hand, and a Read me with both routes. The CSVs and the script are written from the same TABLES list.

import JSZip from "jszip";
import { buildStarSchema, RELATIONSHIPS, TABLES, tableCsv, type ColType, type StarInput, type TableSpec } from "./starSchema";

export type Measure = { table: string; name: string; expression: string; format: string; description: string };

/** Ratios add up only the years or months where every input is present, so one missing figure never turns into a zero. */
export const MEASURES: Measure[] = [
  { table: "FactAnnual", name: "Total Sales", format: "#,##0.00", description: "Revenue from operations, from the filings.", expression: "SUM ( FactAnnual[Sales] )" },
  { table: "FactAnnual", name: "Sales YoY %", format: "0.0%", description: "Against the fiscal year before. Blank when the year before has no sales on file.", expression: [
    "VAR y = MAX ( DimDate[FiscalYear] )",
    "VAR cur = [Total Sales]",
    "VAR prev = CALCULATE ( [Total Sales], ALL ( DimDate ), DimDate[FiscalYear] = y - 1 )",
    "RETURN IF ( NOT ISBLANK ( cur ) && prev > 0, DIVIDE ( cur, prev ) - 1 )",
  ].join("\n") },
  { table: "FactAnnual", name: "Gross Margin %", format: "0.0%", description: "(Sales - cost of goods sold) / sales, over years that have both.", expression: [
    "VAR t = FILTER ( FactAnnual, NOT ISBLANK ( FactAnnual[Sales] ) && NOT ISBLANK ( FactAnnual[CostOfGoodsSold] ) )",
    "RETURN DIVIDE ( SUMX ( t, FactAnnual[Sales] - FactAnnual[CostOfGoodsSold] ), SUMX ( t, FactAnnual[Sales] ) )",
  ].join("\n") },
  { table: "FactAnnual", name: "EBITDA Margin %", format: "0.0%", description: "EBITDA / sales, over years that have both.", expression: [
    "VAR t = FILTER ( FactAnnual, NOT ISBLANK ( FactAnnual[Sales] ) && NOT ISBLANK ( FactAnnual[EBITDA] ) )",
    "RETURN DIVIDE ( SUMX ( t, FactAnnual[EBITDA] ), SUMX ( t, FactAnnual[Sales] ) )",
  ].join("\n") },
  { table: "FactAnnual", name: "EBITDA after Rent", format: "#,##0.00", description: "EBITDA less lease payments from the cash flow, over years that have both.", expression: [
    "VAR t = FILTER ( FactAnnual, NOT ISBLANK ( FactAnnual[EBITDA] ) && NOT ISBLANK ( FactAnnual[LeasePayments] ) )",
    "RETURN IF ( COUNTROWS ( t ) > 0, SUMX ( t, FactAnnual[EBITDA] - FactAnnual[LeasePayments] ) )",
  ].join("\n") },
  { table: "FactAnnual", name: "Rent % of Sales", format: "0.0%", description: "Lease payments / sales, over years that have both.", expression: [
    "VAR t = FILTER ( FactAnnual, NOT ISBLANK ( FactAnnual[Sales] ) && NOT ISBLANK ( FactAnnual[LeasePayments] ) )",
    "RETURN DIVIDE ( SUMX ( t, FactAnnual[LeasePayments] ), SUMX ( t, FactAnnual[Sales] ) )",
  ].join("\n") },
  { table: "FactAnnual", name: "Fixed-charge Cover", format: "0.00\"x\"", description: "EBITDA / (finance costs + lease payments). Lease interest is in both, so this reads slightly low on purpose.", expression: [
    "VAR t = FILTER ( FactAnnual, NOT ISBLANK ( FactAnnual[EBITDA] ) && NOT ISBLANK ( FactAnnual[FinanceCosts] ) && NOT ISBLANK ( FactAnnual[LeasePayments] ) )",
    "RETURN DIVIDE ( SUMX ( t, FactAnnual[EBITDA] ), SUMX ( t, FactAnnual[FinanceCosts] + FactAnnual[LeasePayments] ) )",
  ].join("\n") },
  { table: "FactQuarterly", name: "Quarterly Sales", format: "#,##0.00", description: "Sales from the filed quarterly results.", expression: "SUM ( FactQuarterly[Sales] )" },
  { table: "FactGstMonthly", name: "GST Turnover", format: "#,##0.00", description: "GSTR-3B 3.1 (a)+(b)+(c)+(e), taxable value, all GSTINs in the filter.", expression: "SUM ( FactGstMonthly[Turnover] )" },
  { table: "FactGstMonthly", name: "GST Same Month LY %", format: "0.0%", description: "One month against the same month a year before.", expression: [
    "VAR m = MAX ( DimDate[MonthIndex] )",
    "VAR prev = CALCULATE ( [GST Turnover], ALL ( DimDate ), DimDate[MonthIndex] = m - 12 )",
    "RETURN IF ( HASONEVALUE ( DimDate[MonthIndex] ) && prev > 0, DIVIDE ( [GST Turnover], prev ) - 1 )",
  ].join("\n") },
  { table: "FactGstMonthly", name: "GST TTM", format: "#,##0.00", description: "Trailing twelve months. Blank unless all twelve months have a return on file.", expression: [
    "VAR m = MAX ( DimDate[MonthIndex] )",
    "VAR months = CALCULATE ( DISTINCTCOUNT ( FactGstMonthly[MonthStart] ), ALL ( DimDate ), DimDate[MonthIndex] > m - 12, DimDate[MonthIndex] <= m )",
    "RETURN IF ( months = 12, CALCULATE ( [GST Turnover], ALL ( DimDate ), DimDate[MonthIndex] > m - 12, DimDate[MonthIndex] <= m ) )",
  ].join("\n") },
  { table: "FactGstMonthly", name: "GST 12-Month MA", format: "#,##0.00", description: "Twelve-month moving average: GST TTM / 12.", expression: "DIVIDE ( [GST TTM], 12 )" },
  { table: "FactGstMonthly", name: "GST YTD", format: "#,##0.00", description: "Fiscal year to date, up to the last month in the filter.", expression: [
    "VAR fy = MAX ( DimDate[FiscalYear] )",
    "VAR fm = MAX ( DimDate[FiscalMonthNo] )",
    "RETURN CALCULATE ( [GST Turnover], ALL ( DimDate ), DimDate[FiscalYear] = fy, DimDate[FiscalMonthNo] <= fm )",
  ].join("\n") },
  { table: "FactGstMonthly", name: "GST YTD vs Last YTD %", format: "0.0%", description: "This year to date against the same months last year.", expression: [
    "VAR fy = MAX ( DimDate[FiscalYear] )",
    "VAR fm = MAX ( DimDate[FiscalMonthNo] )",
    "VAR prev = CALCULATE ( [GST Turnover], ALL ( DimDate ), DimDate[FiscalYear] = fy - 1, DimDate[FiscalMonthNo] <= fm )",
    "RETURN IF ( prev > 0, DIVIDE ( [GST YTD], prev ) - 1 )",
  ].join("\n") },
  { table: "FactGstMonthly", name: "GST Festive Season", format: "#,##0.00", description: "October and November.", expression: "CALCULATE ( [GST Turnover], DimDate[IsFestive] = TRUE () )" },
  { table: "FactGstYear", name: "Books vs GST Gap %", format: "0.0%", description: "(Books revenue - GST turnover) / books revenue, years with all twelve months only. The gap is not yet explained by any bridge item.", expression: "DIVIDE ( SUM ( FactGstYear[Gap] ), SUM ( FactGstYear[BooksRevenue] ) )" },
  { table: "FactStockMonthly", name: "Drawing Power Used %", format: "0.0%", description: "Outstanding / drawing power, over the months in the filter that have both. Above 100% the account is drawn beyond what the stock supports.", expression: [
    "VAR t = FILTER ( FactStockMonthly, NOT ISBLANK ( FactStockMonthly[DrawingPower] ) && NOT ISBLANK ( FactStockMonthly[Outstanding] ) )",
    "RETURN DIVIDE ( SUMX ( t, FactStockMonthly[Outstanding] ), SUMX ( t, FactStockMonthly[DrawingPower] ) )",
  ].join("\n") },
  { table: "FactStockMonthly", name: "DP Headroom", format: "#,##0.00", description: "Drawing power - outstanding, at the last month in the filter that has both. Negative means drawn beyond drawing power.", expression: [
    "VAR t = FILTER ( FactStockMonthly, NOT ISBLANK ( FactStockMonthly[DrawingPower] ) && NOT ISBLANK ( FactStockMonthly[Outstanding] ) )",
    "VAR lastMonth = MAXX ( t, FactStockMonthly[MonthStart] )",
    "RETURN IF ( NOT ISBLANK ( lastMonth ), SUMX ( FILTER ( t, FactStockMonthly[MonthStart] = lastMonth ), FactStockMonthly[DrawingPower] - FactStockMonthly[Outstanding] ) )",
  ].join("\n") },
  { table: "FactStockMonthly", name: "DP Used (Worked) %", format: "0.0%", description: "Outstanding / drawing power to use (Sentinel's working from the facility terms, capped at the limit), over the months that have both. Above 100% the account is drawn beyond it.", expression: [
    "VAR t = FILTER ( FactStockMonthly, NOT ISBLANK ( FactStockMonthly[DrawingPowerToUse] ) && NOT ISBLANK ( FactStockMonthly[Outstanding] ) )",
    "RETURN DIVIDE ( SUMX ( t, FactStockMonthly[Outstanding] ), SUMX ( t, FactStockMonthly[DrawingPowerToUse] ) )",
  ].join("\n") },
  { table: "FactStockMonthly", name: "Borrower DP over Working %", format: "0.0%", description: "The borrower's drawing power / Sentinel's working - 1, over the months that have both. Above zero the borrower claims more than the terms give.", expression: [
    "VAR t = FILTER ( FactStockMonthly, NOT ISBLANK ( FactStockMonthly[DrawingPower] ) && FactStockMonthly[DrawingPowerWorked] > 0 )",
    "VAR w = SUMX ( t, FactStockMonthly[DrawingPowerWorked] )",
    "RETURN IF ( w > 0, DIVIDE ( SUMX ( t, FactStockMonthly[DrawingPower] ), w ) - 1 )",
  ].join("\n") },
  { table: "FactStockMonthly", name: "Debtors over 90 Days %", format: "0.0%", description: "Receivables over 90 days / receivables, over the months that have both.", expression: [
    "VAR t = FILTER ( FactStockMonthly, NOT ISBLANK ( FactStockMonthly[Receivables] ) && NOT ISBLANK ( FactStockMonthly[ReceivablesOver90] ) )",
    "RETURN DIVIDE ( SUMX ( t, FactStockMonthly[ReceivablesOver90] ), SUMX ( t, FactStockMonthly[Receivables] ) )",
  ].join("\n") },
  { table: "FactBankMonthly", name: "Sales Routing %", format: "0.0%", description: "Receipts from customers / GST sales incl. tax, whole months with both only. It sees only the accounts on file, so a low figure may mean another account.", expression: "DIVIDE ( SUM ( FactBankMonthly[RoutedCustomerCredits] ), SUM ( FactBankMonthly[RoutedGstSales] ) )" },
  { table: "FactBankMonthly", name: "Cash Withdrawal %", format: "0.0%", description: "Cash withdrawals / debits, over the months that have both.", expression: [
    "VAR t = FILTER ( FactBankMonthly, NOT ISBLANK ( FactBankMonthly[Debits] ) && NOT ISBLANK ( FactBankMonthly[CashWithdrawals] ) )",
    "RETURN DIVIDE ( SUMX ( t, FactBankMonthly[CashWithdrawals] ), SUMX ( t, FactBankMonthly[Debits] ) )",
  ].join("\n") },
  { table: "FactGstr1Monthly", name: "B2C Share %", format: "0.0%", description: "B2C / (B2B + B2C), from GSTR-1.", expression: "DIVIDE ( SUM ( FactGstr1Monthly[B2C] ), SUM ( FactGstr1Monthly[B2B] ) + SUM ( FactGstr1Monthly[B2C] ) )" },
  { table: "FactGstr1Monthly", name: "Credit Notes %", format: "0.0%", description: "Credit notes / (B2B + B2C + exports + debit notes), from GSTR-1.", expression: "DIVIDE ( SUM ( FactGstr1Monthly[CreditNotes] ), SUM ( FactGstr1Monthly[B2B] ) + SUM ( FactGstr1Monthly[B2C] ) + SUM ( FactGstr1Monthly[Exports] ) + SUM ( FactGstr1Monthly[DebitNotes] ) )" },
  { table: "FactGstr1Monthly", name: "Amended Later %", format: "0.0%", description: "Revised value of invoices and notes that later GSTR-1 returns amended, each counted positive, / (B2B + B2C + exports) of the months amended. Blank where no return was read for amendments.", expression: "DIVIDE ( SUM ( FactGstr1Monthly[AmendedGross] ), SUM ( FactGstr1Monthly[B2B] ) + SUM ( FactGstr1Monthly[B2C] ) + SUM ( FactGstr1Monthly[Exports] ) )" },
  { table: "FactGstr1Ranked", name: "Top-10 Buyer Share %", format: "0.0%", description: "The ten largest buyers' share of the year's GSTR-1 sales. Blank unless one financial year is in the filter.", expression: "IF ( HASONEVALUE ( FactGstr1Ranked[Period] ), CALCULATE ( SUM ( FactGstr1Ranked[Share] ), FactGstr1Ranked[Kind] = \"Buyer\", FactGstr1Ranked[Rank] <= 10 ) )" },
  { table: "FactCovenantTest", name: "Covenants Breached", format: "0", description: "Covenant tests in the filter whose status is Breach. With one year in the filter, the covenants breached that year.", expression: "CALCULATE ( COUNTROWS ( FactCovenantTest ), FactCovenantTest[Status] = \"Breach\" )" },
  { table: "FactCovenantTest", name: "Tightest Headroom %", format: "0.0%", description: "The least room left on any covenant test in the filter; negative once a covenant is breached.", expression: "MINX ( FILTER ( FactCovenantTest, NOT ISBLANK ( FactCovenantTest[Headroom] ) ), FactCovenantTest[Headroom] )" },
  { table: "FactStoreYear", name: "Same-store Growth %", format: "0.0%", description: "Like-for-like sales / the same stores a year before - 1, from the store MIS.", expression: [
    "VAR t = FILTER ( FactStoreYear, NOT ISBLANK ( FactStoreYear[LikeForLikeSales] ) && FactStoreYear[LikeForLikePrior] > 0 )",
    "RETURN IF ( COUNTROWS ( t ) > 0, DIVIDE ( SUMX ( t, FactStoreYear[LikeForLikeSales] ), SUMX ( t, FactStoreYear[LikeForLikePrior] ) ) - 1 )",
  ].join("\n") },
  { table: "FactStoreYear", name: "MIS vs Audited %", format: "0.0%", description: "Store MIS sales / audited revenue from operations - 1, whole years with both only.", expression: [
    "VAR t = FILTER ( FactStoreYear, FactStoreYear[WholeYear] && FactStoreYear[AuditedRevenue] > 0 )",
    "RETURN IF ( COUNTROWS ( t ) > 0, DIVIDE ( SUMX ( t, FactStoreYear[MisSales] ), SUMX ( t, FactStoreYear[AuditedRevenue] ) ) - 1 )",
  ].join("\n") },
  { table: "FactFindings", name: "Open Findings", format: "0", description: "Findings in the finding state.", expression: "CALCULATE ( COUNTROWS ( FactFindings ), FactFindings[State] = \"finding\" )" },
  { table: "FactFindings", name: "High Findings", format: "0", description: "Findings of high severity.", expression: "CALCULATE ( COUNTROWS ( FactFindings ), FactFindings[State] = \"finding\", FactFindings[Severity] = \"high\" )" },
];

const TMDL_TYPE: Record<ColType, string> = { text: "string", date: "dateTime", decimal: "double", int: "int64", bool: "boolean" };
const M_TYPE: Record<ColType, string> = { text: "type text", date: "type date", decimal: "type number", int: "Int64.Type", bool: "type logical" };
const q = (name: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
const tabs = (n: number) => "\t".repeat(n);

export function tableTmdl(spec: TableSpec, measures: Measure[] = MEASURES): string {
  const out: string[] = [`${tabs(1)}table ${q(spec.name)}`, `${tabs(2)}description: ${spec.description}`, ""];
  for (const m of measures.filter((x) => x.table === spec.name)) {
    const lines = m.expression.split("\n");
    if (lines.length === 1) out.push(`${tabs(2)}measure ${q(m.name)} = ${lines[0]}`);
    else out.push(`${tabs(2)}measure ${q(m.name)} =`, ...lines.map((l) => `${tabs(4)}${l}`));
    out.push(`${tabs(3)}formatString: ${m.format}`, `${tabs(3)}description: ${m.description}`, "");
  }
  for (const c of spec.columns) {
    out.push(`${tabs(2)}column ${q(c.name)}`, `${tabs(3)}dataType: ${TMDL_TYPE[c.type]}`);
    if (c.format) out.push(`${tabs(3)}formatString: ${c.format}`);
    if (c.hidden) out.push(`${tabs(3)}isHidden`);
    out.push(`${tabs(3)}summarizeBy: ${c.type === "decimal" && !c.noSum && !c.name.endsWith("Days") && c.name !== "SameStoreGrowthPrinted" && c.name !== "EBITDAMargin" && c.name !== "SalesPerSqftRupees" ? "sum" : "none"}`);
    if (c.sortBy) out.push(`${tabs(3)}sortByColumn: ${q(c.sortBy)}`);
    out.push(`${tabs(3)}sourceColumn: ${c.name}`, "");
  }
  const types = spec.columns.map((c) => `{"${c.name}", ${M_TYPE[c.type]}}`).join(", ");
  out.push(
    `${tabs(2)}partition ${q(spec.name)} = m`,
    `${tabs(3)}mode: import`,
    `${tabs(3)}source =`,
    `${tabs(5)}let`,
    `${tabs(5)}    Source = Csv.Document(File.Contents(DataFolder & "${spec.name}.csv"), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),`,
    `${tabs(5)}    Promoted = Table.PromoteHeaders(Source, [PromoteAllScalars = true]),`,
    `${tabs(5)}    Typed = Table.TransformColumnTypes(Promoted, {${types}}, "en-US")`,
    `${tabs(5)}in`,
    `${tabs(5)}    Typed`,
    "",
  );
  return out.join("\n");
}

/** The whole model as one TMDL script, for Power BI Desktop's TMDL view (paste, then Apply). The portfolio kit passes its own tables. */
export function modelTmdl(tables: TableSpec[] = TABLES, relationships: { from: string; to: string }[] = RELATIONSHIPS, measures: Measure[] = MEASURES): string {
  const parts = [
    "createOrReplace",
    "",
    `${tabs(1)}expression DataFolder = "C:\\Sentinel\\data\\" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = true]`,
    `${tabs(2)}description: The folder holding the Sentinel CSV files, ending in a backslash.`,
    "",
    ...tables.map((t) => tableTmdl(t, measures)),
    ...relationships.map((r, i) => [`${tabs(1)}relationship sentinel_rel_${i + 1}`, `${tabs(2)}fromColumn: ${r.from}`, `${tabs(2)}toColumn: ${r.to}`, ""].join("\n")),
  ];
  return parts.join("\n");
}

/** The measures as plain DAX, to paste one at a time with New measure. */
export function measuresDax(measures: Measure[] = MEASURES): string {
  return measures.map((m) => `-- ${m.table}: ${m.description}\n-- Format: ${m.format}\n${m.name} =\n${m.expression}\n`).join("\n");
}

export type KitInput = StarInput & { company: string; unitLabel: string; generatedOn: string };

export function readme(input: KitInput, counts: Record<string, number>): string {
  const rel = RELATIONSHIPS.map((r) => `- ${r.from} to ${r.to} (many to one, single direction)`).join("\n");
  const tables = TABLES.map((t) => `- **${t.name}** (${counts[t.name] ?? 0} rows): ${t.description}`).join("\n");
  return `# Sentinel Power BI kit: ${input.company}

Made ${input.generatedOn}. Amounts are in ${input.unitLabel}, except SalesPerSqftRupees (rupees a year). Shares are
fractions (0.15 is 15%). A blank cell means the figure was not read; it is never zero. Stock statements, bank statements,
GSTR-1 and store MIS are the borrower's own documents; their tables are empty when none is on file.

## Tables

${tables}

Relationships:

${rel}

DimDate is one row per month, so it is not marked as a date table. The measures use its MonthIndex and FiscalYear
columns for year-on-year, trailing and year-to-date figures instead of Power BI's day-level time functions.

## Route 1: build the model from the script (Power BI Desktop with TMDL view)

1. Unzip this kit, for example to C:\\Sentinel. The CSV files are in C:\\Sentinel\\data.
2. Open Power BI Desktop with a blank report and go to TMDL view (the fourth icon on the left).
3. Open model\\Sentinel_model.tmdl in Notepad, copy all of it, paste it into TMDL view, and press Apply.
4. Go to Transform data > Edit parameters and set DataFolder to the folder with the CSV files, ending in a
   backslash (C:\\Sentinel\\data\\).
5. Press Refresh. The tables, sort orders, relationships and ${MEASURES.length} measures are now in the model.
6. Build the pages in the next section, then File > Export > Power BI template to save it as a .pbit. Next time,
   open the .pbit and point DataFolder at a new export.

If your Power BI Desktop has no TMDL view, turn it on under File > Options and settings > Options > Preview
features, or use route 2.

## Route 2: by hand

1. Get data > Text/CSV, once for each file in data. Load each one under its own name (DimDate, FactAnnual...).
2. In Model view, draw the relationships listed above.
3. Sort DimDate[MonthLabel] by MonthIndex, DimDate[Month] by MonthNo and DimDate[FiscalYearLabel] by FiscalYear.
4. Add each measure in model\\measures.dax with New measure, on the table the comment names, with its format.

## Suggested pages

1. Executive overview: cards for Total Sales, Sales YoY %, GST TTM, Gross Margin %, EBITDA after Rent and
   Fixed-charge Cover; clustered columns of Total Sales by DimDate[FiscalYearLabel]; a line of EBITDA Margin %.
2. Margins and rent: columns of EBITDA Margin % and Rent % of Sales by year; Fixed-charge Cover by year.
3. Monthly sales and GST: columns of GST Turnover by DimDate[MonthLabel] with GST 12-Month MA as a line; a
   matrix of GST Same Month LY % with Month on rows and FiscalYearLabel on columns; GST Turnover by
   DimGstin[State]; a table of FactGstYear with Books vs GST Gap %.
4. Working capital: a line of FactStockMonthly[DrawingPower], [Limit] and [Outstanding] by DimDate[MonthLabel];
   cards for Drawing Power Used % and DP Headroom; a line of Debtors over 90 Days %.
5. Bank and routing: columns of FactBankMonthly[CustomerCredits] and [GstSalesInclTax] by month; lines of Sales
   Routing % and Cash Withdrawal %; a table of months with ReturnedOwn above zero.
6. Buyers and mix: stacked columns of FactGstr1Monthly[B2B], [B2C] and [Exports] by month; a bar of
   FactGstr1Ranked[TaxableValue] by Name filtered to Kind = Buyer and one Period; a card for Top-10 Buyer Share %;
   a map or bar of Kind = State.
7. Stores: Same-store Growth % and MIS vs Audited % by FactStoreYear[Period]; a table of FactStoreRank for one
   Period, with Sales, Growth, SalesPerSqftRupees and LikeForLike.
8. Evidence: a table of FactFindings filtered to State = finding, with Severity, Title, Threshold and Source.

Keep column and bar axes starting at zero (Format > Y axis > Start = 0), and label a part year as YTD.

## Checked and not checked

The CSV files and measures were tested by Sentinel's own tests against made-up figures. The TMDL script follows
Microsoft's published TMDL format but has not been opened in Power BI Desktop yet, so check step 3 on first use and
fall back to route 2 if Apply reports an error.
`;
}

export async function buildPowerBiKit(input: KitInput): Promise<{ zip: Buffer; counts: Record<string, number> }> {
  const tables = buildStarSchema(input);
  const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
  const zip = new JSZip();
  // No byte-order mark: the script reads the files as UTF-8 already, and a mark would end up in the first header.
  for (const spec of TABLES) zip.file(`data/${spec.name}.csv`, tableCsv(spec, tables[spec.name] ?? []));
  zip.file("model/Sentinel_model.tmdl", modelTmdl());
  zip.file("model/measures.dax", measuresDax());
  zip.file("README.md", readme(input, counts));
  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { zip: buffer, counts };
}
