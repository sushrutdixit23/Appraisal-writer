// Sentinel - the performance figures as a star schema for Power BI: one month-grain date table, a GSTIN table, and fact tables
// for years, quarters, GST months and findings. Every fact row carries MonthStart, the first day of the month its period ends
// in, so all of them join to DimDate on one key. Stock statements, bank statements, GSTR-1 and store MIS add their own fact tables
// when those documents are on file (the tables are always in the model, empty when nothing was read). Amounts are in the unit the export names; a blank is a blank, never a zero.
//
// The table list here is also the model: the TMDL script and the CSV files are both written from TABLES, so a column cannot be
// in one and missing from the other.

import type { DocFinding } from "../docs/types";
import type { GstYear } from "../performance/gstBridge";
import type { GstMonthly } from "../performance/monthly";
import type { BankMonthly } from "../performance/bank";
import type { Gstr1Monthly } from "../performance/gstr1";
import type { RetailPerformance } from "../performance/retail";
import type { StockMonthly } from "../performance/stock";
import type { StoreMis } from "../performance/stores";

export type ColType = "text" | "date" | "decimal" | "int" | "bool";
/** noSum: a ratio or a rate, which Power BI should not add up when it is dropped on a visual. */
export type ColumnSpec = { name: string; type: ColType; format?: string; hidden?: boolean; sortBy?: string; noSum?: boolean };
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
    name: "FactStockMonthly",
    description: "One row per month from the borrower's stock statements (unaudited): stock, debtors, creditors and drawing power.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Stock", type: "decimal", format: AMT },
      { name: "Receivables", type: "decimal", format: AMT },
      { name: "ReceivablesOver90", type: "decimal", format: AMT },
      { name: "Creditors", type: "decimal", format: AMT },
      { name: "StatementSales", type: "decimal", format: AMT },
      { name: "Purchases", type: "decimal", format: AMT },
      { name: "DrawingPower", type: "decimal", format: AMT },
      { name: "Limit", type: "decimal", format: AMT },
      { name: "Outstanding", type: "decimal", format: AMT },
      { name: "StockDaysOfSales", type: "decimal", format: "0.0", noSum: true },
      { name: "GstTurnover", type: "decimal", format: AMT },
      // Sentinel's drawing power working from the facility terms entered (blank without them): see lib/facilities.ts.
      { name: "StockMargin", type: "decimal", format: PCT, noSum: true },
      { name: "DebtorsMargin", type: "decimal", format: PCT, noSum: true },
      { name: "PaidStock", type: "decimal", format: AMT },
      { name: "DrawingPowerWorked", type: "decimal", format: AMT },
      { name: "WorkingCapitalLimit", type: "decimal", format: AMT },
      { name: "DrawingPowerToUse", type: "decimal", format: AMT },
    ],
  },
  {
    name: "FactBankMonthly",
    description: "One row per month across all bank accounts on file: credits by source, debits, cash, returned items, sales routing inputs, and account conduct (SMA and out of order, by the statements on file).",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Accounts", type: "int" },
      { name: "Credits", type: "decimal", format: AMT },
      { name: "CustomerCredits", type: "decimal", format: AMT },
      { name: "LenderCredits", type: "decimal", format: AMT },
      { name: "OwnTransfersIn", type: "decimal", format: AMT },
      { name: "CashDeposits", type: "decimal", format: AMT },
      { name: "Debits", type: "decimal", format: AMT },
      { name: "CashWithdrawals", type: "decimal", format: AMT },
      { name: "ClosingBalance", type: "decimal", format: AMT, noSum: true },
      { name: "ReturnedOwn", type: "int" },
      { name: "ReturnedCustomer", type: "int" },
      { name: "PartMonth", type: "bool" },
      { name: "GstSalesInclTax", type: "decimal", format: AMT },
      { name: "RoutedCustomerCredits", type: "decimal", format: AMT, hidden: true },
      { name: "RoutedGstSales", type: "decimal", format: AMT, hidden: true },
      { name: "PeakDrawn", type: "decimal", format: AMT, noSum: true },
      { name: "ConductLine", type: "decimal", format: AMT, noSum: true },
      { name: "DaysAboveLine", type: "int" },
      { name: "LongestRunAboveLine", type: "int" },
      { name: "InterestCharged", type: "decimal", format: AMT },
      { name: "ConductStatus", type: "text" },
    ],
  },
  {
    name: "FactGstr1Monthly",
    description: "One row per month from GSTR-1, all GSTINs on file: sales by kind and notes, with GSTR-3B for the same GSTINs.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "B2B", type: "decimal", format: AMT },
      { name: "B2C", type: "decimal", format: AMT },
      { name: "Exports", type: "decimal", format: AMT },
      { name: "CreditNotes", type: "decimal", format: AMT },
      { name: "DebitNotes", type: "decimal", format: AMT },
      { name: "DomesticNet", type: "decimal", format: AMT },
      { name: "Gstr3bTaxable", type: "decimal", format: AMT },
      { name: "Gstr1VsGstr3b", type: "decimal", format: PCT, noSum: true },
      { name: "AmendedLater", type: "decimal", format: AMT },
      { name: "AmendedCount", type: "int" },
      { name: "AmendedGross", type: "decimal", format: AMT, hidden: true },
    ],
  },
  {
    name: "FactGstr1Ranked",
    description: "Each financial year's top 20 buyers and HSN lines and every state from GSTR-1, with each one's share of that year's sales.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Period", type: "text" },
      { name: "Kind", type: "text" },
      { name: "Rank", type: "int" },
      { name: "Name", type: "text" },
      { name: "Key", type: "text" },
      { name: "TaxableValue", type: "decimal", format: AMT },
      { name: "Share", type: "decimal", format: PCT, noSum: true },
    ],
  },
  {
    name: "FactStoreYear",
    description: "One row per financial year from the borrower's store MIS (unaudited): sales, stores, area and the like-for-like base.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Period", type: "text" },
      { name: "MonthsOnFile", type: "int" },
      { name: "WholeYear", type: "bool" },
      { name: "MisSales", type: "decimal", format: AMT },
      { name: "StoresAtEnd", type: "int" },
      { name: "AreaAtEnd", type: "decimal", format: "#,##0", noSum: true },
      { name: "SalesPerSqftRupees", type: "decimal", format: "#,##0" },
      { name: "LikeForLikeStores", type: "int" },
      { name: "LikeForLikeSales", type: "decimal", format: AMT },
      { name: "LikeForLikePrior", type: "decimal", format: AMT },
      { name: "AuditedRevenue", type: "decimal", format: AMT },
    ],
  },
  {
    name: "FactStoreRank",
    description: "One row per store and financial year from the store MIS, largest first.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Period", type: "text" },
      { name: "Rank", type: "int" },
      { name: "Store", type: "text" },
      { name: "Sales", type: "decimal", format: AMT },
      { name: "YearBefore", type: "decimal", format: AMT },
      { name: "Growth", type: "decimal", format: PCT, noSum: true },
      { name: "AreaSqft", type: "decimal", format: "#,##0", noSum: true },
      { name: "SalesPerSqftRupees", type: "decimal", format: "#,##0" },
      { name: "LikeForLike", type: "bool" },
      { name: "Share", type: "decimal", format: PCT, noSum: true },
    ],
  },
  {
    name: "FactCovenantTest",
    description: "Each covenant the analyst entered, tested on every annual statement on file (the company's comparison basis). A ratio is a multiple; Net worth is an amount in the kit's unit.",
    columns: [
      { name: "MonthStart", type: "date", hidden: true },
      { name: "Period", type: "text" },
      { name: "Covenant", type: "text" },
      { name: "Metric", type: "text" },
      { name: "Comparator", type: "text" },
      { name: "Limit", type: "decimal", format: "#,##0.00", noSum: true },
      { name: "Value", type: "decimal", format: "#,##0.00", noSum: true },
      { name: "Headroom", type: "decimal", format: PCT, noSum: true },
      { name: "Status", type: "text" },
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
  { from: "FactStockMonthly.MonthStart", to: "DimDate.Date" },
  { from: "FactBankMonthly.MonthStart", to: "DimDate.Date" },
  { from: "FactGstr1Monthly.MonthStart", to: "DimDate.Date" },
  { from: "FactGstr1Ranked.MonthStart", to: "DimDate.Date" },
  { from: "FactStoreYear.MonthStart", to: "DimDate.Date" },
  { from: "FactStoreRank.MonthStart", to: "DimDate.Date" },
  { from: "FactCovenantTest.MonthStart", to: "DimDate.Date" },
  { from: "FactGstMonthly.GSTIN", to: "DimGstin.GSTIN" },
];

export type StarInput = {
  /** Crore to the export's unit. */
  fromCrore: (v: number) => number;
  fyStartMonth: number;
  retail: RetailPerformance;
  gst: GstMonthly | null;
  bridge: { years: GstYear[]; findings: DocFinding[] } | null;
  stock?: StockMonthly | null;
  bank?: BankMonthly | null;
  gstr1?: Gstr1Monthly | null;
  stores?: StoreMis | null;
  /** Covenant tests by year. An amount (net worth) comes in crore with `amount` true and is put in the kit's unit; a ratio is as is. */
  covenantTests?: CovenantTest[];
};

export type CovenantTest = { period_end: string; period: string; covenant: string; metric: string; comparator: "max" | "min"; amount: boolean; limit: number; value: number | null; headroom: number | null; status: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
const round = (v: number | null, dp = 6) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** dp) / 10 ** dp);

