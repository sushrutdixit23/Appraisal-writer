// The portfolio Power BI kit: every company's tables with a Borrower column, one date table, facility terms and the alert desk's clock.

import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { readStockRows } from "../../app/sentinel/lib/docs/stockStatement";
import type { FacilityRow } from "../../app/sentinel/lib/facilities";
import { buildDocSet } from "../../app/sentinel/lib/performance/docSet";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { buildRetailPerformance } from "../../app/sentinel/lib/performance/retail";
import { buildPortfolioKit, buildPortfolioStar, PORTFOLIO_MEASURES, PORTFOLIO_RELATIONSHIPS, PORTFOLIO_TABLES, type PortfolioAlert, type PortfolioBorrower } from "../../app/sentinel/lib/powerbi/portfolioKit";
import { buildStarSchema, TABLES } from "../../app/sentinel/lib/powerbi/starSchema";
import type { FinancialStatement } from "../../app/sentinel/lib/types";
import { acrossRows } from "./fixtures/stock/make";
import { st } from "./helpers";

const wsOf = (id: string) => ({ id, comparison_basis: "standalone" as const, currency_unit: "INR_CRORE", fiscal_year_start_month: 4 });
const stmts = (id: string) => [st(id, { period_type: "FY", period_label: "FY26", period_end_date: "2026-03-31", basis: "standalone", revenue_from_operations: 3.05, inventory: 3.5 } as Partial<FinancialStatement>)];
const stock = readStockRows(acrossRows(), "s.csv").facts.map((f) => ({ ...f, document_id: "s1", saved_at: "2026-12-01T00:00:00Z" })) as unknown as StoredFact[];
const cc = (over: Partial<FacilityRow> = {}): FacilityRow => ({
  name: "Cash credit", lender: "Made-up Bank", kind: "working_capital", sanctioned_limit: 30_000_000, effective_from: "2026-04-01", review_due_date: "2027-01-31",
  margin_stock: 0.25, margin_receivables: null, deduct_creditors: true, notes: null, ...over,
});
const alert = (over: Partial<PortfolioAlert> = {}): PortfolioAlert => ({
  title: "Stale stock statement", source: "document", check_id: "doc:stock.age", indicator_code: null, severity: "high", status: "open",
  raised_at: "2026-11-01T00:00:00Z", due_at: "2026-12-01T00:00:00Z", checked_at: null, ...over,
});

function borrower(company: string, id: string, extra: Partial<PortfolioBorrower> = {}): PortfolioBorrower {
  const facilities = extra.facilities ?? [];
  const set = buildDocSet(id === "a" ? { stock_statement: stock } : {}, wsOf(id), stmts(id), facilities);
  return { company, sector: "retail", facilities, alerts: [], star: { fromCrore: (v) => v, fyStartMonth: 4, retail: buildRetailPerformance(wsOf(id), stmts(id)), ...set }, ...extra };
}

const alphaTerms = () => [cc({ review_due_date: "2026-11-30" }), cc({ effective_from: "2026-12-01", review_due_date: "2027-11-30", sanctioned_limit: 40_000_000 })];
const book = () => buildPortfolioStar({
  generatedOn: "2026-12-13", fyStartMonth: 4,
  borrowers: [
    borrower("Alpha Retail", "a", { facilities: alphaTerms(), alerts: [alert(), alert({ status: "closed", checked_at: "2026-11-20T00:00:00Z" })] }),
    borrower("Beta Stores", "b", { alerts: [alert({ status: "closed", checked_at: "2026-12-05T00:00:00Z" })] }),
    borrower("Beta Stores", "c"),
  ],
});

test("every company table carries a Borrower column, with the same rows the single-company kit makes", () => {
  const t = book();
  const single = buildStarSchema(borrower("Alpha Retail", "a", { facilities: alphaTerms() }).star);
  assert.equal(t.FactStockMonthly.length, single.FactStockMonthly.length);
  assert.ok(t.FactStockMonthly.every((r) => r.Borrower === "Alpha Retail"));
  assert.deepEqual(t.FactStockMonthly.map(({ Borrower: _b, ...r }) => r), single.FactStockMonthly);
  assert.deepEqual([...new Set(t.FactAnnual.map((r) => r.Borrower))], ["Alpha Retail", "Beta Stores", "Beta Stores (2)"], "a second company of the same name is numbered");
  for (const spec of PORTFOLIO_TABLES.filter((x) => x.name !== "DimDate")) assert.equal(spec.columns[0].name, "Borrower", spec.name);
});

