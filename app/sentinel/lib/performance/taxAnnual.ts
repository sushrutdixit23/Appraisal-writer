// Sentinel - one year's turnover as each source states it: the audited statements, the tax audit report (Form 3CD clause 40),
// GSTR-9C (audited turnover by GSTIN, and what the annual return declared) and twelve months of GSTR-3B. They are different
// measures (GST turnover leaves out non-GST income, a GSTIN's 9C covers one State), so small gaps are expected; a large one is
// the question to ask. All figures in crore.

import { fiscalYearOfMonth } from "../docs/facts";
import { toCrore } from "../units";
import type { FinancialStatement } from "../types";
import type { StoredFact } from "./monthly";

export type TurnoverYear = {
  fy: number; // the calendar year the financial year ends in
  label: string;
  statements: number | null; statements_basis: string | null;
  tax_audit: number | null;
  afs_9c: number | null; gstr9_9c: number | null; gstins_9c: number;
  gstr3b: number | null; gstr3b_months: number;
  /** Each source against the audited statements: source / statements - 1. */
  vs: { tax_audit: number | null; afs_9c: number | null; gstr3b: number | null };
};

const latest = (facts: StoredFact[]) => {
  const m = new Map<string, StoredFact>();
  for (const f of facts) {
    const k = `${f.metric}|${f.dimension_key}|${f.period_end}|${f.grain}`;
    const had = m.get(k);
    if (!had || (f.saved_at ?? "") > (had.saved_at ?? "")) m.set(k, f);
  }
  return [...m.values()];
};

export function turnoverYears(statements: FinancialStatement[], companyUnit: string | null | undefined, tax: StoredFact[], g9c: StoredFact[], g3b: StoredFact[], fyStartMonth = 4): TurnoverYear[] {
  const t = latest(tax), n = latest(g9c), b = latest(g3b);
  // Both readers date a year 1 April to 31 March (fyBounds), so the year is the one its period ends in.
  const years = new Set<number>([...t, ...n].filter((f) => f.metric === "tar_turnover" || f.metric === "g9c_turnover_afs").map((f) => Number(f.period_end.slice(0, 4))));
  const out: TurnoverYear[] = [];
  for (const fy of [...years].sort()) {
    const end = `${fy}-03-31`;
    const annual = statements.filter((s) => s.period_type === "FY" && s.period_end_date.slice(0, 4) === String(fy));
    // The tax audit and GST are for the entity, so its own (standalone) statements come first.
    const stmt = annual.find((s) => s.basis === "standalone") ?? annual[0] ?? null;
    const sum = (facts: StoredFact[], metric: string) => {
      const hits = facts.filter((f) => f.metric === metric && f.period_end === end);
      return hits.length ? hits.reduce((s, f) => s + (f.value ?? 0), 0) / 1e7 : null;
    };
    const gst = b.filter((f) => f.metric === "gst_turnover" && f.grain === "month" && fiscalYearOfMonth(f.period_end.slice(0, 7), fyStartMonth) === fy);
    const months = new Set(gst.map((f) => f.period_end.slice(0, 7))).size;
    const statementsCr = stmt ? toCrore(stmt.revenue_from_operations, companyUnit) : null;
    const row: TurnoverYear = {
      fy, label: `FY${String(fy % 100).padStart(2, "0")}`,
      statements: statementsCr, statements_basis: stmt?.basis ?? null,
      tax_audit: sum(t, "tar_turnover"),
      afs_9c: sum(n, "g9c_turnover_afs"), gstr9_9c: sum(n, "g9c_turnover_gstr9"),
      gstins_9c: new Set(n.filter((f) => f.metric === "g9c_turnover_afs" && f.period_end === end).map((f) => f.dimension_key)).size,
      gstr3b: months === 12 ? gst.reduce((s, f) => s + (f.value ?? 0), 0) / 1e7 : null, gstr3b_months: months,
      vs: { tax_audit: null, afs_9c: null, gstr3b: null },
    };
    const rel = (x: number | null) => (x == null || !statementsCr ? null : x / statementsCr - 1);
    row.vs = { tax_audit: rel(row.tax_audit), afs_9c: rel(row.afs_9c), gstr3b: rel(row.gstr3b) };
    out.push(row);
  }
  return out;
}
