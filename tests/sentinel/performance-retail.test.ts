import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNotes, serialiseNotes, type AnnualNotes, type RetailFigures } from "../../app/sentinel/lib/autofill/notes";
import { buildRetailPerformance } from "../../app/sentinel/lib/performance/retail";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

// Made-up retailer, crore. Nothing here is a real company's figure.
const ws = { id: "w1", comparison_basis: "standalone" as const, currency_unit: "crore", fiscal_year_start_month: 4 };

function notesWith(retail: RetailFigures): string {
  const read = {} as AnnualNotes["read"];
  return serialiseNotes({ findings: [], read, ratios: [], retail });
}

function stmt(over: Partial<FinancialStatement>): FinancialStatement {
  return {
    workspace_id: "w1", review_cycle_id: null, period_type: "FY", period_label: "FY26", period_end_date: "2026-03-31", basis: "standalone",
    revenue_from_operations: 1000, other_income: null, total_income: null, total_expenses: null, ebitda: 120, depreciation_amortisation: 40,
    finance_costs: 20, exceptional_items: null, profit_before_tax: 60, tax_expense: null, profit_after_tax: 45,
    total_assets: null, current_assets: null, cash_and_equivalents: null, trade_receivables: null, inventory: 150, fixed_assets: null,
    total_liabilities: null, current_liabilities: null, trade_payables: 80, total_debt: null, total_equity: null,
    cost_of_goods_sold: 700, cash_from_operations: null, cash_from_investing: null, cash_from_financing: null, capex: null,
    source_file: "made-up.pdf", source_page: null, extraction_notes: null,
    ...over,
  } as FinancialStatement;
}

test("notes keep the retail figures through a save and load", () => {
  const retail: RetailFigures = { revenue_ref: { current: 100000, prior: 90000 }, lease_payments: { current: 8000, prior: 7000, page: 120 }, stores: { n: 210, page: 4, text: "210 stores" }, area_sqft: { value: 2_500_000, page: 4, text: "2.5 million sq ft" } };
  const back = parseNotes(notesWith(retail));
  assert.deepEqual(back?.retail, retail);
  assert.equal(parseNotes(serialiseNotes({ findings: [], read: {} as AnnualNotes["read"], ratios: [] }))?.retail, undefined);
});

test("annual rows: growth, margins, rent from the notes as a share of revenue, cover, days and sales per sq ft", () => {
  const fy25 = stmt({ period_label: "FY25", period_end_date: "2025-03-31", revenue_from_operations: 800, cost_of_goods_sold: 560, inventory: 100,
    annual_report_notes: notesWith({ area_sqft: { value: 1_800_000, page: 3, text: "1.8 million sq ft" } }) } as Partial<FinancialStatement>);
  // Report printed in lakh: lease 8,000 lakh on revenue 1,00,000 lakh = 8% of sales, whatever unit the company is kept in.
  const fy26 = stmt({ annual_report_notes: notesWith({ revenue_ref: { current: 100000, prior: 80000 }, lease_payments: { current: 8000, prior: 6400, page: 120 },
    stores: { n: 210, page: 4, text: "210 stores" }, area_sqft: { value: 2_200_000, page: 4, text: "2.2 million sq ft" }, sssg: { pct: 7.5, page: 5, text: "SSSG of 7.5%" } }) } as Partial<FinancialStatement>);
  const perf = buildRetailPerformance(ws, [fy26, fy25]);
  assert.equal(perf.basis, "standalone");
  assert.deepEqual(perf.annual.map((a) => a.label), ["FY25", "FY26"]);
  const a = perf.annual[1];
  assert.equal(a.sales_yoy?.toFixed(3), "0.250");
  assert.equal(a.gross_margin?.toFixed(2), "0.30");
  assert.equal(a.lease_payments, 80);
  assert.equal(a.rent_pct_sales?.toFixed(3), "0.080");
  assert.equal(a.ebitda_after_rent, 40);
  assert.equal(a.fixed_charge_cover?.toFixed(2), (120 / 100).toFixed(2));
  assert.equal(a.inventory_days, Math.round((150 / 700) * 365 * 10) / 10);
  assert.equal(a.stores, 210);
  assert.equal(a.sales_per_sqft_on, "average area");
  assert.equal(a.sales_per_sqft, Math.round((1000 * 1e7) / 2_000_000));
  assert.equal(a.sssg_printed, 0.075);
  assert.match(a.sources.lease_payments ?? "", /p\.120/);
  // FY25's lease comes from FY26's prior-year column.
  assert.equal(perf.annual[0].lease_payments, 64);
  const cover = perf.findings.find((f) => f.id === "perf.fixed_charge_cover")!;
  assert.equal(cover.state, "finding");
  assert.equal(cover.severity, "medium");
  assert.match(cover.threshold_note ?? "", /starting assumption/i);
});

