// Sentinel - what happens to the borrower's cover and covenants if sales fall. The latest annual statement is the base; sales
// fall by 10, 20 and 30%. Costs that move with sales fall with them, the rest stay, so EBITDA falls by the fall in sales times
// the contribution (revenue less variable costs). Finance costs, depreciation, other income, debt and cash stay where they
// were, and equity loses the year's lost profit after tax. It is a sensitivity on one year's figures, not a forecast.
//
// The split of costs into variable and fixed is not printed. Where the statement prints a cost of goods sold, that is taken as
// the variable part; otherwise the analyst picks a share, starting at 60% of operating costs (a starting assumption).

import { evaluateOn, METRIC_INFO, type CovenantResult, type CovenantRow } from "../covenants";
import type { FinancialStatement } from "../types";

export const STRESS_DROPS = [0, 0.1, 0.2, 0.3] as const;
export const DEFAULT_VARIABLE_SHARE = 0.6;

export type StressBase = {
  statement: FinancialStatement;
  revenue: number;
  ebitda: number;
  /** Revenue less EBITDA: what the business spent to earn its sales, before depreciation and finance costs. */
  operating_costs: number;
  variable_costs: number;
  /** revenue - variable costs: what each rupee of lost sales takes off EBITDA, in total. */
  contribution: number;
  /** Where the variable costs came from, in words. */
  variable_basis: string;
  ebit: number;
  finance_costs: number;
  net_debt: number | null;
  tax_rate: number;
};

export type StressCase = {
  drop: number;
  revenue: number;
  ebitda: number;
  ebit: number;
  interest_cover: number | null;
  net_debt_ebitda: number | null;
  /** Profit after tax lost against the base year. */
  profit_lost: number;
  covenants: CovenantResult[];
};

export type StressResult = {
  base: StressBase;
  cases: StressCase[];
  /** The fall in sales, as a fraction, at which EBIT no longer covers finance costs (interest cover 1.0x). Null when it never does in the model, or already does not. */
  breakeven_interest: number | null;
  /** Per covenant: the fall in sales at which it is breached; 0 when it already is; null when sales do not move it or it is never reached. */
  covenant_breaks: { covenant: CovenantRow; drop: number | null; why: string }[];
};

/** The base year for the test, or why there is none. `variableShare` is used only where no cost of goods sold is printed. */
export function stressBase(s: FinancialStatement | null, variableShare = DEFAULT_VARIABLE_SHARE): StressBase | { missing: string } {
  if (!s) return { missing: "No annual statement is on file." };
  const rev = s.revenue_from_operations;
  if (!(rev > 0)) return { missing: `${s.period_label}: revenue is not on file.` };
  if (s.ebitda == null) return { missing: `${s.period_label}: EBITDA is not on file, so the effect of lower sales on earnings cannot be worked out.` };
  if (s.finance_costs == null) return { missing: `${s.period_label}: finance costs are not on file, so interest cover cannot be worked out.` };
  const opex = rev - s.ebitda;
  const cogs = s.cost_of_goods_sold;
  const useCogs = cogs != null && cogs > 0 && cogs <= opex;
  const variable = useCogs ? cogs! : Math.max(0, opex) * variableShare;
  if (rev - variable <= 0) return { missing: `${s.period_label}: costs that move with sales (${useCogs ? "cost of goods sold as printed" : `${Math.round(variableShare * 100)}% of operating costs`}) are more than revenue, so each sale loses money before fixed costs and a fall in sales would only shrink the loss. The test is not drawn; read the operating loss itself.` };
  const pbt = s.profit_before_tax;
  const tax = s.tax_expense != null && pbt > 0 ? Math.min(0.4, Math.max(0, s.tax_expense / pbt)) : 0.25;
  return {
    statement: s, revenue: rev, ebitda: s.ebitda, operating_costs: opex, variable_costs: variable, contribution: rev - variable,
    variable_basis: useCogs ? `cost of goods sold as printed (${Math.round((cogs! / rev) * 100)}% of revenue)` : `${Math.round(variableShare * 100)}% of operating costs, an assumption you can change`,
    ebit: pbt + s.finance_costs, finance_costs: s.finance_costs,
    net_debt: s.total_debt != null && s.cash_and_equivalents != null ? s.total_debt - s.cash_and_equivalents : null,
    tax_rate: tax,
  };
}

/** The statement as it would read after a fall in sales, for the covenant tests. */
function stressed(b: StressBase, drop: number): { s: FinancialStatement; lostEbitda: number; lostProfit: number } {
  const lostEbitda = drop * b.contribution;
  const lostProfit = lostEbitda * (1 - b.tax_rate);
  const s0 = b.statement;
  const s: FinancialStatement = {
    ...s0,
    revenue_from_operations: b.revenue * (1 - drop),
    ebitda: b.ebitda - lostEbitda,
    profit_before_tax: s0.profit_before_tax - lostEbitda,
    profit_after_tax: s0.profit_after_tax - lostProfit,
    total_equity: s0.total_equity == null ? null : s0.total_equity - lostProfit,
  };
  return { s, lostEbitda, lostProfit };
}

const SALES_LINKED = new Set(["net_debt_ebitda", "interest_cover", "debt_equity", "tol_tnw", "min_net_worth"]);

export function runStress(b: StressBase, covenants: CovenantRow[], today: string, drops: readonly number[] = STRESS_DROPS): StressResult {
  const cases = drops.map((drop) => {
    const { s, lostProfit } = stressed(b, drop);
    const ebit = b.ebit - drop * b.contribution;
    const ebitda = s.ebitda!;
    return {
      drop, revenue: s.revenue_from_operations, ebitda, ebit,
      interest_cover: b.finance_costs > 0 ? ebit / b.finance_costs : null,
      net_debt_ebitda: b.net_debt != null && ebitda > 0 ? b.net_debt / ebitda : null,
      profit_lost: lostProfit,
      covenants: covenants.map((c) => evaluateOn(c, s, today)),
    };
  });
  const breakeven_interest = b.finance_costs > 0 && b.contribution > 0 ? clampDrop((b.ebit - b.finance_costs) / b.contribution) : null;
  const covenant_breaks = covenants.map((c) => ({ covenant: c, ...breakAt(b, c, today) }));
  return { base: b, cases, breakeven_interest, covenant_breaks };
}

const clampDrop = (d: number) => (d < 0 ? 0 : d >= 1 ? null : d);

/** The fall in sales at which a covenant is first breached, found by halving on the same model the cases use. */
function breakAt(b: StressBase, c: CovenantRow, today: string): { drop: number | null; why: string } {
  const label = METRIC_INFO[c.metric].label;
  if (!SALES_LINKED.has(c.metric)) return { drop: null, why: `${label} is a balance-sheet ratio this test does not move.` };
  const at = (d: number) => evaluateOn(c, stressed(b, d).s, today);
  const now = at(0);
  if (now.status === "unknown") return { drop: null, why: now.reason };
  if (now.status === "breach") return { drop: 0, why: `Already breached in ${b.statement.period_label}.` };
  if (at(0.999).status !== "breach") return { drop: null, why: `Not breached even if sales fell almost to nothing, on this model.` };
  let lo = 0, hi = 0.999;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid).status === "breach") hi = mid; else lo = mid;
  }
  return { drop: hi, why: `${label} passes its limit once sales fall about ${(hi * 100).toFixed(0)}%.` };
}
