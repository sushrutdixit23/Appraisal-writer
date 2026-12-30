// The sales stress test on the Credit page (lib/credit/stress.ts): contribution, interest cover, net debt to EBITDA, covenants and the
// fall in sales at which each breaks.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { runStress, stressBase, type StressBase } from "../../app/sentinel/lib/credit/stress";
import type { CovenantRow } from "../../app/sentinel/lib/covenants";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

// Revenue 1,000; EBITDA 200, so operating costs 800; depreciation 40, other income 10: PBT 130 + finance 40 = EBIT 170.
const s = {
  id: "s", workspace_id: "w", period_type: "FY", period_label: "FY26", period_end_date: "2026-03-31", basis: "consolidated",
  revenue_from_operations: 1000, ebitda: 200, finance_costs: 40, profit_before_tax: 130, tax_expense: 32.5, profit_after_tax: 97.5,
  total_debt: 500, cash_and_equivalents: 100, total_equity: 600, total_liabilities: 900, current_assets: 400, current_liabilities: 300, cost_of_goods_sold: null,
} as unknown as FinancialStatement;

const cov = (metric: CovenantRow["metric"], comparator: "max" | "min", limit: number): CovenantRow => ({ id: metric, workspace_id: "w", name: metric, metric, comparator, limit_value: limit });

test("with no cost of goods sold, 60% of operating costs move with sales, and EBITDA falls by the contribution", () => {
  const b = stressBase(s) as StressBase;
  assert.equal(b.variable_costs, 480);
  assert.equal(b.contribution, 520);
  assert.equal(b.tax_rate, 0.25);
  const r = runStress(b, [], "2026-12-30");
  assert.deepEqual(r.cases.map((c) => Math.round(c.ebitda)), [200, 148, 96, 44]);
  assert.deepEqual(r.cases.map((c) => c.interest_cover!.toFixed(2)), ["4.25", "2.95", "1.65", "0.35"]);
  assert.equal(r.cases[0].net_debt_ebitda, 2);
  assert.equal(r.cases[2].net_debt_ebitda!.toFixed(2), (400 / 96).toFixed(2));
  // EBIT 170 - d x 520 = 40 at d = 25%.
  assert.equal(r.breakeven_interest!.toFixed(4), "0.2500");
});

test("a printed cost of goods sold is used as the variable cost instead of the assumption", () => {
  const b = stressBase({ ...s, cost_of_goods_sold: 600 } as FinancialStatement, 0.4) as StressBase;
  assert.equal(b.contribution, 400);
  assert.match(b.variable_basis, /cost of goods sold as printed \(60% of revenue\)/);
});

test("covenants: tested on each case, and the fall in sales that breaks each is found", () => {
  const r = runStress(stressBase(s) as StressBase, [cov("net_debt_ebitda", "max", 3), cov("interest_cover", "min", 2), cov("current_ratio", "min", 1.2), cov("debt_equity", "max", 0.9)], "2026-12-30");
  assert.deepEqual(r.cases.map((c) => c.covenants[0].status), ["ok", "tight", "breach", "breach"]); // 2.0x, 2.70x (10% of room), 4.17x, 9.09x against 3.0x
  assert.deepEqual(r.cases.map((c) => c.covenants[1].status), ["ok", "ok", "breach", "breach"]);
  // Net debt 400 / (200 - d x 520) = 3 at d = (200 - 133.33) / 520 = 12.8%.
  assert.equal(Math.round(r.covenant_breaks[0].drop! * 1000), 128);
  // EBIT 170 - d x 520 = 2 x 40 at d = 17.3%.
  assert.equal(Math.round(r.covenant_breaks[1].drop! * 1000), 173);
  assert.equal(r.covenant_breaks[2].drop, null);
  assert.match(r.covenant_breaks[2].why, /balance-sheet ratio this test does not move/);
  // Equity 600 loses the lost profit after tax: debt 500 / equity reaches 0.9 when equity is 555.6, a lost PAT of 44.4 = d x 520 x 0.75, d = 11.4%.
  assert.equal(Math.round(r.covenant_breaks[3].drop! * 1000), 114);
});

test("a covenant already breached says so, and a statement without EBITDA or finance costs says what is missing", () => {
  const r = runStress(stressBase(s) as StressBase, [cov("net_debt_ebitda", "max", 1.5)], "2026-12-30");
  assert.equal(r.covenant_breaks[0].drop, 0);
  assert.match((stressBase({ ...s, ebitda: null } as unknown as FinancialStatement) as { missing: string }).missing, /EBITDA is not on file/);
  assert.match((stressBase({ ...s, finance_costs: null } as unknown as FinancialStatement) as { missing: string }).missing, /finance costs are not on file/);
  assert.match((stressBase(null) as { missing: string }).missing, /No annual statement/);
  assert.match((stressBase({ ...s, ebitda: -300, cost_of_goods_sold: 1100 } as FinancialStatement) as { missing: string }).missing, /each sale loses money before fixed costs/);
});

test("on the 35 report companies: every year with the inputs runs with no NaN, and cover only falls as sales fall", () => {
  const seed = JSON.parse(fs.readFileSync(join(process.cwd(), "tests", "sentinel", "e2e", "report-seed.json"), "utf8")).tables.sentinel_statements as FinancialStatement[];
  let n = 0;
  for (const st of seed.filter((x) => x.period_type === "FY")) {
    const b = stressBase(st);
    if ("missing" in b) continue;
    n++;
    const r = runStress(b, [], "2026-12-30");
    for (const c of r.cases) for (const v of [c.revenue, c.ebitda, c.ebit, c.profit_lost]) assert.ok(Number.isFinite(v), `${st.source_file} ${st.period_label}`);
    const ic = r.cases.map((c) => c.interest_cover).filter((v): v is number => v != null);
    for (let i = 1; i < ic.length; i++) assert.ok(ic[i] <= ic[i - 1] + 1e-9, `${st.source_file} ${st.period_label}: ${ic}`);
  }
  assert.ok(n > 60, `${n} years`);
});
