// Sentinel - the parts the forensic memo adds to the plain brief: the fixed finding categories, the rupee context for a finding that prints an amount,
// the covenant headroom table, and a lender's own policy file evaluated against what Sentinel read.
//
// Nothing here estimates. A category is a lookup from the reader that produced the finding. A rupee context is the amount the filing printed (in the unit the filing
// printed it) set beside the company's own net worth and profit before tax; it says so, and it is not a loss estimate. A policy rule is either breached, met, or
// "not tested" - and a rule Sentinel could not test is never reported as met.

import type { NoteKind } from "./autofill/notes";
import { evaluateCovenant, METRIC_INFO, COVENANT_METRICS, type CovenantMetric, type CovenantResult, type CovenantRow } from "./covenants";
import type { PortfolioFinding } from "./portfolio";
import { toCrore } from "./units";
import type { FinancialStatement, Workspace } from "./types";

// ---- categories ---------------------------------------------------------------------------------------------------------------

export const FINDING_CATEGORIES = [
  "Auditor's report and statutory answers",
  "Related parties",
  "Receivables",
  "Borrowings and covenants",
  "Contingent liabilities",
  "Reported ratios",
  "Events the company disclosed",
] as const;
export type FindingCategory = (typeof FINDING_CATEGORIES)[number];

const NOTE_CATEGORY: Record<NoteKind, FindingCategory> = {
  caro: "Auditor's report and statutory answers",
  related_parties: "Related parties",
  ageing: "Receivables",
  maturity: "Borrowings and covenants",
  contingent: "Contingent liabilities",
  ratios: "Reported ratios",
  disclosures: "Events the company disclosed",
};

export function categoryFor(source: PortfolioFinding["source"], note?: NoteKind): FindingCategory {
  if (source === "auditor") return "Auditor's report and statutory answers";
  if (source === "covenant") return "Borrowings and covenants";
  return note ? NOTE_CATEGORY[note] : "Reported ratios";
}

// ---- rupee context --------------------------------------------------------------------------------------------------------------

const AMOUNT = /(\d{1,3}(?:,\d{2,3})*(?:\.\d+)?)\s*(crore|lakh|million)s?\b/i;
const PRINTED_UNIT_CRORE = { crore: 1, lakh: 0.01, million: 0.1 } as const;

/** The first amount a finding's title prints, in crore, or null when it prints none. The unit is the one printed beside the amount, not the company's reporting unit. */
export function printedAmountCrore(title: string): number | null {
  const m = AMOUNT.exec(title);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n * PRINTED_UNIT_CRORE[m[2].toLowerCase() as keyof typeof PRINTED_UNIT_CRORE] : null;
}

export type RupeeContext = { amount_crore: number; pct_of_net_worth: number | null; pct_of_pbt: number | null; period_label: string };

