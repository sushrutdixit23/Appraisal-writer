// Sentinel - the portfolio Power BI kit: every company the analyst owns in one model, so the whole book can be read and sliced by borrower.
// Each company's tables are the single-company star schema (starSchema.ts) with a Borrower column added; three portfolio tables sit beside
// them: DimBorrower, FactFacility (the facility terms) and FactAlert (the alert desk, with its clock). Amounts are all in Rs crore, because
// companies can be kept in different units. The model, the measures and the Read me come from the same lists as the CSV files.

import JSZip from "jszip";
import { turnaround, type Alert } from "../alerts";
import { KIND_LABEL, termsOn, type FacilityRow } from "../facilities";
import { MEASURES, measuresDax, modelTmdl, type Measure } from "./kit";
import { buildStarSchema, dimDateRows, RELATIONSHIPS, TABLES, tableCsv, type Row, type StarInput, type TableSpec } from "./starSchema";

export type PortfolioAlert = Pick<Alert, "title" | "source" | "check_id" | "indicator_code" | "severity" | "status" | "raised_at" | "due_at" | "checked_at">;

export type PortfolioBorrower = {
  company: string;
  sector: string | null;
  /** The company's own star input, with fromCrore the identity so every amount is in crore. */
  star: StarInput;
  facilities: FacilityRow[];
  alerts: PortfolioAlert[];
};

export type PortfolioInput = { borrowers: PortfolioBorrower[]; generatedOn: string; /** The month the portfolio's fiscal year starts; DimDate is built on it. */ fyStartMonth: number };

const AMT = "#,##0.00";
const BORROWER = { name: "Borrower", type: "text" as const };

/** The single-company tables, each with a Borrower column, then the three portfolio tables. DimDate is shared and has no Borrower. */
export const PORTFOLIO_TABLES: TableSpec[] = [
  ...TABLES.map((t) => (t.name === "DimDate" ? t : { ...t, columns: [BORROWER, ...t.columns] })),
  {
    name: "DimBorrower",
    description: "One row per company you own in Sentinel. Every fact table filters by it.",
    columns: [BORROWER, { name: "Sector", type: "text" }, { name: "FiscalYearStartMonth", type: "int" }, { name: "Facilities", type: "int" }, { name: "WorkingCapitalLimit", type: "decimal", format: AMT, noSum: true }],
  },
  {
    name: "FactFacility",
    description: "Each version of each facility's terms as entered, with the date it took effect. Current is TRUE for the version in force on the day the kit was made.",
    columns: [
      BORROWER,
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Facility", type: "text" },
      { name: "Lender", type: "text" },
      { name: "Kind", type: "text" },
      { name: "Limit", type: "decimal", format: AMT },
      { name: "EffectiveFrom", type: "date", format: "dd mmm yyyy" },
      { name: "ReviewDue", type: "date", format: "dd mmm yyyy" },
      { name: "DaysToReview", type: "int" },
      { name: "StockMargin", type: "decimal", format: "0.0%", noSum: true },
      { name: "DebtorsMargin", type: "decimal", format: "0.0%", noSum: true },
      { name: "DeductCreditors", type: "bool" },
      { name: "Current", type: "bool" },
    ],
  },
  {
    name: "FactAlert",
    description: "Every alert on the alert desk for these companies, with its clock: when it was raised, when it was due, when the checker closed it and whether that was in time.",
    columns: [
      BORROWER,
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Title", type: "text" },
      { name: "Source", type: "text" },
      { name: "Check", type: "text" },
      { name: "Indicator", type: "text" },
      { name: "Severity", type: "text" },
      { name: "Status", type: "text" },
      { name: "RaisedOn", type: "date", format: "dd mmm yyyy" },
      { name: "DueOn", type: "date", format: "dd mmm yyyy" },
      { name: "ClosedOn", type: "date", format: "dd mmm yyyy" },
      { name: "DaysAllowed", type: "int" },
      { name: "DaysTaken", type: "int" },
      { name: "InTime", type: "bool" },
      { name: "OverdueNow", type: "bool" },
    ],
  },
];

/** Each fact table to the shared DimDate, as in the single-company kit, and every table that carries a Borrower to DimBorrower. */
export const PORTFOLIO_RELATIONSHIPS: { from: string; to: string }[] = [
  ...RELATIONSHIPS,
  { from: "FactFacility.MonthStart", to: "DimDate.Date" },
  { from: "FactAlert.MonthStart", to: "DimDate.Date" },
  // DimGstin reaches DimBorrower through FactGstMonthly; a second path would be ambiguous, so it has none of its own.
  ...PORTFOLIO_TABLES.filter((t) => t.name.startsWith("Fact")).map((t) => ({ from: `${t.name}.Borrower`, to: "DimBorrower.Borrower" })),
];

