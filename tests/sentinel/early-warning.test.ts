// Early signs kept apart from what a report admits (lib/earlyWarning.ts, docs/backtest/AMENDMENT-2026-12-29-i.md).

import { test } from "node:test";
import assert from "node:assert/strict";
import { earlyVerdict, earlyVerdictV2, figureSigns, findingTiming } from "../../app/sentinel/lib/earlyWarning";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

const fy = (over: Partial<FinancialStatement> = {}): FinancialStatement => ({
  workspace_id: "w", review_cycle_id: null, period_type: "FY", period_label: "FY17", period_end_date: "2017-03-31", basis: "consolidated",
  revenue_from_operations: 1000, profit_before_tax: 100, profit_after_tax: 70, finance_costs: 50, depreciation_amortisation: 10, ebitda: 160, total_expenses: 900,
  cash_from_operations: 80, trade_receivables: 100, total_debt: 500, cash_and_equivalents: 50, total_equity: 800, ...over,
} as FinancialStatement);

test("a CARO default answer, unpaid dues, a modified opinion and a lender's divergence are what the report admits; everything else is an early sign", () => {
  for (const id of ["caro16_viii", "caro16_viii_a", "caro_ix_a", "caro16_vii_a", "caro_vii", "auditor_report", "lender_divergence", "lender_default"]) assert.equal(findingTiming(id), "admitted", id);
  for (const id of ["caro16_iii_a", "rpt_loans_to_insiders", "disclosure_auditor_resigned", "leverage_interest_cover", "maturity_borrowings", "lender_alm_year"]) assert.equal(findingTiming(id), "early", id);
});

test("a healthy year raises no figure sign", () => {
  assert.deepEqual(figureSigns(fy(), fy({ period_label: "FY16", period_end_date: "2016-03-31" }), false), []);
});

test("interest cover under one, cash used two years running, and receivables stretching are each raised with the figures behind them", () => {
  const prior = fy({ period_label: "FY16", period_end_date: "2016-03-31", cash_from_operations: -20, trade_receivables: 100 });
  const s = fy({ profit_before_tax: -80, profit_after_tax: -80, finance_costs: 120, cash_from_operations: -40, trade_receivables: 200, ebitda: 50 });
  const ids = figureSigns(s, prior, false).map((x) => x.id);
  assert.ok(ids.includes("fig_interest_cover"));
  assert.ok(ids.includes("fig_cfo_negative_twice"));
  assert.ok(ids.includes("fig_receivable_days"));
  assert.ok(ids.includes("fig_net_debt_ebitda")); // 450 net debt / 50 EBITDA = 9x
});

test("a lender gets no figure signs, and a missing figure raises nothing rather than a guess", () => {
  const bad = fy({ profit_before_tax: -80, finance_costs: 120 });
  assert.deepEqual(figureSigns(bad, null, true), []);
  assert.deepEqual(figureSigns(fy({ finance_costs: null as unknown as number, cash_from_operations: null as unknown as number, trade_receivables: null as unknown as number, ebitda: null as unknown as number }), null, false), []);
});

test("flagged early: one high early sign, or two medium figure signs; an admitted finding alone does not count", () => {
  assert.equal(earlyVerdict([{ id: "caro16_viii", severity: "high" }], []).flagged, false);
  assert.equal(earlyVerdict([{ id: "rpt_loans_to_insiders", severity: "high" }], []).flagged, true);
  const med = (id: string) => ({ id, severity: "medium" as const, title: "", detail: "" });
  assert.equal(earlyVerdict([], [med("fig_profit_not_cash")]).flagged, false);
  assert.equal(earlyVerdict([], [med("fig_profit_not_cash"), med("fig_receivable_days")]).flagged, true);
});

test("early-v2: one bad year of interest cover alone is not a flag; two in a row is", () => {
  const prior = fy({ period_label: "FY16", period_end_date: "2016-03-31" });
  const bad = fy({ profit_before_tax: -80, profit_after_tax: -80, finance_costs: 120, ebitda: 300 });
  const once = figureSigns(bad, prior, false);
  assert.equal(earlyVerdict([], once).flagged, true);
  assert.equal(earlyVerdictV2([], once).flagged, false);
  const twice = figureSigns(bad, fy({ period_label: "FY16", period_end_date: "2016-03-31", profit_before_tax: -10, finance_costs: 100 }), false);
  assert.equal(earlyVerdictV2([], twice).flagged, true);
});
