// Sentinel - monthly sales from GST returns on file. Each GSTR-3B gives one GSTIN's month; this module adds the borrower's
// GSTINs together month by month and works out same month last year, trailing twelve months, the twelve-month average, year to
// date and the festive season. A month where any GSTIN that was filing around it has no return is blank, not a smaller total.
// It also holds the checks that need every return on file: gaps in a GSTIN's months, months that paid interest or a late fee,
// and GSTINs under more than one PAN.

import { checkGstin } from "../docs/gstin";
import { addMonths, fiscalMonths, fiscalYearOfMonth, monthKey, monthLabel } from "../docs/facts";
import type { DocFinding, PeriodFact } from "../docs/types";
import { festiveWindow, movingAverage12, sameMonthLastYear, ttm, ytd, ytdVsLastYtd, type Monthly } from "./series";
import { PERF_THRESHOLDS as T, STARTING_ASSUMPTION } from "./thresholds";

/** A stored fact with the document it came from and when that document was saved (later wins on a clash). */
export type StoredFact = PeriodFact & { document_id: string; saved_at?: string };

export type GstinOnFile = { gstin: string; pan: string | null; state: string | null; check_ok: boolean; first: string; last: string; months: string[]; gaps: string[] };

export type MonthRow = {
  month: string; // "YYYY-MM"
  label: string;
  turnover: number | null; // rupees, all GSTINs
  by_gstin: Record<string, number | null>;
  sales_incl_tax: number | null;
  same_month_ly: number | null;
  ttm: number | null;
  ma12: number | null;
  ytd: number | null;
  ytd_months: number;
  ytd_vs_ly: number | null;
  interest_or_fee: number | null;
};

export type GstMonthly = {
  gstins: GstinOnFile[];
  pans: string[];
  rows: MonthRow[]; // oldest first, every month from the first to the last on file
  series: Monthly; // turnover by month, for the bridge and the exports
  festive: { year: number; value: number | null; prior: number | null; growth: number | null }[];
  findings: DocFinding[];
};

const latestFirst = (a: StoredFact, b: StoredFact) => (b.saved_at ?? "").localeCompare(a.saved_at ?? "");