/** The finding's printed amount against the latest annual statement's net worth and PBT. A ratio is given only when the denominator is positive. */
export function rupeeContext(finding: Pick<PortfolioFinding, "title" | "source">, latest: FinancialStatement | null, workspace: Workspace): RupeeContext | null {
  if (finding.source === "covenant" || !latest) return null;
  const amount = printedAmountCrore(finding.title);
  if (amount == null || amount <= 0) return null;
  const nw = latest.total_equity != null ? toCrore(latest.total_equity, workspace.currency_unit) : null;
  const pbt = toCrore(latest.profit_before_tax, workspace.currency_unit);
  return {
    amount_crore: amount,
    pct_of_net_worth: nw != null && nw > 0 ? amount / nw : null,
    pct_of_pbt: pbt > 0 ? amount / pbt : null,
    period_label: latest.period_label,
  };
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
export const RUPEE_CAVEAT = "worked out by Sentinel from the printed amount; it is not an estimate of loss, and a contingent amount may never fall due";

export function rupeeLine(c: RupeeContext): string {
  const parts: string[] = [];
  if (c.pct_of_net_worth != null) parts.push(`${pct(c.pct_of_net_worth)} of net worth`);
  if (c.pct_of_pbt != null) parts.push(`${pct(c.pct_of_pbt)} of profit before tax`);
  return `Size: ${c.amount_crore.toLocaleString("en-IN", { maximumFractionDigits: 1 })} crore as printed${parts.length ? `, ${parts.join(" and ")} in ${c.period_label}` : ""} (${RUPEE_CAVEAT}).`;
}

// ---- covenant headroom ------------------------------------------------------------------------------------------------------------

export function covenantTable(results: CovenantResult[]): { head: string[]; rows: string[][] } {
  const status = { breach: "Breached", tight: "Tight", ok: "Within limit", unknown: "Cannot be tested" } as const;
  return {
    head: ["Covenant", "Limit", "Actual", "Headroom", "Status", "Next test"],
    rows: results.map((r) => {
      const info = METRIC_INFO[r.covenant.metric];
      return [
        r.covenant.name,
        `${info.comparator === "max" ? "no higher than" : "no lower than"} ${r.covenant.limit_value}`,
        r.value != null ? `${r.value.toFixed(2)}${r.period_label ? ` (${r.period_label})` : ""}` : "-",
        r.headroom != null ? pct(r.headroom) : "-",
        status[r.status],
        r.covenant.next_test_date ?? "-",
      ];
    }),
  };
}

// ---- lender policy ------------------------------------------------------------------------------------------------------------------

export type PolicyRule =
  | { id: string; label: string; type: "ratio"; metric: CovenantMetric; limit: number }
  | { id: string; label: string; type: "no_finding"; category: FindingCategory; min_severity: "high" | "medium" };
export type LenderPolicy = { name: string; rules: PolicyRule[] };
export type PolicyOutcome = { rule: PolicyRule; status: "breach" | "met" | "not_tested"; why: string; page: number | null };

/** Reads a policy file. Returns the problems found rather than guessing at a malformed rule. */
export function parsePolicy(raw: unknown): { policy: LenderPolicy | null; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object") return { policy: null, errors: ["The policy is not a JSON object."] };
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 120) : "Lender policy";
  if (!Array.isArray(o.rules)) return { policy: null, errors: ["The policy has no \"rules\" list."] };
  if (o.rules.length > 50) return { policy: null, errors: ["More than 50 rules: split the policy."] };
  const rules: PolicyRule[] = [];
  o.rules.forEach((r, i) => {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const id = typeof x.id === "string" && x.id.trim() ? x.id.trim().slice(0, 40) : `rule-${i + 1}`;
    const label = typeof x.label === "string" && x.label.trim() ? x.label.trim().slice(0, 200) : id;
    if (x.type === "ratio") {
      const metric = x.metric as CovenantMetric;
      if (!COVENANT_METRICS.includes(metric)) { errors.push(`Rule ${i + 1} (${id}): metric must be one of ${COVENANT_METRICS.join(", ")}.`); return; }
      const limit = Number(x.limit);
      if (!Number.isFinite(limit)) { errors.push(`Rule ${i + 1} (${id}): "limit" must be a number.`); return; }
      rules.push({ id, label, type: "ratio", metric, limit });
    } else if (x.type === "no_finding") {
      const category = x.category as FindingCategory;
      if (!FINDING_CATEGORIES.includes(category)) { errors.push(`Rule ${i + 1} (${id}): category must be one of: ${FINDING_CATEGORIES.join("; ")}.`); return; }
      const min_severity = x.min_severity === "medium" ? "medium" : x.min_severity === "high" || x.min_severity == null ? "high" : null;
      if (!min_severity) { errors.push(`Rule ${i + 1} (${id}): min_severity must be "high" or "medium".`); return; }
      rules.push({ id, label, type: "no_finding", category, min_severity });
    } else errors.push(`Rule ${i + 1} (${id}): type must be "ratio" or "no_finding".`);
  });
  return errors.length > 0 || rules.length === 0 ? { policy: null, errors: errors.length ? errors : ["The policy has no rules."] } : { policy: { name, rules }, errors: [] };
}

