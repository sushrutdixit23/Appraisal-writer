// Sentinel - the credit read: one summary of a company's latest annual report that every export draws from (PDF credit pack, committee deck, Word memo
// cover), so no two files can tell a different story. Before this, the deck and the KPI PDF led with the health score ("Overall: Healthy") and the
// analyst's investigation drafts, while the memo led with the auditor's and the notes' findings; on the demo company the deck said Healthy over a
// fraud answer in CARO, a qualified opinion and a breached covenant.
//
// The order here is the order a credit officer reads: what the filing says first (findings, each with its page and printed words), then covenants,
// then what was not read, and only then the ratios the statements give. It adds no figure, rating or view of its own; it reuses the reading brief
// (readingBrief.ts), the findings list (portfolio.ts), the covenant check (covenants.ts) and the health score (health.ts). Pure: no I/O.

import { evaluateAll, METRIC_INFO, type CovenantResult, type CovenantRow } from "./covenants";
import { findPriorYear } from "./engine";
import { computeHealthScore, type HealthScore } from "./health";
import { FINDING_CATEGORIES, type FindingCategory } from "./memoParts";
import { findingsFor, type PortfolioFinding } from "./portfolio";
import { BRIEF_CAVEAT, buildReadingBrief, type BriefItem } from "./readingBrief";
import { getSectorConfig } from "./config";
import { COVENANT_LABEL, HEALTH_LABEL, type BrandColour, type Tone } from "./exportBrand";
import type { FinancialStatement, Workspace } from "./types";

export type TrendPoint = {
  period_label: string;
  revenue: number | null;
  ebitda: number | null;
  pat: number | null;
  ebitda_margin: number | null;
  debt_equity: number | null;
  current_ratio: number | null;
};

export type CovenantLine = {
  name: string;
  metric: string;
  limit: string;
  actual: string;
  /** Headroom as a fraction (negative once breached), for a bar; null when it cannot be worked out. */
  headroom: number | null;
  status: CovenantResult["status"];
  status_label: string;
  next_test: string | null;
};

export type CreditRead = {
  company: string;
  sector: string;
  period_label: string | null;
  basis: string | null;
  prepared: string;
  verdict: {
    tone: Tone;
    /** One sentence, the first thing every export prints. */
    headline: string;
    high: number;
    medium: number;
    covenants_breached: number;
    covenants_tight: number;
    not_read: number;
    /** The health score's overall word, printed second and labelled as the figures' view only. */
    figures: string;
  };
  read_first: BriefItem[];
  /** Findings at medium or high beyond the read-first list. */
  more: number;
  /** Every finding at medium or high, for appendices and counts. */
  findings: PortfolioFinding[];
  categories: { category: FindingCategory; high: number; medium: number }[];
  covenants: CovenantLine[];
  not_read: string[];
  health: HealthScore | null;
  /** Oldest first, on the company's comparison basis, at most five years. Amounts in `unit_label`. */
  trend: TrendPoint[];
  unit_label: string;
  caveat: string;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ratio = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null || b === 0 ? null : a / b);

/** The headline every export opens with. Findings come before the figures, and "clear" never claims the report is clean. */
export function verdictHeadline(v: { high: number; medium: number; covenants_breached: number; covenants_tight: number; not_read: number; figures: string }): { tone: Tone; headline: string } {
  const parts: string[] = [];
  if (v.high > 0) parts.push(`${plural(v.high, "high finding")}`);
  if (v.medium > 0) parts.push(`${plural(v.medium, "medium finding")}`);
  const cov = v.covenants_breached > 0 ? `${plural(v.covenants_breached, "covenant")} breached` : v.covenants_tight > 0 ? `${plural(v.covenants_tight, "covenant")} tight` : null;
  const figures = `The figures alone score ${v.figures}.`;
  const notRead = v.not_read > 0 ? ` ${plural(v.not_read, "area")} could not be read, which is not a clean result.` : "";
  if (v.high > 0 || v.covenants_breached > 0) {
    return { tone: "attention", headline: `Read before relying on the figures: ${[...parts, ...(cov ? [cov] : [])].join(", ")}. ${figures}${notRead}` };
  }
  if (v.medium > 0 || v.covenants_tight > 0) {
    return { tone: "watch", headline: `Points to read: ${[...parts, ...(cov ? [cov] : [])].join(", ")}. ${figures}${notRead}` };
  }
  return { tone: "clear", headline: `No finding at medium or high in what was read. ${figures}${notRead}` };
}

