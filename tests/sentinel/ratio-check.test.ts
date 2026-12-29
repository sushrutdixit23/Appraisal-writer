// The company's printed ratios against Sentinel's working (lib/credit/ratioCheck.ts): a ratio agrees on any of its usual definitions, in the company's own form
// (a percentage or a fraction, times or days), and one Sentinel cannot work out is listed as not checked with the reason, never as a disagreement.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRatioCheck, checkRow } from "../../app/sentinel/lib/credit/ratioCheck";
import type { FinancialStatement, Workspace } from "../../app/sentinel/lib/types";

const s = (over: Partial<FinancialStatement> = {}): FinancialStatement => ({
  workspace_id: "w", review_cycle_id: null, period_type: "FY", period_label: "FY24", period_end_date: "2024-03-31", basis: "standalone",
  revenue_from_operations: 1000, total_income: 1020, profit_before_tax: 150, profit_after_tax: 110, finance_costs: 30, depreciation_amortisation: 40, ebitda: 220,
  current_assets: 600, current_liabilities: 400, total_debt: 300, total_equity: 500, total_assets: 1400, trade_receivables: 100, inventory: 200, ...over,
} as FinancialStatement);
const prior = s({ period_label: "FY23", period_end_date: "2023-03-31", total_equity: 400, trade_receivables: 150, inventory: 200 });

test("ratio check: current ratio and debt to equity agree when the statements were read right", () => {
  assert.equal(checkRow("current_ratio", 1.5, s(), prior, 10, "FY24").status, "agrees");
  assert.equal(checkRow("debt_equity", 0.6, s(), prior, 10, "FY24").status, "agrees");
  const off = checkRow("current_ratio", 2.4, s(), prior, 10, "FY24");
  assert.equal(off.status, "differs");
  assert.match(off.note ?? "", /current assets and current liabilities/);
});

test("ratio check: return on equity agrees on the average or the closing equity, printed as a percentage or a fraction", () => {
  assert.equal(checkRow("roe", 24.44, s(), prior, 10, "FY24").status, "agrees"); // 110 / average(500, 400)
  assert.equal(checkRow("roe", 22, s(), prior, 10, "FY24").definition, "profit after tax / closing equity");
  assert.equal(checkRow("roe", 0.22, s(), prior, 10, "FY24").status, "agrees");
});

test("ratio check: a turnover printed in days is matched as days", () => {
  const r = checkRow("receivables_turnover", 45.6, s(), prior, 10, "FY24"); // 365 / (1000 / average(100, 150))
  assert.equal(r.status, "agrees");
  assert.match(r.definition ?? "", /in days/);
});

test("ratio check: a ratio Sentinel cannot work out is not checked, with the reason, and the first year never fails for want of an average", () => {
  assert.equal(checkRow("dscr", 2.1, s(), prior, 10, "FY24").status, "not_checked");
  assert.match(checkRow("payables_turnover", 5, s(), prior, 10, "FY24").note ?? "", /purchases/);
  const first = checkRow("roe", 40, prior, null, 10, "FY23");
  assert.equal(first.status, "not_checked");
  assert.match(first.note ?? "", /averages/);
});

test("ratio check: a table read as consolidated that matches the standalone statements is reported as agreeing, and says so", () => {
  const ws = { id: "w", company_name: "Co", sector: "nbfc", comparison_basis: "consolidated" } as Workspace;
  const notes = JSON.stringify({ v: 1, r: {}, f: [], q: [{ i: "net_margin", c: 11, v: 9, p: 33, b: "consolidated" }] });
  const rows = buildRatioCheck(ws, [
    s({ basis: "standalone" }), s({ basis: "consolidated", profit_after_tax: 300, annual_report_notes: notes }),
  ]);
  assert.equal(rows[0].status, "agrees");
  assert.match(rows[0].note ?? "", /standalone/);
});
