// Sentinel - return on equity taken apart (DuPont) for the Credit page: how much of each year's return came from the margin
// on sales, from how hard the assets worked, and from borrowed money. The three parts are lib/ratios.ts dupont(); this file
// lines them up by year on one basis and says which part moved the return most from one year to the next.

import { dupont, type DuPont } from "../ratios";
import type { FinancialStatement } from "../types";

export type DuPontYear = DuPont & { label: string; period_end: string };

export type DuPontPart = "net_margin" | "asset_turnover" | "equity_multiplier";

export const PART_NAME: Record<DuPontPart, string> = {
  net_margin: "the margin on sales",
  asset_turnover: "how hard the assets worked",
  equity_multiplier: "borrowed money (leverage)",
};

const months = (a: string, b: string) => {
  const [ya, ma] = a.split("-").map(Number);
  const [yb, mb] = b.split("-").map(Number);
  return (yb - ya) * 12 + (mb - ma);
};

/** Up to `max` most recent full years on one basis, oldest first. A year's averages use the year before only when it is
 * the year just before (10 to 14 months earlier); otherwise the year-end balance stands alone. */
export function dupontYears(statements: FinancialStatement[], workspaceId: string, basis: string | null, max = 5): DuPontYear[] {
  const rows = statements
    .filter((s) => s.workspace_id === workspaceId && s.period_type === "FY" && (basis == null || s.basis === basis))
    .sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
  const out: DuPontYear[] = [];
  rows.forEach((s, i) => {
    const before = rows[i - 1];
    const prior = before && months(before.period_end_date, s.period_end_date) >= 10 && months(before.period_end_date, s.period_end_date) <= 14 ? before : null;
    const d = dupont(s, prior);
    if (d && Number.isFinite(d.return_on_equity)) out.push({ ...d, label: s.period_label, period_end: s.period_end_date });
  });
  return out.slice(-max);
}

/** Which part moved return on equity most between two years. ROE is a product, so each part's share of the change is its
 * change in log terms; it is only said when all six parts are positive (a loss or negative equity has no log). */
export function biggestMover(prev: DuPontYear, now: DuPontYear): { part: DuPontPart; up: boolean; share: number } | null {
  const parts: DuPontPart[] = ["net_margin", "asset_turnover", "equity_multiplier"];
  if (parts.some((p) => !(prev[p] > 0) || !(now[p] > 0))) return null;
  const moves = parts.map((p) => ({ part: p, d: Math.log(now[p] / prev[p]) }));
  const total = moves.reduce((a, m) => a + Math.abs(m.d), 0);
  if (total < 1e-9) return null;
  const top = moves.reduce((a, b) => (Math.abs(b.d) > Math.abs(a.d) ? b : a));
  return { part: top.part, up: top.d > 0, share: Math.abs(top.d) / total };
}