export function buildCreditRead(
  workspace: Workspace,
  statements: FinancialStatement[],
  covenants: CovenantRow[],
  today: string,
  opts: { amount?: (v: number) => number; unitLabel?: string; readFirstLimit?: number } = {}
): CreditRead {
  const amount = opts.amount ?? ((v: number) => v);
  const own = statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY");
  const onBasis = own.filter((s) => s.basis === workspace.comparison_basis);
  const years = (onBasis.length > 0 ? onBasis : own).sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
  const latest = years[years.length - 1] ?? null;
  const prior = latest ? findPriorYear(latest, statements) : null;

  const brief = buildReadingBrief(workspace, statements, covenants, today, opts.readFirstLimit ?? 8);
  const { findings } = findingsFor(workspace, statements, covenants, today);
  const mine = covenants.filter((c) => !c.workspace_id || c.workspace_id === workspace.id).map((c) => ({ ...c, workspace_id: workspace.id }));
  const results = mine.length > 0 ? evaluateAll(mine, statements, [workspace], today) : [];
  const covLines: CovenantLine[] = results.map((r) => {
    const info = METRIC_INFO[r.covenant.metric];
    return {
      name: r.covenant.name,
      metric: info.label,
      limit: `${info.comparator === "max" ? "at most" : "at least"} ${r.covenant.limit_value}`,
      actual: r.value != null ? `${r.value.toFixed(2)}${r.period_label ? ` (${r.period_label})` : ""}` : "-",
      headroom: r.headroom,
      status: r.status,
      status_label: COVENANT_LABEL[r.status],
      next_test: r.covenant.next_test_date ?? null,
    };
  });

  const health = latest ? computeHealthScore(latest, prior, workspace.sector, workspace.currency_unit) : null;
  const notRead = brief?.not_read ?? [];
  const counts = {
    high: findings.filter((f) => f.severity === "high").length,
    medium: findings.filter((f) => f.severity === "medium").length,
    covenants_breached: results.filter((r) => r.status === "breach").length,
    covenants_tight: results.filter((r) => r.status === "tight").length,
    not_read: notRead.length,
    figures: health ? (HEALTH_LABEL[health.overall] ?? health.overall).toLowerCase() : "no data",
  };
  const { tone, headline } = verdictHeadline(counts);

  const trend: TrendPoint[] = years.slice(-5).map((s) => ({
    period_label: s.period_label,
    revenue: s.revenue_from_operations != null ? amount(s.revenue_from_operations) : null,
    ebitda: s.ebitda != null ? amount(s.ebitda) : null,
    pat: s.profit_after_tax != null ? amount(s.profit_after_tax) : null,
    ebitda_margin: ratio(s.ebitda, s.revenue_from_operations),
    debt_equity: ratio(s.total_debt, s.total_equity),
    current_ratio: ratio(s.current_assets, s.current_liabilities),
  }));

  return {
    company: workspace.company_name,
    sector: getSectorConfig(workspace.sector).display_name,
    period_label: brief?.period_label ?? latest?.period_label ?? null,
    basis: latest?.basis ?? null,
    prepared: today,
    verdict: { tone, headline, ...counts },
    read_first: brief?.items ?? [],
    more: brief?.more ?? 0,
    findings,
    categories: FINDING_CATEGORIES.map((c) => ({ category: c, high: findings.filter((f) => f.category === c && f.severity === "high").length, medium: findings.filter((f) => f.category === c && f.severity === "medium").length })),
    covenants: covLines,
    not_read: notRead,
    health,
    trend,
    unit_label: opts.unitLabel ?? "",
    caveat: BRIEF_CAVEAT,
  };
}

export type VerdictChip = { key: "high" | "medium" | "covenants" | "not_read" | "figures"; text: string; colour: BrandColour };

/**
 * The verdict strip's counts, in the order an analyst reads them: findings first, then covenants, then what was not read, and the figures' own
 * score last so it never reads as the verdict. A zero is said in words ("No high findings"), never left out, so a quiet strip is still checked.
 */
export function verdictChips(read: CreditRead): VerdictChip[] {
  const v = read.verdict;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const covenants = read.covenants.length === 0
    ? "No covenants on file"
    : v.covenants_breached > 0 || v.covenants_tight > 0
      ? [v.covenants_breached > 0 ? `${v.covenants_breached} breached` : "", v.covenants_tight > 0 ? `${v.covenants_tight} tight` : ""].filter(Boolean).join(", ") + ` of ${n(read.covenants.length, "covenant", "covenants")}`
      : `${n(read.covenants.length, "covenant", "covenants")} within limit`;
  return [
    { key: "high", text: v.high > 0 ? n(v.high, "high finding", "high findings") : "No high findings", colour: v.high > 0 ? "oxblood" : "inkSoft" },
    { key: "medium", text: v.medium > 0 ? n(v.medium, "medium finding", "medium findings") : "No medium findings", colour: v.medium > 0 ? "ochre" : "inkSoft" },
    { key: "covenants", text: covenants, colour: v.covenants_breached > 0 ? "oxblood" : v.covenants_tight > 0 ? "ochre" : "inkSoft" },
    { key: "not_read", text: v.not_read > 0 ? `${n(v.not_read, "area", "areas")} not read` : "Every area read", colour: v.not_read > 0 ? "ochre" : "inkSoft" },
    { key: "figures", text: `Figures alone: ${v.figures}`, colour: "slate" },
  ];
}
