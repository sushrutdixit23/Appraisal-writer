// Sentinel - early signs, kept apart from what a report already admits.
//
// A CARO answer that says the company has defaulted on its borrowings is worth catching, but by then the lenders know. This file sorts each finding into
// "admitted" (the report says a payment was missed, or the auditor will not sign off cleanly) or "early" (everything that can come before that), and adds
// signs read from the statements themselves, the year against the year before. The rules and thresholds are the ones written down in
// docs/backtest/AMENDMENT-2026-12-29-i.md before they were run; change them there first.
//
// None of the figure signs applies to a lender: a bank's or NBFC's cash from operations includes its lending, and its leverage is its business.

import { altmanZ, beneishM, interestCover } from "./ratios";
import type { FinancialStatement } from "./types";

type Stmt = FinancialStatement;

export type Timing = "admitted" | "early";

/** CARO default on borrowings (2016 viii, 2020 ix), CARO unpaid statutory dues (vii in both), and a lender's own bad-loan disclosures. */
const ADMITTED_NOTE = /^(?:caro16_viii|caro_ix|caro16_vii(?!i)|caro_vii(?!i)|lender_default|lender_divergence)/;

/** Whether a finding's substance is that a payment has already been missed (or the auditor will not sign off), or a sign that can come before. Ids are a note
 * finding's own (`caro16_viii_a`), or `auditor_report` for a modified opinion or a going-concern uncertainty. */
export function findingTiming(id: string): Timing {
  return id === "auditor_report" || ADMITTED_NOTE.test(id) ? "admitted" : "early";
}

export const TIMING_LABEL: Record<Timing, string> = { early: "Early sign", admitted: "The report admits it" };

/** The figure signs by id, as a lender's warning list names them (lib/ewsPolicy.ts). */
export const FIGURE_SIGN_LABEL: Record<string, string> = {
  fig_altman_distress: "Altman Z'' below 1.1 (distress zone)",
  fig_interest_cover: "Interest cover below one: operating profit does not cover finance costs",
  fig_cfo_negative_twice: "Cash from operations negative two years running",
  fig_profit_not_cash: "A profit while operations use cash",
  fig_receivable_days: "Receivable days up by at least 30 days and 25%",
  fig_net_debt_ebitda: "Net debt over 6 times EBITDA, or no EBITDA to repay it",
  fig_beneish: "Beneish M above -1.78",
};

export type FigureSign = { id: string; severity: "high" | "medium"; title: string; detail: string; /** Interest cover only: under one in the year before too. */ twice?: boolean;
  /** Amendment (j) rule 1: the sign is in the group's figures only; the parent's own figures are comfortably clear of it. */ group_only?: boolean };

/** Amendment (j): what early-v3 adds to the figure signs. `parent` is the same report's standalone year and the one before, when the signs are read from the
 * consolidated figures; `growthAdjusted` measures receivable days against the year-end run rate of sales. */
export type FigureOptions = { parent?: { cur: Stmt; prior: Stmt | null } | null; growthAdjusted?: boolean };

/** The parent's own figures are comfortably clear of a sign (amendment (j) rule 1): interest cover at least 2.5 in both years; operating cash positive in both
 * years; net debt at most 3 times EBITDA. Signs it does not cover (Altman, receivables, Beneish) are never group-only. */
export function parentClearOf(id: string, parent: { cur: Stmt; prior: Stmt | null } | null | undefined): boolean {
  if (!parent || !parent.prior) return false;
  const { cur, prior } = parent;
  if (id === "fig_interest_cover") {
    const a = interestCover(cur), b = interestCover(prior);
    return a != null && b != null && a >= 2.5 && b >= 2.5;
  }
  if (id === "fig_cfo_negative_twice" || id === "fig_profit_not_cash") return cur.cash_from_operations != null && prior.cash_from_operations != null && cur.cash_from_operations > 0 && prior.cash_from_operations > 0;
  if (id === "fig_net_debt_ebitda") {
    if (cur.total_debt == null || cur.cash_and_equivalents == null || cur.ebitda == null || cur.ebitda <= 0) return false;
    return (cur.total_debt - cur.cash_and_equivalents) / cur.ebitda <= 3;
  }
  return false;
}