/** What the readers covered, so a category with no reader output is "not tested" and never "met". */
export type PolicyCoverage = { notes_read: Record<NoteKind, number> | null; auditor_read: boolean; covenants_on_file: boolean };

function categoryTested(category: FindingCategory, cov: PolicyCoverage): boolean {
  const n = cov.notes_read;
  switch (category) {
    case "Auditor's report and statutory answers": return cov.auditor_read || (n?.caro ?? 0) > 0;
    case "Related parties": return (n?.related_parties ?? 0) > 0;
    case "Receivables": return (n?.ageing ?? 0) > 0;
    case "Borrowings and covenants": return (n?.maturity ?? 0) > 0 || cov.covenants_on_file;
    case "Contingent liabilities": return (n?.contingent ?? 0) > 0;
    case "Reported ratios": return (n?.ratios ?? 0) > 0;
    case "Events the company disclosed": return (n?.disclosures ?? 0) > 0;
  }
}

export function evaluatePolicy(policy: LenderPolicy, workspace: Workspace, statements: FinancialStatement[], findings: PortfolioFinding[], coverage: PolicyCoverage, today: string): PolicyOutcome[] {
  return policy.rules.map((rule): PolicyOutcome => {
    if (rule.type === "ratio") {
      const info = METRIC_INFO[rule.metric];
      const row: CovenantRow = { workspace_id: workspace.id, name: rule.label, metric: rule.metric, comparator: info.comparator, limit_value: rule.limit };
      const r = evaluateCovenant(row, statements, workspace, today);
      if (r.status === "unknown" && r.value == null) return { rule, status: "not_tested", why: r.reason, page: null };
      if (r.status === "breach") return { rule, status: "breach", why: r.reason, page: null };
      return { rule, status: "met", why: r.reason, page: null };
    }
    const hits = findings.filter((f) => f.category === rule.category && (rule.min_severity === "medium" || f.severity === "high"));
    if (hits.length > 0) return { rule, status: "breach", why: `${hits.length} finding${hits.length === 1 ? "" : "s"}: ${hits.map((h) => h.title).slice(0, 3).join("; ")}${hits.length > 3 ? "; ..." : ""}`, page: hits[0].page };
    if (!categoryTested(rule.category, coverage)) return { rule, status: "not_tested", why: `Sentinel could not read this area in the latest report, so absence of a finding is not evidence it is met.`, page: null };
    return { rule, status: "met", why: `No ${rule.min_severity === "medium" ? "medium or high" : "high"} finding in this area in what was read.`, page: null };
  });
}

// ---- the concern score --------------------------------------------------------------------------------------------------------------

/** Points for the findings on file: 3 for each high, 1 for each medium, with no weight for newness (that orders the reading; it is not a measure of the company). */
export function concernPoints(findings: Pick<PortfolioFinding, "severity">[]): number {
  return findings.reduce((n, f) => n + (f.severity === "high" ? 3 : 1), 0);
}

/**
 * The spread of this score on the five FY26 annual reports whose note pages are kept as fixtures (tests/sentinel/golden-readings.test.ts checks this constant
 * against the stored readings, so it cannot drift). Notes findings only: those reports carry no auditor checks or covenants here. Five reports, all large listed
 * companies, are a reference point and not a distribution of borrowers.
 */
export const CONCERN_REFERENCE = { reports: 5, min: 0, median: 1, max: 9 } as const;

export const CONCERN_LABEL = "Uncalibrated: it has not been tested against defaults or any outcome. It orders companies by how much there is to read; it does not estimate risk of default.";

export function concernLine(points: number): string {
  return `Concern points: ${points}. For scale, the five FY26 reports kept as fixtures score ${CONCERN_REFERENCE.min} to ${CONCERN_REFERENCE.max} (median ${CONCERN_REFERENCE.median}). ${CONCERN_LABEL}`;
}
