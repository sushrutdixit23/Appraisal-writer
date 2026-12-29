// The sector view (lib/sector/view.ts): each sector's own figures from the statements, against its peers' median, and the sector warnings with their pages.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSectorView, formatMetric } from "../../app/sentinel/lib/sector/view";
import type { FinancialStatement, Workspace } from "../../app/sentinel/lib/types";

const ws = (id: string, over: Partial<Workspace> = {}): Workspace => ({ id, owner_id: "me", company_name: id, sector: "realestate", industry: "Real estate", is_public_reference: false, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated", ...over } as Workspace);
const fy = (w: string, over: Partial<FinancialStatement> = {}): FinancialStatement => ({
  workspace_id: w, review_cycle_id: null, period_type: "FY", period_label: "FY17", period_end_date: "2017-03-31", basis: "consolidated",
  revenue_from_operations: 1200, profit_before_tax: 100, profit_after_tax: 70, finance_costs: 50, depreciation_amortisation: 10, ebitda: 160, total_expenses: 1100,
  cash_from_operations: 80, inventory: 2400, total_debt: 900, cash_and_equivalents: 100, total_equity: 800, ...over,
} as FinancialStatement);

test("sector view: a developer's months of stock come from its own inventory and sales, beside the median of its peers", () => {
  const all = [ws("a"), ws("b"), ws("c"), ws("d")];
  const v = buildSectorView(all[0], all, [fy("a"), fy("b", { inventory: 600 }), fy("c", { inventory: 1200 }), fy("d", { inventory: 1800 })]);
  assert.ok(v);
  const months = v!.metrics.find((x) => x.id === "inventory_months")!;
  assert.equal(months.value, 24);
  assert.equal(months.peer_median, 12);
  assert.equal(months.peer_count, 3);
  assert.equal(formatMetric(months.value, months.unit), "24.0 months");
});

test("sector view: a figure whose input was not read is not read, never zero, and a sector with no pack has no view", () => {
  const all = [ws("a", { sector: "power", industry: "Power" })];
  const v = buildSectorView(all[0], all, [fy("a", { trade_receivables: null })]);
  assert.equal(v!.metrics.find((x) => x.id === "receivable_days")!.value, null);
  assert.equal(formatMetric(null, "days"), "not read");
  assert.equal(buildSectorView(ws("z", { sector: "tyre" }), [ws("z", { sector: "tyre" })], []), null);
});

test("sector view: a lender's capital and bad-loan ratios are the ones it prints, and its sector warnings carry their pages", () => {
  const notes = JSON.stringify({ v: 1, r: {}, f: [{ n: "disclosures", i: "lender_alm_year", s: "m", t: "Within a year, 36% of what falls due is not covered", d: "", p: 215 }, { n: "ratios", i: "epc_claims", s: "h", t: "not a lender's", d: "", p: 9 }], q: [], k: { lender: { page: 178, crar: [15.29, 19.12], nnpa: [0.56, 0.58] } } });
  const a = ws("a", { sector: "nbfc", industry: "Housing finance" });
  const v = buildSectorView(a, [a], [fy("a", { annual_report_notes: notes })]);
  assert.ok(Math.abs(v!.metrics.find((x) => x.id === "crar")!.value! - 0.1529) < 1e-9);
  assert.deepEqual(v!.warnings.map((w) => [w.id, w.page]), [["lender_alm_year", 215]]);
});