const fmt = (v: number, d = 2) => v.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: d });
const days = (s: Stmt) =>
  s.trade_receivables != null && s.revenue_from_operations != null && s.revenue_from_operations > 0 ? (s.trade_receivables / s.revenue_from_operations) * 365 : null;

/** The figure signs of amendment (i) for one audited year against the one before. Empty for a lender, for a quarter, and where the figures are missing
 * (a sign that cannot be worked out is not raised, which is not the same as clear). */
export function figureSigns(s: Stmt, prior: Stmt | null, lender: boolean, opts: FigureOptions = {}): FigureSign[] {
  if (lender || s.period_type !== "FY") return [];
  const p = prior && prior.period_type === "FY" ? prior : null;
  const out: FigureSign[] = [];

  const z = altmanZ(s);
  if (z && z.zone === "distress")
    out.push({ id: "fig_altman_distress", severity: "high", title: `Altman Z'' is ${fmt(z.score)}, in the distress zone (below 1.1)`, detail: "The emerging-market version: working capital, retained earnings, EBIT and book equity against assets and liabilities. A low score has preceded default in Altman's studies; it is a screen, not a verdict." });

  const ic = interestCover(s);
  const pic = p ? interestCover(p) : null;
  if (ic != null && ic < 1)
    out.push({ id: "fig_interest_cover", severity: "high", twice: pic != null && pic < 1, title: `Interest cover is ${fmt(ic)}: operating profit does not cover finance costs`, detail: `EBIT (profit before tax plus finance costs) ${fmt(s.profit_before_tax + (s.finance_costs ?? 0))} against finance costs ${fmt(s.finance_costs ?? 0)}. The interest is being paid from something other than this year's earnings.` });

  const cfo = s.cash_from_operations, pcfo = p?.cash_from_operations;
  if (cfo != null && pcfo != null && cfo < 0 && pcfo < 0)
    out.push({ id: "fig_cfo_negative_twice", severity: "medium", title: "Operations used cash two years running", detail: `Cash from operations ${fmt(cfo)} this year and ${fmt(pcfo)} the year before. The business is being funded by borrowing or by selling assets.` });
  if (cfo != null && cfo < 0 && s.profit_after_tax > 0)
    out.push({ id: "fig_profit_not_cash", severity: "medium", title: "A profit on paper, with operations using cash", detail: `Profit after tax ${fmt(s.profit_after_tax)} while cash from operations was ${fmt(cfo)}. Profit that does not turn into cash is often tied up in receivables or stock.` });

  // Amendment (j) rule 4: with sales growing, year-end receivables belong to a run rate above the year's average; measure against revenue times the square
  // root of one plus growth (steady growth through the year). The year before is left as read, which only makes a rise harder to show.
  const growth = p && p.revenue_from_operations && s.revenue_from_operations ? s.revenue_from_operations / p.revenue_from_operations - 1 : null;
  const runRate = opts.growthAdjusted && growth != null && growth > 0 ? Math.sqrt(1 + growth) : 1;
  const dRaw = days(s);
  const d = dRaw != null ? dRaw / runRate : null, pd = p ? days(p) : null;
  if (d != null && pd != null && pd > 0 && d - pd >= 30 && d / pd >= 1.25)
    out.push({ id: "fig_receivable_days", severity: "medium", title: `Receivable days rose from ${Math.round(pd)} to ${Math.round(d)}`, detail: `Customers are taking longer to pay, or sales are being booked before they are collectable. Read with the receivables ageing note.${runRate > 1 ? ` Measured against the year-end run rate of sales, which grew ${(growth! * 100).toFixed(0)}%.` : ""}` });

  if (s.total_debt != null && s.cash_and_equivalents != null && s.ebitda != null) {
    const net = s.total_debt - s.cash_and_equivalents;
    if (net > 0 && s.ebitda <= 0)
      out.push({ id: "fig_net_debt_ebitda", severity: "medium", title: "Net debt with no operating profit to repay it", detail: `Net debt ${fmt(net)} against EBITDA of ${fmt(s.ebitda)}.` });
    else if (net > 0 && s.ebitda > 0 && net / s.ebitda > 6)
      out.push({ id: "fig_net_debt_ebitda", severity: "medium", title: `Net debt is ${fmt(net / s.ebitda, 1)} times EBITDA`, detail: `Above 6 times, the debt would take more than six years of this year's operating profit to repay, before interest, tax or any spending.` });
  }

  const m = beneishM(s, p);
  if (m && m.flagged)
    out.push({ id: "fig_beneish", severity: "medium", title: `Beneish M is ${fmt(m.score)}, above -1.78`, detail: "The pattern of receivables, margins, asset quality and accruals resembles companies that overstated earnings. It needs cost of goods and SG&A, which many Indian reports do not print." });

  if (opts.parent) for (const g of out) if (parentClearOf(g.id, opts.parent)) {
    g.group_only = true;
    g.detail += " This is in the group's figures only: the parent's own figures are comfortably clear of it, so it counts as medium.";
  }
  return out;
}