export const PORTFOLIO_MEASURES: Measure[] = [
  ...MEASURES,
  { table: "DimBorrower", name: "Borrowers", format: "0", description: "Companies in the filter.", expression: "COUNTROWS ( DimBorrower )" },
  { table: "FactFacility", name: "Working Capital Limits", format: AMT, description: "Sanctioned working capital limits in force on the day the kit was made.", expression: "CALCULATE ( SUM ( FactFacility[Limit] ), FactFacility[Current], FactFacility[Kind] = \"Working capital\" )" },
  { table: "FactFacility", name: "Reviews Due in 60 Days", format: "0", description: "Facilities in force whose review falls within 60 days of the day the kit was made.", expression: "CALCULATE ( COUNTROWS ( FactFacility ), FactFacility[Current], FactFacility[DaysToReview] >= 0, FactFacility[DaysToReview] <= 60 )" },
  { table: "FactFacility", name: "Reviews Past Due", format: "0", description: "Facilities in force whose review date had passed on the day the kit was made.", expression: "CALCULATE ( COUNTROWS ( FactFacility ), FactFacility[Current], FactFacility[DaysToReview] < 0 )" },
  { table: "FactAlert", name: "Open Alerts", format: "0", description: "Alerts not yet closed or escalated.", expression: "CALCULATE ( COUNTROWS ( FactAlert ), FactAlert[Status] IN { \"open\", \"proposed\" } )" },
  { table: "FactAlert", name: "Overdue Alerts", format: "0", description: "Open alerts past their due date on the day the kit was made.", expression: "CALCULATE ( COUNTROWS ( FactAlert ), FactAlert[OverdueNow] )" },
  { table: "FactAlert", name: "Closed in Time %", format: "0.0%", description: "Of the alerts closed or escalated, the share signed off by the due date.", expression: [
    "VAR done = CALCULATE ( COUNTROWS ( FactAlert ), NOT ISBLANK ( FactAlert[InTime] ) )",
    "RETURN IF ( done > 0, DIVIDE ( CALCULATE ( COUNTROWS ( FactAlert ), FactAlert[InTime] ), done ) )",
  ].join("\n") },
  { table: "FactAlert", name: "Average Days to Close", format: "0.0", description: "Mean days from raising to sign-off, over the alerts closed or escalated.", expression: "AVERAGE ( FactAlert[DaysTaken] )" },
];

const dayMs = 86_400_000;
const at = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);
const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;

export function buildPortfolioStar(input: PortfolioInput): Record<string, Row[]> {
  const out: Record<string, Row[]> = Object.fromEntries(PORTFOLIO_TABLES.map((t) => [t.name, [] as Row[]]));
  const today = input.generatedOn;
  // Two companies with the same name would merge in every visual, so the second gets a number.
  const seen = new Map<string, number>();
  for (const b of input.borrowers) {
    const n = (seen.get(b.company) ?? 0) + 1;
    seen.set(b.company, n);
    const name = n === 1 ? b.company : `${b.company} (${n})`;
    const star = buildStarSchema(b.star);
    for (const [table, rows] of Object.entries(star)) if (table !== "DimDate") out[table].push(...rows.map((r) => ({ Borrower: name, ...r })));
    const current = new Set(termsOn(today, b.facilities));
    out.DimBorrower.push({ Borrower: name, Sector: b.sector, FiscalYearStartMonth: b.star.fyStartMonth, Facilities: current.size, WorkingCapitalLimit: [...current].filter((f) => f.kind === "working_capital").reduce((s, f) => s + f.sanctioned_limit / 1e7, 0) || null });
    for (const f of b.facilities) {
      out.FactFacility.push({
        Borrower: name, MonthStart: monthStart(f.effective_from), Facility: f.name, Lender: f.lender, Kind: KIND_LABEL[f.kind], Limit: Math.round((f.sanctioned_limit / 1e7) * 1e6) / 1e6,
        EffectiveFrom: f.effective_from, ReviewDue: f.review_due_date, DaysToReview: f.review_due_date ? Math.round((at(f.review_due_date) - at(today)) / dayMs) : null,
        StockMargin: f.margin_stock, DebtorsMargin: f.margin_receivables, DeductCreditors: f.deduct_creditors, Current: current.has(f),
      });
    }
    for (const a of b.alerts) {
      const t = turnaround(a);
      out.FactAlert.push({
        Borrower: name, MonthStart: monthStart(a.raised_at), Title: a.title, Source: a.source, Check: a.check_id, Indicator: a.indicator_code, Severity: a.severity, Status: a.status,
        RaisedOn: a.raised_at.slice(0, 10), DueOn: a.due_at.slice(0, 10), ClosedOn: t ? a.checked_at!.slice(0, 10) : null, DaysAllowed: Math.round((Date.parse(a.due_at) - Date.parse(a.raised_at)) / dayMs),
        DaysTaken: t?.took_days ?? null, InTime: t ? t.in_time : null, OverdueNow: (a.status === "open" || a.status === "proposed") && Date.parse(a.due_at) < at(today),
      });
    }
  }
  // A GSTIN belongs to one company; the same one twice (a company entered twice) keeps its first row so DimGstin stays a key.
  const gstins = new Set<string>();
  out.DimGstin = out.DimGstin.filter((r) => (gstins.has(String(r.GSTIN)) ? false : (gstins.add(String(r.GSTIN)), true)));
  // One date table for the book, covering every month any row points at.
  const keys = PORTFOLIO_TABLES.filter((t) => t.columns.some((c) => c.name === "MonthStart")).flatMap((t) => out[t.name].map((r) => String(r.MonthStart))).sort();
  out.DimDate = dimDateRows(keys, input.fyStartMonth);
  return out;
}

