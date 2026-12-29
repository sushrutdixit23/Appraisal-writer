// Sentinel — financial engine, rebuilt around workspace_id. The one real
// correctness fix in this rebuild: `is_subject` is no longer a static
// flag anywhere (it used to live in COMPANY_CONFIG, hardcoding Apollo
// Tyres as permanently "the" subject). It's now a parameter to
// buildPeerTable — whichever workspace you're viewing from is the
// subject, and every other company in that sector becomes a peer. Open
// JK Tyre's workspace and JK Tyre is the subject; Apollo becomes a peer.

import { getSectorConfig } from "./config";
import { croreFactor } from "./units";
import { computeValuation } from "./valuation";
import type { FinancialStatement, PeerRow, Workspace } from "./types";
import { peersOf } from "./peers";

/** Same workspace, same period type, same basis, period ending exactly one
 * year earlier (year - 1, same month). Deliberately strict - a quarterly
 * statement never silently pairs against a full-year one, and a
 * consolidated year is never compared with a standalone one: the two bases
 * differ by subsidiaries' results, so the growth rate between them would be
 * an artefact of the basis, not of the business. When both bases exist for
 * last year the matching one wins whatever order the rows arrive in. */
export function findPriorYear(
  stmt: FinancialStatement,
  all: FinancialStatement[]
): FinancialStatement | null {
  const [y, m] = stmt.period_end_date.split("-").map(Number);
  for (const other of all) {
    const [oy, om] = other.period_end_date.split("-").map(Number);
    if (
      other.workspace_id === stmt.workspace_id &&
      other.period_type === stmt.period_type &&
      other.basis === stmt.basis &&
      oy === y - 1 &&
      om === m
    ) {
      return other;
    }
  }
  return null;
}

/** Evaluate every sector-configured ratio for one statement. A ratio
 * that can't be computed (missing field, no prior year, zero
 * denominator) resolves to null rather than throwing. */
export function computeRatios(
  stmt: FinancialStatement,
  prior: FinancialStatement | null,
  sector: string
): Record<string, number | null> {
  const cfg = getSectorConfig(sector);
  const out: Record<string, number | null> = {};
  for (const ratio of cfg.derived_ratios) {
    try {
      const v = ratio.compute(stmt, prior);
      out[ratio.id] = v == null || Number.isNaN(v) ? null : v;
    } catch {
      out[ratio.id] = null;
    }
  }
  return out;
}

/** Build the peer comparison table for one workspace's view: the peer
 * set is every OTHER workspace in the same sector, plus the subject
 * itself, each represented by its most recent period of the given type.
 * Rows are basis-labeled against each workspace's own comparison_basis,
 * never silently normalized. Sorted by revenue, descending. */
export function buildPeerTable(
  workspaces: Workspace[],
  statements: FinancialStatement[],
  subjectWorkspaceId: string,
  periodType: string = "FY"
): PeerRow[] {
  const subject = workspaces.find((w) => w.id === subjectWorkspaceId);
  if (!subject) return [];

  // Within its industry when enough companies share it, else with the rest of its sector (lib/peers.ts).
  const sectorPeers = peersOf(subject, workspaces).peers;
  const wsById = new Map(sectorPeers.map((w) => [w.id, w]));

  const candidates = statements.filter(
    (s) => s.period_type === periodType && wsById.has(s.workspace_id)
  );
  // Latest period per company. If two statements end on the same date (the
  // standalone and the consolidated filing for one year), the company's own
  // comparison basis wins, so the pick never depends on row order.
  const latestByWorkspace = new Map<string, FinancialStatement>();
  for (const s of candidates) {
    const current = latestByWorkspace.get(s.workspace_id);
    if (!current || s.period_end_date > current.period_end_date) {
      latestByWorkspace.set(s.workspace_id, s);
    } else if (
      s.period_end_date === current.period_end_date &&
      s.basis !== current.basis &&
      s.basis === wsById.get(s.workspace_id)!.comparison_basis
    ) {
      latestByWorkspace.set(s.workspace_id, s);
    }
  }

  const rows: PeerRow[] = [];
  for (const stmt of latestByWorkspace.values()) {
    const ws = wsById.get(stmt.workspace_id)!;
    const prior = findPriorYear(stmt, statements);
    const ratios = computeRatios(stmt, prior, ws.sector);
    // Everything absolute is converted to crore here, once, so a company
    // entered in lakh or million lines up with one entered in crore.
    const f = croreFactor(ws.currency_unit);
    // Valuation needs the workspace's own market price (not a statement line), so it is computed here rather
    // than through the sector ratio registry, and merged into the same ratios map getMetricValue already reads.
    Object.assign(ratios, computeValuation(ws, stmt, f));

    let basisCaveat: string | null = null;
    if (stmt.basis !== ws.comparison_basis) {
      basisCaveat = `using ${stmt.basis} \u2014 ${ws.comparison_basis} not available in current extract`;
    }

    rows.push({
      workspace_id: ws.id,
      company_name: ws.company_name,
      is_subject: ws.id === subjectWorkspaceId,
      period_label: stmt.period_label,
      basis: stmt.basis,
      basis_caveat: basisCaveat,
      revenue_cr: stmt.revenue_from_operations * f,
      pat_cr: stmt.profit_after_tax * f,
      pbt_cr: stmt.profit_before_tax * f,
      exceptional_items_cr: (stmt.exceptional_items ?? 0) * f,
      prior_revenue_cr: prior ? prior.revenue_from_operations * f : null,
      prior_pat_cr: prior ? prior.profit_after_tax * f : null,
      total_equity_cr: stmt.total_equity == null ? null : stmt.total_equity * f,
      unbilled_revenue_cr: stmt.unbilled_revenue == null ? null : stmt.unbilled_revenue * f,
      prior_unbilled_revenue_cr: prior?.unbilled_revenue == null ? null : prior.unbilled_revenue * f,
      has_prior_year: prior != null,
      ratios,
    });
  }

  rows.sort((a, b) => b.revenue_cr - a.revenue_cr);
  return rows;
}