export function buildStarSchema(input: StarInput): Record<string, Row[]> {
  const { retail, gst, bridge } = input;
  const cr = (v: number | null) => (v == null ? null : round(input.fromCrore(v)));
  const rs = (v: number | null) => (v == null ? null : round(input.fromCrore(v / 1e7)));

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
  /** The first day of a financial year's last month: where a yearly row joins DimDate. */
  const fyEndKey = (fy: number) => {
    const endMonth = ((input.fyStartMonth + 10) % 12) + 1; // the month before the year starts again
    const endYear = endMonth >= input.fyStartMonth && input.fyStartMonth !== 1 ? fy - 1 : fy;
    return `${endYear}-${String(endMonth).padStart(2, "0")}-01`;
  };
  const FactGstYear: Row[] = (bridge?.years ?? []).map((y) => {
    return { MonthStart: fyEndKey(y.fy), Period: y.label, BooksRevenue: rs(y.books_revenue), GstTurnover: rs(y.gst_turnover), Gap: rs(y.gap), MonthsOnFile: y.months_on_file };
  });

  // Documents. Their builders work in rupees.
  const FactStockMonthly: Row[] = (input.stock?.rows ?? []).map((m) => ({
    MonthStart: `${m.month}-01`, Stock: rs(m.stock_total), Receivables: rs(m.receivables), ReceivablesOver90: rs(m.receivables_over_90), Creditors: rs(m.creditors),
    StatementSales: rs(m.sales), Purchases: rs(m.purchases), DrawingPower: rs(m.drawing_power), Limit: rs(m.limit), Outstanding: rs(m.outstanding),
    StockDaysOfSales: m.stock_days_of_sales, GstTurnover: rs(m.gst_turnover),
    StockMargin: round(m.margin_stock), DebtorsMargin: round(m.margin_receivables), PaidStock: rs(m.paid_stock), DrawingPowerWorked: rs(m.dp_worked),
    WorkingCapitalLimit: rs(m.sanctioned_limit), DrawingPowerToUse: rs(m.dp_to_use),
  }));
  const FactBankMonthly: Row[] = (input.bank?.rows ?? []).map((m) => ({
    MonthStart: `${m.month}-01`, Accounts: m.accounts.length, Credits: rs(m.credits), CustomerCredits: rs(m.customer_credits), LenderCredits: rs(m.lender_credits),
    OwnTransfersIn: rs(m.own_credits), CashDeposits: rs(m.cash_deposits), Debits: rs(m.debits), CashWithdrawals: rs(m.cash_withdrawals), ClosingBalance: rs(m.closing_balance),
    ReturnedOwn: m.bounces_own, ReturnedCustomer: m.bounces_customer, PartMonth: m.part_month, GstSalesInclTax: rs(m.gst_sales_incl_tax),
    // Only the months the screen's routing uses (whole months with both sides), so the measure matches it.
    RoutedCustomerCredits: m.routing == null ? null : rs(m.customer_credits), RoutedGstSales: m.routing == null ? null : rs(m.gst_sales_incl_tax),
    PeakDrawn: rs(m.peak_drawn), ConductLine: rs(m.conduct_line), DaysAboveLine: m.days_over_line, LongestRunAboveLine: m.longest_over_line,
    InterestCharged: rs(m.interest_charged), ConductStatus: m.conduct_status,
  }));
  const FactGstr1Monthly: Row[] = (input.gstr1?.rows ?? []).map((m) => ({
    MonthStart: `${m.month}-01`, B2B: rs(m.b2b), B2C: rs(m.b2c), Exports: rs(m.exports), CreditNotes: rs(m.credit_notes), DebitNotes: rs(m.debit_notes),
    DomesticNet: rs(m.domestic_net), Gstr3bTaxable: rs(m.gstr3b_taxable), Gstr1VsGstr3b: round(m.vs_3b),
    AmendedLater: rs(m.amended_later), AmendedCount: m.amended_later == null ? null : m.amended_count, AmendedGross: rs(m.amended_gross),
  }));
  const FactGstr1Ranked: Row[] = [];
  for (const y of input.gstr1?.years ?? []) {
    for (const [kind, list] of [["Buyer", y.buyers.slice(0, 20)], ["State", y.states], ["HSN", y.hsn.slice(0, 20)]] as const) {
      list.forEach((x, i) => FactGstr1Ranked.push({ MonthStart: fyEndKey(y.fy), Period: y.label, Kind: kind, Rank: i + 1, Name: x.label, Key: x.key, TaxableValue: rs(x.value), Share: round(x.share) }));
    }
  }
  const FactStoreYear: Row[] = (input.stores?.years ?? []).map((y) => ({
    MonthStart: fyEndKey(y.fy), Period: y.label, MonthsOnFile: y.months, WholeYear: y.complete, MisSales: rs(y.sales), StoresAtEnd: y.stores_end, AreaAtEnd: y.area_end,
    SalesPerSqftRupees: round(y.per_sqft, 2), LikeForLikeStores: y.lfl_stores, LikeForLikeSales: rs(y.lfl_sales), LikeForLikePrior: rs(y.lfl_prior), AuditedRevenue: rs(y.audited_revenue),
  }));
  const FactStoreRank: Row[] = (input.stores?.years ?? []).flatMap((y) => y.ranking.map((x, i) => ({
    MonthStart: fyEndKey(y.fy), Period: y.label, Rank: i + 1, Store: x.store, Sales: rs(x.sales), YearBefore: rs(x.prior), Growth: round(x.growth), AreaSqft: x.area,
    SalesPerSqftRupees: round(x.per_sqft, 2), LikeForLike: x.lfl, Share: round(x.share),
  })));

  const FactCovenantTest: Row[] = (input.covenantTests ?? []).map((t) => ({
    MonthStart: monthStart(t.period_end), Period: t.period, Covenant: t.covenant, Metric: t.metric, Comparator: t.comparator === "max" ? "at most" : "at least",
    Limit: t.amount ? cr(t.limit) : round(t.limit), Value: t.amount ? cr(t.value) : round(t.value), Headroom: round(t.headroom), Status: t.status,
  }));

  const findings = [...retail.findings, ...(gst?.findings ?? []), ...(bridge?.findings ?? []), ...(input.stock?.findings ?? []), ...(input.bank?.findings ?? []), ...(input.gstr1?.findings ?? []), ...(input.stores?.findings ?? [])];
  const FactFindings: Row[] = findings.map((f) => ({ FindingId: f.id, State: f.state, Severity: f.state === "finding" ? f.severity : null, Title: f.title, Detail: f.detail, Threshold: f.threshold_note ?? null, Source: f.source_ref }));

  // The date table covers every month any fact row points at, so every relationship finds its date.
  const keys = [...FactAnnual, ...FactQuarterly, ...FactGstMonthly, ...FactGstYear, ...FactStockMonthly, ...FactBankMonthly, ...FactGstr1Monthly, ...FactGstr1Ranked, ...FactStoreYear, ...FactStoreRank, ...FactCovenantTest].map((r) => String(r.MonthStart)).sort();
  const DimDate = dimDateRows(keys, input.fyStartMonth);
  return { DimDate, DimGstin, FactAnnual, FactQuarterly, FactGstMonthly, FactGstYear, FactStockMonthly, FactBankMonthly, FactGstr1Monthly, FactGstr1Ranked, FactStoreYear, FactStoreRank, FactCovenantTest, FactFindings };
}