test("one date table covers every month any row points at", () => {
  const t = book();
  const dates = new Set(t.DimDate.map((r) => r.Date));
  for (const spec of PORTFOLIO_TABLES.filter((x) => x.columns.some((c) => c.name === "MonthStart"))) {
    for (const r of t[spec.name]) assert.ok(dates.has(r.MonthStart), `${spec.name} ${r.MonthStart}`);
  }
  assert.equal(t.DimDate[0].Date, "2025-04-01", "starts at the fiscal year holding the first row");
});

test("facility terms: the version in force today is Current, limits in crore, days to review counted from the kit's date", () => {
  const f = book().FactFacility;
  assert.deepEqual(f.map((r) => [r.EffectiveFrom, r.Current, r.Limit, r.DaysToReview]), [["2026-04-01", false, 3, -13], ["2026-12-01", true, 4, 352]]);
  assert.deepEqual(book().DimBorrower.map((r) => [r.Borrower, r.Facilities, r.WorkingCapitalLimit]), [["Alpha Retail", 1, 4], ["Beta Stores", 0, null], ["Beta Stores (2)", 0, null]]);
});

test("the alert desk's clock: closed in time or late, and overdue as of the kit's date", () => {
  const a = book().FactAlert;
  assert.deepEqual(a.map((r) => [r.Borrower, r.Status, r.DaysAllowed, r.DaysTaken, r.InTime, r.OverdueNow]), [
    ["Alpha Retail", "open", 30, null, null, true],
    ["Alpha Retail", "closed", 30, 19, true, false],
    ["Beta Stores", "closed", 30, 34, false, false],
  ]);
});

test("the model: every relationship and measure points at a table and column that exist, and every fact table reaches DimBorrower", () => {
  const cols = new Map(PORTFOLIO_TABLES.map((t) => [t.name, new Set(t.columns.map((c) => c.name))]));
  for (const r of PORTFOLIO_RELATIONSHIPS) for (const end of [r.from, r.to]) {
    const [t, c] = end.split(".");
    assert.ok(cols.get(t)?.has(c), end);
  }
  for (const t of PORTFOLIO_TABLES.filter((x) => x.name.startsWith("Fact"))) assert.ok(PORTFOLIO_RELATIONSHIPS.some((r) => r.from === `${t.name}.Borrower` && r.to === "DimBorrower.Borrower"), t.name);
  for (const m of PORTFOLIO_MEASURES) assert.ok(cols.has(m.table), m.name);
  assert.equal(PORTFOLIO_TABLES.length, TABLES.length + 3);
});

test("the kit zips one CSV per table, the model script and a Read me", async () => {
  const { zip, counts } = await buildPortfolioKit({ generatedOn: "2026-12-13", fyStartMonth: 4, borrowers: [borrower("Alpha Retail", "a", { facilities: [cc()] })] });
  const z = await JSZip.loadAsync(zip);
  for (const t of PORTFOLIO_TABLES) assert.ok(z.file(`data/${t.name}.csv`), t.name);
  const head = (await z.file("data/FactStockMonthly.csv")!.async("string")).split("\r\n")[0];
  assert.ok(head.startsWith("Borrower,MonthStart,"), head);
  const tmdl = await z.file("model/Sentinel_portfolio_model.tmdl")!.async("string");
  assert.match(tmdl, /table DimBorrower/);
  assert.match(tmdl, /fromColumn: FactAlert\.Borrower/);
  assert.match(tmdl, /measure 'Closed in Time %'/);
  assert.match(await z.file("README.md")!.async("string"), /1 company you own/);
  assert.equal(counts.DimBorrower, 1);
});
