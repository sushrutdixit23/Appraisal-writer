// The Credit page's figures (lib/credit/view.ts): the debt wall on the statements' scale, the cash bridge, debt service cover and off-balance-sheet exposure,
// each from the company's own report and none estimated.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCreditView } from "../../app/sentinel/lib/credit/view";
import type { FinancialStatement, Workspace } from "../../app/sentinel/lib/types";

const ws = (over: Partial<Workspace> = {}): Workspace => ({ id: "w", owner_id: "me", company_name: "Steel Co", sector: "manufacturing", industry: "Steel", is_public_reference: false, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated", ...over } as Workspace);

const notes = (k: object) => JSON.stringify({ v: 1, r: {}, f: [], q: [], k });

const year = (label: string, end: string, over: Partial<FinancialStatement> = {}): FinancialStatement => ({
  workspace_id: "w", review_cycle_id: null, period_type: "FY", period_label: label, period_end_date: end, basis: "consolidated",
  revenue_from_operations: 1000, profit_before_tax: 100, profit_after_tax: 75, finance_costs: 50, depreciation_amortisation: 40, ebitda: 190,
  cash_from_operations: 160, capex: 60, cash_and_equivalents: 30, total_debt: 400, total_equity: 500, total_assets: 1200, ...over,
} as FinancialStatement);

const wall = { page: 130, unit: "lakh", year: 2026, labels: ["On demand", "Within 1 year", "1-5 years", "More than 5 years"], within_year_buckets: 2, borrowings: [5000, 5000, 20000, 10000], total: 40000, rows: ["Borrowings ..."] };

test("credit: the debt wall is put on the statements' scale from the unit the note prints, and on demand counts as due within the year", () => {
  const v = buildCreditView(ws(), [year("FY25", "2025-03-31"), year("FY26", "2026-03-31", { annual_report_notes: notes({ debt_wall: wall }) })]);
  assert.ok(v.wall);
  assert.deepEqual(v.wall!.values, [50, 50, 200, 100]);
  assert.equal(v.wall!.within_year, 100);
  assert.equal(v.wall!.total, 400);
  assert.equal(v.latest?.label, "FY26");
});

test("credit: debt service cover is operating cash against finance costs plus what falls due in twelve months, and the bridge ends on what is left", () => {
  const v = buildCreditView(ws(), [year("FY26", "2026-03-31", { annual_report_notes: notes({ debt_wall: wall }) })]);
  assert.equal(v.dscr?.cash, 1.07); // 160 / (50 + 100)
  assert.equal(v.dscr?.classic, 1.1); // (75 + 40 + 50) / 150
  const steps = v.bridge!.steps;
  assert.deepEqual(steps.map((s) => s.id), ["ebitda", "wc", "cfo", "capex", "interest", "due", "left"]);
  assert.equal(steps[steps.length - 1].value, 160 - 60 - 50 - 100);
});

test("credit: a maturity table with no unit is used only at the one scale that matches the balance sheet, and otherwise not drawn", () => {
  const near = { ...wall, unit: null, borrowings: [40, 0, 0, 0], total: 40000 * 1e5 };
  const matched = buildCreditView(ws(), [year("FY26", "2026-03-31", { total_debt: 410, annual_report_notes: notes({ debt_wall: { ...near, borrowings: [4000000000, 0, 0, 0], total: 4000000000 } }) })]);
  assert.equal(matched.wall?.total, 400, "rupees, put in crore");
  assert.match(matched.wall!.unit_note, /prints no unit/);
  const far = buildCreditView(ws(), [year("FY26", "2026-03-31", { total_debt: 900, annual_report_notes: notes({ debt_wall: { ...near, borrowings: [4000000000, 0, 0, 0], total: 4000000000 } }) })]);
  assert.equal(far.wall, null);
  assert.match(far.wall_missing ?? "", /prints no unit/);
});

test("credit: a lender gets no debt wall or debt service cover, and says why", () => {
  const v = buildCreditView(ws({ sector: "nbfc" }), [year("FY26", "2026-03-31", { annual_report_notes: notes({ debt_wall: wall }) })]);
  assert.equal(v.lender, true);
  assert.equal(v.wall, null);
  assert.equal(v.dscr, null);
  assert.match(v.wall_missing ?? "", /lender/);
});

test("credit: contingent liabilities and related-party lending as a share of net worth, both years, and an implausible figure is not shown", () => {
  const v = buildCreditView(ws(), [
    year("FY25", "2025-03-31", { total_equity: 400 }),
    year("FY26", "2026-03-31", { annual_report_notes: notes({ contingent: { page: 98, unit: "crore", current: 125, prior: 60, basis: "printed_total", count: 1 }, related_exposure: { page: 120, unit: "lakh", given: 5000, rows: [] } }) }),
  ]);
  assert.deepEqual(v.exposure.map((e) => [e.label, e.contingent, e.contingent_share, e.related]), [["FY25", 60, 0.15, null], ["FY26", 125, 0.25, 50]]);
  const silly = buildCreditView(ws(), [year("FY26", "2026-03-31", { annual_report_notes: notes({ contingent: { page: 98, unit: "crore", current: 99999, prior: null, basis: "printed_total", count: 1 } }) })]);
  assert.equal(silly.exposure[0].contingent, null, "more than three times net worth is a misread, not a fact");
  assert.deepEqual(silly.sources, [{ what: "Contingent liabilities", page: 98 }]);
});

test("credit: a line the report does not print stays not read, never zero", () => {
  const v = buildCreditView(ws(), [year("FY26", "2026-03-31", { capex: null, ebitda: null, annual_report_notes: null })]);
  assert.equal(v.wall, null);
  assert.equal(v.dscr?.cash, null);
  assert.ok(v.bridge, "EBITDA is worked out from profit before tax, finance costs and depreciation");
  assert.ok(!v.bridge!.steps.some((s) => s.id === "capex"));
  assert.ok(v.bridge!.notes.some((n) => /Capex was not read/.test(n)));
});

test("credit: a lender's maturity pattern is drawn as the gap bucket by bucket, with the year's gap as a share of what falls due", () => {
  const alm = { page: 215, unit: "lakh", in: [100, 0, 0, 0, 0, 50, 50, 50, 50, 50], out: [200, 0, 0, 0, 0, 20, 20, 20, 20, 20], month: 1, year: 5 };
  const v = buildCreditView(ws({ sector: "nbfc", company_name: "Housing Finance" }), [year("FY18", "2018-03-31", { total_debt: 3, annual_report_notes: notes({ alm, lender: { page: 178, crar: [15.29, 19.12] } }) })]);
  assert.ok(v.gap);
  assert.deepEqual(v.gap!.labels.slice(-2), ["7-10 years", "Over 10 years"]);
  assert.equal(v.gap!.within_year.out, 2); // 200 lakh = 2 crore
  assert.equal(v.gap!.within_year.in, 1);
  assert.equal(v.gap!.within_year.gap, -1);
  assert.equal(v.gap!.within_month.gap, -1);
  assert.equal(v.lender_ratios?.crar, 15.29);
  assert.equal(v.wall, null);
});
