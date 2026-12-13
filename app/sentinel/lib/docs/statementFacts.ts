// Sentinel - the company's saved statements (annual and quarterly) seen as dated facts, so a cross-check can set
// GST sales or a stock statement against audited revenue and inventory without saving the statements twice.

import { croreFactor } from "../units";
import type { FinancialStatement } from "../types";
import { addMonths, monthKey } from "./facts";
import type { PeriodFact } from "./types";

/** Statement fields that become facts, with the metric key they take. */
export const STATEMENT_METRICS: { field: keyof FinancialStatement; metric: string }[] = [
  { field: "revenue_from_operations", metric: "revenue_from_operations" },
  { field: "cost_of_goods_sold", metric: "cost_of_goods_sold" },
  { field: "ebitda", metric: "ebitda" },
  { field: "finance_costs", metric: "finance_costs" },
  { field: "profit_after_tax", metric: "profit_after_tax" },
  { field: "inventory", metric: "inventory" },
  { field: "trade_payables", metric: "trade_payables" },
  { field: "trade_receivables", metric: "trade_receivables" },
];

const rupees = (v: unknown, factor: number): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * factor * 1e7 * 100) / 100 : null);

/** First day of the period that ends on `end`, `months` long. */
export function periodStartFor(end: string, months: number): string {
  return `${addMonths(monthKey(end), -(months - 1))}-01`;
}

export function statementFacts(statements: FinancialStatement[], currencyUnit: string | null | undefined, basis?: string): PeriodFact[] {
  const factor = croreFactor(currencyUnit);
  const out: PeriodFact[] = [];
  for (const s of statements) {
    if (!s.period_end_date) continue;
    if (basis && s.basis !== basis) continue;
    const year = s.period_type === "FY";
    const start = periodStartFor(s.period_end_date, year ? 12 : 3);
    for (const { field, metric } of STATEMENT_METRICS) {
      const value = rupees(s[field], factor);
      if (value === null) continue; // a blank stays a blank
      out.push({
        period_start: start,
        period_end: s.period_end_date,
        grain: year ? "year" : "quarter",
        metric,
        dimension_type: "total",
        dimension_key: "",
        value,
        unit: "INR",
        source_ref: `${s.period_label} ${s.basis} statement${s.source_file ? `, ${s.source_file}` : ""}`,
        confidence: "high",
      });
    }
  }
  return out;
}