/** One row per month from the fiscal year holding the first key to the end of the fiscal year holding the last. `keys` are sorted month starts. */
export function dimDateRows(keys: string[], fyStartMonth: number): Row[] {
  const fyEnd = (y: number, m: number) => (m >= fyStartMonth ? y + (fyStartMonth === 1 ? 0 : 1) : y);
  const DimDate: Row[] = [];
  if (keys.length) {
    let y = Number(keys[0].slice(0, 4)), m = Number(keys[0].slice(5, 7));
    // Start at the first month of that fiscal year, so a year's figures sit beside whole fiscal years.
    while (m !== fyStartMonth) { m -= 1; if (m === 0) { m = 12; y -= 1; } }
    const last = keys[keys.length - 1];
    for (;;) {
      const key = `${y}-${String(m).padStart(2, "0")}-01`;
      const fy = fyEnd(y, m);
      const fm = ((m - fyStartMonth + 12) % 12) + 1;
      DimDate.push({
        Date: key, Year: y, MonthNo: m, Month: MONTHS[m - 1], MonthLabel: `${MONTHS[m - 1]} ${y}`, MonthIndex: y * 12 + m - 1,
        FiscalYear: fy, FiscalYearLabel: `FY${String(fy % 100).padStart(2, "0")}`, FiscalMonthNo: fm, FiscalQuarter: `Q${Math.ceil(fm / 3)}`, IsFestive: m === 10 || m === 11,
      });
      if (key >= last && fm === 12) break;
      m += 1;
      if (m === 13) { m = 1; y += 1; }
    }
  }
  return DimDate;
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