export function portfolioReadme(input: PortfolioInput, counts: Record<string, number>): string {
  const tables = PORTFOLIO_TABLES.map((t) => `- **${t.name}** (${counts[t.name] ?? 0} rows): ${t.description}`).join("\n");
  const fyMonth = new Date(Date.UTC(2000, input.fyStartMonth - 1, 1)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  return `# Sentinel Power BI kit: your portfolio

Made ${input.generatedOn} for ${input.borrowers.length} compan${input.borrowers.length === 1 ? "y" : "ies"} you own in Sentinel. Every amount is in
Rs crore, whatever unit each company is kept in, except SalesPerSqftRupees (rupees a year). Shares are fractions
(0.15 is 15%). A blank cell means the figure was not read; it is never zero.

The company tables are the same as in each company's own kit, with a Borrower column first. DimBorrower filters
all of them. DimDate is one calendar for the book, with fiscal years starting in ${fyMonth}; a company whose year starts
in another month keeps its own year labels in the Period columns.

## Tables

${tables}

## Building it

Follow the steps in a single company's kit Read me: paste model\\Sentinel_portfolio_model.tmdl into TMDL view, set
DataFolder to the data folder, and press Refresh. Or load each CSV by hand, draw the relationships in the script,
and add the measures from model\\measures.dax.

Measures that read "the last month in the filter" (DP Headroom and the like) mean one borrower's last month: put
Borrower on rows or pick one in a slicer before reading them. Ratio measures add up the parts across borrowers first,
so Drawing Power Used % for the book is total outstanding over total drawing power.

## Suggested pages

1. Book overview: cards for Borrowers, Working Capital Limits, Open Alerts, Overdue Alerts and Reviews Past Due; a
   table by DimBorrower[Borrower] with Sector, Working Capital Limits, Drawing Power Used % and High Findings.
2. Monitoring: a matrix of Open Alerts by Borrower and FactAlert[Severity]; Closed in Time % and Average Days to
   Close by DimDate[FiscalYearLabel]; a table of FactAlert filtered to OverdueNow.
3. Reviews and covenants: a table of FactFacility filtered to Current, sorted by DaysToReview; a matrix of
   FactCovenantTest[Status] by Borrower and Period.
4. Working capital: lines of FactStockMonthly[Outstanding] and [DrawingPowerToUse] by DimDate[MonthLabel] with a
   Borrower slicer.

## Checked and not checked

The CSV files and measures were tested by Sentinel's own tests against made-up figures. The TMDL script follows the
same format as the single-company kit and has not been opened in Power BI Desktop yet.
`;
}

export async function buildPortfolioKit(input: PortfolioInput): Promise<{ zip: Buffer; counts: Record<string, number> }> {
  const tables = buildPortfolioStar(input);
  const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
  const zip = new JSZip();
  for (const spec of PORTFOLIO_TABLES) zip.file(`data/${spec.name}.csv`, tableCsv(spec, tables[spec.name] ?? []));
  zip.file("model/Sentinel_portfolio_model.tmdl", modelTmdl(PORTFOLIO_TABLES, PORTFOLIO_RELATIONSHIPS, PORTFOLIO_MEASURES));
  zip.file("model/measures.dax", measuresDax(PORTFOLIO_MEASURES));
  zip.file("README.md", portfolioReadme(input, counts));
  return { zip: await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }), counts };
}