export function buildGstMonthly(all: StoredFact[], fyStartMonth: number): GstMonthly {
  const facts = all.filter((f) => f.grain === "month" && f.dimension_type === "gstin" && f.metric.startsWith("gst_"));
  const findings: DocFinding[] = [];
  // One value per GSTIN, month and metric; a later document wins, and a clash is said.
  const pick = new Map<string, StoredFact>();
  const clashes = new Set<string>();
  for (const f of [...facts].sort(latestFirst)) {
    const k = `${f.dimension_key}|${monthKey(f.period_end)}|${f.metric}`;
    const had = pick.get(k);
    if (!had) pick.set(k, f);
    else if (had.document_id !== f.document_id && f.metric === "gst_turnover" && had.value !== f.value) clashes.add(`${f.dimension_key} ${monthLabel(monthKey(f.period_end))}`);
  }
  for (const c of clashes) findings.push({ id: `gst.clash.${c}`, state: "finding", severity: "info", title: `Two returns on file for ${c} disagree`, detail: "The one saved last is used. Delete the other on the Monthly tab if it was the wrong file.", source_ref: null });

  const value = (gstin: string, month: string, metric: string) => pick.get(`${gstin}|${month}|${metric}`)?.value ?? null;
  const has = (gstin: string, month: string) => pick.has(`${gstin}|${month}|gst_turnover`);

  const gstinIds = [...new Set(facts.map((f) => f.dimension_key))].sort();
  const gstins: GstinOnFile[] = gstinIds.map((g) => {
    const months = [...new Set(facts.filter((f) => f.dimension_key === g && f.metric === "gst_turnover").map((f) => monthKey(f.period_end)))].sort();
    const c = checkGstin(g);
    const gaps: string[] = [];
    if (months.length) for (let m = months[0]; m < months[months.length - 1]; m = addMonths(m, 1)) if (!months.includes(m)) gaps.push(m);
    return { gstin: g, pan: c.pan, state: c.state, check_ok: c.check_ok, first: months[0] ?? "", last: months[months.length - 1] ?? "", months, gaps };
  }).filter((g) => g.months.length);

  const pans = [...new Set(gstins.map((g) => g.pan).filter((p): p is string => !!p))];
  if (pans.length > 1) {
    findings.push({ id: "gst.several_pans", state: "finding", severity: "high", title: `Returns on file belong to ${pans.length} different PANs`, detail: `PANs ${pans.join(", ")}. Turnover under another PAN belongs to another entity; take out the returns that are not the borrower's before reading the totals.`, source_ref: gstins.map((g) => g.gstin).join(", "), threshold_note: `${STARTING_ASSUMPTION}: any` });
  }
  for (const g of gstins) {
    if (!g.gaps.length) continue;
    const sev = g.gaps.length >= T.missingMonths.high ? "high" : "medium";
    findings.push({ id: `gst.gaps.${g.gstin}`, state: "finding", severity: sev, title: `${g.gstin}: ${g.gaps.length} month${g.gaps.length === 1 ? "" : "s"} missing between ${monthLabel(g.first)} and ${monthLabel(g.last)}`, detail: `No return on file for ${g.gaps.map(monthLabel).join(", ")}. Those months stay blank, so trailing and year-to-date totals through them are not worked out. Import the missing returns, or confirm they were not filed.`, source_ref: g.gstin, threshold_note: `${STARTING_ASSUMPTION}: ${T.missingMonths.medium} month medium, ${T.missingMonths.high} or more high` });
  }

  const first = gstins.map((g) => g.first).sort()[0];
  const last = gstins.map((g) => g.last).sort().reverse()[0];
  const series: Monthly = new Map();
  const inclTax: Monthly = new Map();
  const feeMonths = new Map<number, string[]>(); // fiscal year -> months that paid interest or a late fee
  const rows: MonthRow[] = [];
  if (first && last) {
    for (let m = first; m <= last; m = addMonths(m, 1)) {
      const active = gstins.filter((g) => g.first <= m && m <= g.last);
      const by: Record<string, number | null> = {};
      let total: number | null = 0;
      let tax: number | null = 0;
      let fee: number | null = null;
      for (const g of active) {
        const v = has(g.gstin, m) ? value(g.gstin, m, "gst_turnover") : null;
        by[g.gstin] = v;
        total = total == null || v == null ? null : total + v;
        const t = (value(g.gstin, m, "gst_taxable_outward_tax") ?? 0) + (value(g.gstin, m, "gst_zero_rated_tax") ?? 0);
        tax = tax == null || v == null ? null : tax + t;
        const i = value(g.gstin, m, "gst_interest");
        const l = value(g.gstin, m, "gst_late_fee");
        if (i != null || l != null) fee = (fee ?? 0) + (i ?? 0) + (l ?? 0);
      }
      if (!active.length) total = tax = null;
      series.set(m, total);
      inclTax.set(m, total == null || tax == null ? null : total + tax);
      if (fee != null && fee > 0) {
        const fy = fiscalYearOfMonth(m, 4); // GST years run April to March
        feeMonths.set(fy, [...(feeMonths.get(fy) ?? []), m]);
      }
      rows.push({ month: m, label: monthLabel(m), turnover: total, by_gstin: by, sales_incl_tax: inclTax.get(m) ?? null, same_month_ly: null, ttm: null, ma12: null, ytd: null, ytd_months: 0, ytd_vs_ly: null, interest_or_fee: fee });
    }
  }
  for (const r of rows) {
    r.same_month_ly = sameMonthLastYear(series, r.month);
    r.ttm = ttm(series, r.month);
    r.ma12 = movingAverage12(series, r.month);
    const y = ytd(series, r.month, fyStartMonth);
    r.ytd = y.value;
    r.ytd_months = y.months;
    r.ytd_vs_ly = ytdVsLastYtd(series, r.month, fyStartMonth);
  }
  for (const [fy, months] of feeMonths) {
    const sev = months.length >= T.lateFeeMonths.high ? "high" : "medium";
    findings.push({ id: `gst.late_fee.${fy}`, state: "finding", severity: sev, title: `FY${String(fy).slice(-2)}: interest or late fee paid in ${months.length} month${months.length === 1 ? "" : "s"}`, detail: `${months.map(monthLabel).join(", ")}. Paying GST late is an early warning sign of delay in paying dues (RBI early warning item 13).`, source_ref: "GSTR-3B table 5.1", threshold_note: `${STARTING_ASSUMPTION}: any month medium, ${T.lateFeeMonths.high} or more in a year high` });
  }
  const years = [...new Set(rows.map((r) => Number(r.month.slice(0, 4))))];
  const festive = years.filter((y) => series.has(`${y}-10`) || series.has(`${y}-11`)).map((y) => ({ year: y, ...festiveWindow(series, y) }));
  return { gstins, pans, rows, series, festive, findings };
}

/** Months of a company fiscal year that have a total on file, and the ones that do not. */
export function fiscalCoverage(series: Monthly, fy: number, fyStartMonth: number): { on_file: string[]; missing: string[] } {
  const months = fiscalMonths(fy, fyStartMonth);
  return { on_file: months.filter((m) => series.get(m) != null), missing: months.filter((m) => series.get(m) == null) };
}
