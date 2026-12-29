// The four sums on the Statements page, on the printed figures of real reports (JSW Steel FY2015-16, GVK FY2015-16, HCC FY2017-18).
import test from "node:test";
import assert from "node:assert/strict";
import { sumChecks } from "../../app/sentinel/lib/sumChecks";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

const st = (f: Partial<FinancialStatement>) => f as FinancialStatement;
const by = (s: FinancialStatement) => Object.fromEntries(sumChecks(s).map((c) => [c.id, c]));

test("a standalone statement that ties: all four add up", () => {
  const c = by(st({ revenue_from_operations: 40000, other_income: 500, total_income: 40500, total_expenses: 39706.08, exceptional_items: 5860.45, profit_before_tax: -5066.53, tax_expense: -1568.25, profit_after_tax: -3498.28, total_assets: 71766.44, total_liabilities: 50013.48, total_equity: 21752.96 }));
  for (const id of ["income", "profit", "tax", "balance"]) assert.equal(c[id].status, "adds_up", id);
});

test("the old tax figure is caught, with the gap and the line to check", () => {
  const c = by(st({ profit_before_tax: -5066.53, tax_expense: -1676.98, profit_after_tax: -3498.28 }));
  assert.equal(c.tax.status, "off");
  assert.equal(c.tax.gap, -108.73);
  assert.match(c.tax.check, /tax lines/);
  assert.equal(c.income.status, "not_on_file");
});

test("before Ind AS, a group's associates' and minority shares below tax make the profit tie (JSW Steel consolidated)", () => {
  const c = by(st({ profit_before_tax: -2374.81, tax_expense: -1524.05, share_of_associates: 13.78, minority_interest: -95.03, profit_after_tax: -741.95 }));
  assert.equal(c.tax.status, "adds_up");
  assert.match(c.tax.how!, /associates' and minority/);
});

test("a minority share printed as a split of the profit is not deducted (GVK consolidated)", () => {
  const c = by(st({ profit_before_tax: -137239, tax_expense: 2846, share_of_associates: 18833, minority_interest: -27834, profit_after_tax: -121252 }));
  assert.equal(c.tax.status, "adds_up");
  assert.match(c.tax.how!, /associates' share, printed below tax/);
});

test("under Ind AS, the associates' share above profit before tax makes income less expenses tie (HCC consolidated)", () => {
  const c = by(st({ total_income: 10188.54, total_expenses: 11089.66, exceptional_items: 160.19, share_of_associates: -38.9, profit_before_tax: -1100.21 }));
  assert.equal(c.profit.status, "adds_up");
  assert.match(c.profit.how!, /above profit before tax/);
});

test("rounding in the printed figures is not called a gap", () => {
  const c = by(st({ revenue_from_operations: 1395.52, other_income: 135.19, total_income: 1530.7 }));
  assert.equal(c.income.status, "adds_up");
});