export type EarlyVerdict = { flagged: boolean; reasons: string[] };

/** Amendment (i)'s second measure: at least one early-sign finding of severity high (notes or figures), or at least two medium figure signs. Admitted
 * findings are ignored. */
export function earlyVerdict(noteFindings: { id: string; severity: string }[], signs: FigureSign[]): EarlyVerdict {
  const highNotes = noteFindings.filter((f) => f.severity === "high" && findingTiming(f.id) === "early").map((f) => f.id);
  const highFigs = signs.filter((s) => s.severity === "high").map((s) => s.id);
  const mediumFigs = signs.filter((s) => s.severity === "medium").map((s) => s.id);
  const reasons = [...highNotes, ...highFigs, ...(mediumFigs.length >= 2 ? mediumFigs : [])];
  return { flagged: highNotes.length + highFigs.length > 0 || mediumFigs.length >= 2, reasons };
}

/** PROTOCOL-v2's early-v2 rule: as earlyVerdict, except that interest cover under one counts as high only when the year before was under one too; a single
 * bad year counts as medium. Fixed in docs/backtest/PROTOCOL-v2.md before any v2 report was read. */
export function earlyVerdictV2(noteFindings: { id: string; severity: string }[], signs: FigureSign[]): EarlyVerdict {
  return earlyVerdict(noteFindings, signs.map((g) => (g.id === "fig_interest_cover" && !g.twice ? { ...g, severity: "medium" as const } : g)));
}

/** Amendment (j)'s early-v3 rule: early-v2, with a group-only sign and a short-term debt finding covered by cash (`cash` and `debt` from the same statement)
 * counted as medium. The auditor and disclosure fixes (rules 2 and 5) are in the reader itself, so every measure that re-reads a report gets them. */
export function earlyVerdictV3(noteFindings: { id: string; severity: string }[], signs: FigureSign[], cash?: number | null, debt?: number | null): EarlyVerdict {
  const covered = cash != null && debt != null && debt > 0 && cash >= debt;
  const notes = noteFindings.map((f) => (covered && f.id === "maturity_borrowings" && f.severity === "high" ? { ...f, severity: "medium" } : f));
  return earlyVerdictV2(notes, signs.map((g) => (g.group_only ? { ...g, severity: "medium" as const } : g)));
}

/** Amendment (k)'s early-v4 rule, written after seeing early-v3's result: early-v3, except that a group-only sign does not count towards the two medium figure
 * signs that flag a report. In-sample until PROTOCOL-v2's sample tests it. */
export function earlyVerdictV4(noteFindings: { id: string; severity: string }[], signs: FigureSign[], cash?: number | null, debt?: number | null): EarlyVerdict {
  return earlyVerdictV3(noteFindings, signs.filter((g) => !g.group_only), cash, debt);
}
