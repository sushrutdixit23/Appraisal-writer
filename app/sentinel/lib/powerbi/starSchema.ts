// Sentinel - the performance figures as a star schema for Power BI: one month-grain date table, a GSTIN table, and fact tables
// for years, quarters, GST months and findings. Every fact row carries MonthStart, the first day of the month its period ends
// in, so all of them join to DimDate on one key. Amounts are in the unit the export names; a blank is a blank, never a zero.
//
// The table list here is also the model: the TMDL script and the CSV files are both written from TABLES, so a column cannot be
// in one and missing from the other.

import type { DocFinding } from "../docs/types";
import type { GstYear } from "../performance/gstBridge";
import type { GstMonthly } from "../performance/monthly";
import type { RetailPerformance } from "../performance/retail";

export type ColType = "text" | "date" | "decimal" | "int" | "bool";
export type ColumnSpec = { name: string; type: ColType; format?: string; hidden?: boolean; sortBy?: string };
export type TableSpec = { name: string; description: string; columns: ColumnSpec[] };
export type Row = Record<string, string | number | boolean | null>;

const AMT = "#,##0.00";
const PCT = "0.0%";

export const TABLES: TableSpec[] = [
  {
    name: "DimDate",
    description: "One row per month from the first period on file to the last. FiscalYear is named by its end year, as FY26.",
    columns: [
      { name: "Date", type: "date", format: "mmm yyyy" },
      { name: "Year", type: "int" },
      { name: "MonthNo", type: "int", hidden: true },
      { name: "Month", type: "text", sortBy: "MonthNo" },
      { name: "MonthLabel", type: "text", sortBy: "MonthIndex" },
      { name: "MonthIndex", type: "int", hidden: true },
      { name: "FiscalYear", type: "int" },
      { name: "FiscalYearLabel", type: "text", sortBy: "FiscalYear" },
      { name: "FiscalMonthNo", type: "int", hidden: true },
      { name: "FiscalQuarter", type: "text" },
      { name: "IsFestive", type: "bool" },
    ],
  },
  {
    name: "DimGstin",
    description: "One row per GSTIN with a GSTR-3B on file.",
    columns: [
      { name: "GSTIN", type: "text" },
      { name: "PAN", type: "text" },
      { name: "State", type: "text" },
      { name: "CheckDigitOk", type: "bool" },
      { name: "MonthsMissing", type: "int" },
    ],
  },
  {
    name: "FactAnnual",
    description: "One row per financial year, from the filings, on one basis.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "PeriodEnd", type: "date" },
      { name: "Period", type: "text", sortBy: "PeriodEnd" },
      { name: "Basis", type: "text" },
      { name: "Sales", type: "decimal", format: AMT },
      { name: "CostOfGoodsSold", type: "decimal", format: AMT },
      { name: "EBITDA", type: "decimal", format: AMT },
      { name: "LeasePayments", type: "decimal", format: AMT },
      { name: "FinanceCosts", type: "decimal", format: AMT },
      { name: "ProfitAfterTax", type: "decimal", format: AMT },
      { name: "InventoryDays", type: "decimal", format: "0.0" },
      { name: "PayablesDays", type: "decimal", format: "0.0" },
      { name: "Stores", type: "int" },
      { name: "AreaSqft", type: "decimal", format: "#,##0" },
      { name: "SalesPerSqftRupees", type: "decimal", format: "#,##0" },
      { name: "SameStoreGrowthPrinted", type: "decimal", format: PCT },
    ],
  },
  {
    name: "FactQuarterly",
    description: "One row per quarter, from the filed results.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "PeriodEnd", type: "date" },
      { name: "Quarter", type: "text", sortBy: "PeriodEnd" },
      { name: "Sales", type: "decimal", format: AMT },
      { name: "EBITDAMargin", type: "decimal", format: PCT },
      { name: "ProfitAfterTax", type: "decimal", format: AMT },
    ],
  },
  {
    name: "FactGstMonthly",
    description: "One row per GSTIN and month: GSTR-3B table 3.1 (a)+(b)+(c)+(e), taxable value.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "GSTIN", type: "text", hidden: true },
      { name: "Turnover", type: "decimal", format: AMT },
    ],
  },
  {
    name: "FactGstYear",
    description: "One row per financial year with all twelve GST months on file: books against GST.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Period", type: "text" },
      { name: "BooksRevenue", type: "decimal", format: AMT },
      { name: "GstTurnover", type: "decimal", format: AMT },
      { name: "Gap", type: "decimal", format: AMT },
      { name: "MonthsOnFile", type: "int" },
    ],
  },
  {
    name: "FactFindings",
    description: "Every finding from the performance checks, with its state, threshold and source.",
    columns: [
      { name: "FindingId", type: "text" },
      { name: "State", type: "text" },
      { name: "Severity", type: "text" },
      { name: "Title", type: "text" },
      { name: "Detail", type: "text" },
      { name: "Threshold", type: "text" },
      { name: "Source", type: "text" },
    ],
  },
];

export const RELATIONSHIPS: { from: string; to: string }[] = [
  { from: "FactAnnual.MonthStart", to: "DimDate.Date" },
  { from: "FactQuarterly.MonthStart", to: "DimDate.Date" },
  { from: "FactGstMonthly.MonthStart", to: "DimDate.Date" },
  { from: "FactGstYear.MonthStart", to: "DimDate.Date" },
  { from: "FactGstMonthly.GSTIN", to: "DimGstin.GSTIN" },
];

