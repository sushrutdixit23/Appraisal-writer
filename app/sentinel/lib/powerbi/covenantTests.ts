// Sentinel - a company's covenants tested on every annual statement on file, in the shape the Power BI kits load (FactCovenantTest).
// Amounts (net worth) come back in crore with `amount` true; the kit converts them to its own unit. Used by both kits.

import { covenantHistory, isAmountMetric, METRIC_INFO, type CovenantRow } from "../covenants";
import type { FinancialStatement, Workspace } from "../types";
import { toCrore } from "../units";
import type { CovenantTest } from "./starSchema";

export function covenantTestsFor(covenants: CovenantRow[], statements: FinancialStatement[], workspace: Workspace, today: string): CovenantTest[] {
  const ends = new Map(statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY").map((s) => [s.period_label, s.period_end_date]));
  return covenants.flatMap((c) => {
    const amount = isAmountMetric(c.metric);
    const crore = (v: number | null) => (v == null ? null : amount ? toCrore(v, workspace.currency_unit) : v);
    return covenantHistory({ ...c, workspace_id: workspace.id }, statements, workspace, today).map((r) => ({
      period_end: ends.get(r.period_label ?? "") ?? today, period: r.period_label ?? "", covenant: c.name, metric: METRIC_INFO[c.metric].label, comparator: c.comparator, amount,
      limit: crore(c.limit_value)!, value: crore(r.value), headroom: r.headroom, status: r.status === "ok" ? "Within limit" : r.status === "tight" ? "Tight" : r.status === "breach" ? "Breach" : "Not tested",
    }));
  });
}