/** One-line warning if the table mixes standalone and consolidated
 * bases — absolute figures are not comparable across rows in that case. */
export function mixedBasisWarning(rows: PeerRow[]): string | null {
  const bases = new Set(rows.map((r) => r.basis));
  if (bases.size <= 1) return null;
  const flagged = rows
    .filter((r) => r.basis_caveat != null)
    .map((r) => r.company_name);
  return (
    `Mixed basis in this table (${[...bases].sort().join(", ")}). ` +
    `Absolute figures (revenue, PAT) are not directly comparable across rows. ` +
    `Margin ratios are more comparable but not guaranteed equivalent. ` +
    `Affected: ${flagged.join(", ")}.`
  );
}

// Raw statement fields that can be plotted directly as-is (no ratio
// computation needed). Everything else passed to buildTimeSeries is
// looked up in that period's computeRatios() output instead.
const RAW_TIME_SERIES_FIELDS = new Set([
  "revenue_from_operations",
  "profit_after_tax",
  "profit_before_tax",
  "ebitda",
]);

/** One company's own history for a single metric, across every period
 * of the given type it has on file - sorted oldest to newest. metricKey
 * is either a raw FinancialStatement field name or a sector ratio id
 * (same ids used in buildPeerTable's `ratios` map). Unlike buildPeerTable,
 * this never cross-references other companies - it is purely this
 * workspace's own numbers over time. Periods where the metric can't be
 * computed are skipped rather than plotted as zero. */
export function buildTimeSeries(
  workspace: Workspace,
  statements: FinancialStatement[],
  metricKey: string,
  periodType: string = "FY"
): { label: string; value: number }[] {
  // One point per period. A company that has both its standalone and its consolidated statement for a period is plotted on its own comparison basis, never as
  // two points (or, worse, the later row silently replacing the one it was meant to show); a period with only the other basis is plotted on what exists.
  const byEnd = new Map<string, FinancialStatement>();
  for (const s of statements) {
    if (s.workspace_id !== workspace.id || s.period_type !== periodType) continue;
    const have = byEnd.get(s.period_end_date);
    if (!have || (s.basis === workspace.comparison_basis && have.basis !== workspace.comparison_basis)) byEnd.set(s.period_end_date, s);
  }
  const own = [...byEnd.values()].sort((a, b) => (a.period_end_date < b.period_end_date ? -1 : 1));

  const out: { label: string; value: number }[] = [];
  for (const stmt of own) {
    let value: number | null;
    if (RAW_TIME_SERIES_FIELDS.has(metricKey)) {
      const raw = (stmt as unknown as Record<string, number | null>)[metricKey];
      value = raw ?? null;
    } else {
      const prior = findPriorYear(stmt, statements);
      const ratios = computeRatios(stmt, prior, workspace.sector);
      Object.assign(ratios, computeValuation(workspace, stmt, croreFactor(workspace.currency_unit)));
      value = ratios[metricKey] ?? null;
    }
    if (value != null) out.push({ label: stmt.period_label, value });
  }
  return out;
}