export type StarInput = {
  /** Crore to the export's unit. */
  fromCrore: (v: number) => number;
  fyStartMonth: number;
  retail: RetailPerformance;
  gst: GstMonthly | null;
  bridge: { years: GstYear[]; findings: DocFinding[] } | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
const round = (v: number | null, dp = 6) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** dp) / 10 ** dp);

export function buildStarSchema(input: StarInput): Record<string, Row[]> {
  const { retail, gst, bridge } = input;
  const cr = (v: number | null) => (v == null ? null : round(input.fromCrore(v)));
  const rs = (v: number | null) => (v == null ? null : round(input.fromCrore(v / 1e7)));
  const fyEnd = (y: number, m: number) => (m >= input.fyStartMonth ? y + (input.fyStartMonth === 1 ? 0 : 1) : y);

  const FactAnnual: Row[] = retail.annual.map((a) => ({
    MonthStart: monthStart(a.period_end), PeriodEnd: a.period_end, Period: a.label, Basis: retail.basis,
    Sales: cr(a.sales), CostOfGoodsSold: cr(a.cogs), EBITDA: cr(a.ebitda), LeasePayments: cr(a.lease_payments), FinanceCosts: cr(a.finance_costs),
    ProfitAfterTax: cr(a.pat), InventoryDays: a.inventory_days, PayablesDays: a.payables_days, Stores: a.stores, AreaSqft: a.area_sqft,
    SalesPerSqftRupees: a.sales_per_sqft, SameStoreGrowthPrinted: a.sssg_printed,
  }));
  const FactQuarterly: Row[] = retail.quarterly.map((q) => ({ MonthStart: monthStart(q.period_end), PeriodEnd: q.period_end, Quarter: q.label, Sales: cr(q.sales), EBITDAMargin: round(q.ebitda_margin), ProfitAfterTax: cr(q.pat) }));
  const FactGstMonthly: Row[] = [];
  for (const m of gst?.rows ?? []) {
    for (const [g, v] of Object.entries(m.by_gstin)) if (v != null) FactGstMonthly.push({ MonthStart: `${m.month}-01`, GSTIN: g, Turnover: rs(v) });
  }
  const DimGstin: Row[] = (gst?.gstins ?? []).map((g) => ({ GSTIN: g.gstin, PAN: g.pan, State: g.state, CheckDigitOk: g.check_ok, MonthsMissing: g.gaps.length }));
  const FactGstYear: Row[] = (bridge?.years ?? []).map((y) => {
    const endMonth = ((input.fyStartMonth + 10) % 12) + 1; // the month before the year starts again
    const endYear = endMonth >= input.fyStartMonth && input.fyStartMonth !== 1 ? y.fy - 1 : y.fy;
    return { MonthStart: `${endYear}-${String(endMonth).padStart(2, "0")}-01`, Period: y.label, BooksRevenue: rs(y.books_revenue), GstTurnover: rs(y.gst_turnover), Gap: rs(y.gap), MonthsOnFile: y.months_on_file };
  });
  const findings = [...retail.findings, ...(gst?.findings ?? []), ...(bridge?.findings ?? [])];
  const FactFindings: Row[] = findings.map((f) => ({ FindingId: f.id, State: f.state, Severity: f.state === "finding" ? f.severity : null, Title: f.title, Detail: f.detail, Threshold: f.threshold_note ?? null, Source: f.source_ref }));

  // The date table covers every month any fact row points at, so every relationship finds its date.
  const keys = [...FactAnnual, ...FactQuarterly, ...FactGstMonthly, ...FactGstYear].map((r) => String(r.MonthStart)).sort();
  const DimDate: Row[] = [];
  if (keys.length) {
    let y = Number(keys[0].slice(0, 4)), m = Number(keys[0].slice(5, 7));
    // Start at the first month of that fiscal year, so a year's figures sit beside whole fiscal years.
    while (m !== input.fyStartMonth) { m -= 1; if (m === 0) { m = 12; y -= 1; } }
    const last = keys[keys.length - 1];
    for (;;) {
      const key = `${y}-${String(m).padStart(2, "0")}-01`;
      const fy = fyEnd(y, m);
      const fm = ((m - input.fyStartMonth + 12) % 12) + 1;
      DimDate.push({
        Date: key, Year: y, MonthNo: m, Month: MONTHS[m - 1], MonthLabel: `${MONTHS[m - 1]} ${y}`, MonthIndex: y * 12 + m - 1,
        FiscalYear: fy, FiscalYearLabel: `FY${String(fy % 100).padStart(2, "0")}`, FiscalMonthNo: fm, FiscalQuarter: `Q${Math.ceil(fm / 3)}`, IsFestive: m === 10 || m === 11,
      });
      if (key >= last && fm === 12) break;
      m += 1;
      if (m === 13) { m = 1; y += 1; }
    }
  }
  return { DimDate, DimGstin, FactAnnual, FactQuarterly, FactGstMonthly, FactGstYear, FactFindings };
}

const csvCell = (v: string | number | boolean | null | undefined) => {
  if (v == null) return "";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};

/** CSV in the column order of TABLES: UTF-8, comma, ISO dates, full stop for decimals, blank for missing. */
export function tableCsv(spec: TableSpec, rows: Row[]): string {
  const cols = spec.columns.map((c) => c.name);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
}
