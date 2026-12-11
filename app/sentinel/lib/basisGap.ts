// Sentinel - standalone against consolidated. A lender to the listed company lends to the parent, whose own (standalone) statements can look very different
// from the group's (consolidated). When both are on file for the same year, this puts the two side by side and says what stands out. It reads figures already on
// file; it does not read the notes. When only one basis is on file it says so, because the other basis is then a blind spot, not a clean result.
//
// The thresholds are starting assumptions, not calibrated values.

import type { FinancialStatement, Workspace } from "./types";
import { toCrore } from "./units";

export const BASIS_THRESHOLDS = {
  /** Standalone revenue below this share of consolidated: most of the group's business sits outside the borrower. */
  revenue_share_low: 0.5,
  /** Standalone cash below this share of consolidated cash while the group holds cash: the cash is in subsidiaries, not at the borrower. */
  cash_share_low: 0.3,
  /** Standalone debt above this share of consolidated debt. Shown for information; a high share is normal for a holding-company borrower. */
  debt_share_high: 0.9,
} as const;

export type BasisGapItem = { id: string; text: string; severity: "medium" | "info" };
export type BasisGap =
  | { status: "both"; period_label: string; rows: { line: string; standalone: number | null; consolidated: number | null }[]; items: BasisGapItem[] }
  | { status: "one_basis"; period_label: string; present: "standalone" | "consolidated"; reason: string }
  | null;

const LINES: { line: string; get: (s: FinancialStatement) => number | null }[] = [
  { line: "Revenue", get: (s) => s.revenue_from_operations },
  { line: "Profit before tax", get: (s) => s.profit_before_tax },
  { line: "Total debt", get: (s) => s.total_debt },
  { line: "Cash and equivalents", get: (s) => s.cash_and_equivalents },
  { line: "Total equity", get: (s) => s.total_equity },
];

export function buildBasisGap(workspace: Workspace, statements: FinancialStatement[]): BasisGap {
  const fy = statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY").sort((a, b) => b.period_end_date.localeCompare(a.period_end_date));
  if (fy.length === 0) return null;
  const latest = fy[0];
  const same = fy.filter((s) => s.period_end_date === latest.period_end_date);
  const standalone = same.find((s) => s.basis === "standalone") ?? null;
  const consolidated = same.find((s) => s.basis === "consolidated") ?? null;
  if (!standalone || !consolidated) {
    const present = standalone ? "standalone" : "consolidated";
    return { status: "one_basis", period_label: latest.period_label, present, reason: `Only the ${present} statement for ${latest.period_label} is on file, so the other basis was not compared. A group's borrower can look different on the basis not read.` };
  }
  const u = workspace.currency_unit;
  const cr = (v: number | null) => (v == null ? null : toCrore(v, u));
  const rows = LINES.map((l) => ({ line: l.line, standalone: cr(l.get(standalone)), consolidated: cr(l.get(consolidated)) }));
  const get = (name: string) => rows.find((r) => r.line === name)!;
  const items: BasisGapItem[] = [];
  const rev = get("Revenue"), pbt = get("Profit before tax"), debt = get("Total debt"), cash = get("Cash and equivalents");
  if (rev.standalone != null && rev.consolidated != null && rev.consolidated > 0 && rev.standalone / rev.consolidated < BASIS_THRESHOLDS.revenue_share_low)
    items.push({ id: "revenue_share", severity: "medium", text: `Standalone revenue is ${Math.round((rev.standalone / rev.consolidated) * 100)}% of consolidated: most of the group's business sits outside the borrower itself.` });
  if (pbt.standalone != null && pbt.consolidated != null && pbt.consolidated > 0 && pbt.standalone < 0)
    items.push({ id: "standalone_loss", severity: "medium", text: "The standalone entity made a loss before tax while the group made a profit." });
  // Only worth saying when the group has borrowings the parent's cash would have to serve; for a debt-free group it is just where the cash sits.
  if (debt.consolidated != null && debt.consolidated > 0 && cash.standalone != null && cash.consolidated != null && cash.consolidated > 0 && cash.standalone / cash.consolidated < BASIS_THRESHOLDS.cash_share_low)
    items.push({ id: "cash_in_subsidiaries", severity: "medium", text: `Standalone cash is ${Math.round((cash.standalone / cash.consolidated) * 100)}% of the group's: most of the cash is in subsidiaries, which may not be free to repay the borrower's debt.` });
  if (debt.standalone != null && debt.consolidated != null && debt.consolidated > 0 && debt.standalone / debt.consolidated > BASIS_THRESHOLDS.debt_share_high)
    items.push({ id: "debt_at_parent", severity: "info", text: `${Math.round((debt.standalone / debt.consolidated) * 100)}% of the group's debt is at the standalone entity.` });
  return { status: "both", period_label: latest.period_label, rows, items };
}