test("missing inputs are not read, never zero", () => {
  const perf = buildRetailPerformance(ws, [stmt({ cost_of_goods_sold: null, ebitda: null, depreciation_amortisation: null })]);
  const a = perf.annual[0];
  assert.equal(a.gross_margin, null);
  assert.equal(a.inventory_days, null);
  assert.equal(a.ebitda, null);
  assert.equal(a.rent_pct_sales, null);
  assert.equal(a.sales_yoy, null);
  assert.equal(perf.findings.find((f) => f.id === "perf.fixed_charge_cover")?.state, "not_read");
  assert.ok(perf.notes.some((n) => /gross margin/.test(n)));
});

test("EBITDA falls back to PBT + exceptional + finance + D&A", () => {
  const a = buildRetailPerformance(ws, [stmt({ ebitda: null, exceptional_items: 5 })]).annual[0];
  assert.equal(a.ebitda, 60 + 5 + 20 + 40);
});

test("quarters: same quarter last year, TTM and the four-quarters-add-to-the-year check", () => {
  const q = (label: string, end: string, sales: number, type: FinancialStatement["period_type"]) => stmt({ period_type: type, period_label: label, period_end_date: end, revenue_from_operations: sales });
  const list = [
    q("Q1 FY25", "2024-06-30", 200, "Q1"), q("Q2 FY25", "2024-09-30", 190, "Q2"), q("Q3 FY25", "2024-12-31", 230, "Q3"), q("Q4 FY25", "2025-03-31", 180, "Q4"),
    q("Q1 FY26", "2025-06-30", 250, "Q1"), q("Q2 FY26", "2025-09-30", 240, "Q2"), q("Q3 FY26", "2025-12-31", 290, "Q3"), q("Q4 FY26", "2026-03-31", 210, "Q4"),
    stmt({ period_label: "FY25", period_end_date: "2025-03-31", revenue_from_operations: 800 }),
    stmt({}),
  ];
  const perf = buildRetailPerformance(ws, list);
  const q3 = perf.quarterly.find((x) => x.label === "Q3 FY26")!;
  assert.equal(q3.sales_yoy?.toFixed(4), (290 / 230 - 1).toFixed(4));
  assert.equal(q3.ttm_sales, 180 + 250 + 240 + 290);
  assert.equal(perf.quarterly.find((x) => x.label === "Q2 FY25")?.ttm_sales, null);
  // FY25 quarters add to 800; FY26 quarters add to 990 against 1000 for the year.
  const sum = perf.findings.filter((f) => f.id.startsWith("perf.quarters_sum"));
  assert.deepEqual(sum.map((f) => f.id), ["perf.quarters_sum.FY26"]);
});

test("other basis and other workspaces are left out", () => {
  const perf = buildRetailPerformance(ws, [stmt({ basis: "consolidated", revenue_from_operations: 5 }), stmt({ workspace_id: "other" }), stmt({})]);
  assert.equal(perf.annual.length, 1);
  assert.equal(perf.annual[0].sales, 1000);
});
