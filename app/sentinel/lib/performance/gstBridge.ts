// Sentinel - books against GST. For each financial year with an annual statement and all twelve months of GST turnover on
// file, compares audited revenue from operations with comparable GST turnover (docs/performance/METRICS.md, gst_turnover) and
// shows the difference as one step of a bridge. Sentinel does not invent bridge items: supplies between the company's own GSTINs,
// non-GST income, credit-note timing, gift vouchers and Ind AS 115 deferrals are named by the analyst or read from GSTR-9C, so
// until then the whole difference is shown as unexplained.

import { fiscalYearOfMonth } from "../docs/facts";
import type { DocFinding } from "../docs/types";
import type { Bridge } from "../viz/bridge";
import type { FinancialStatement, Workspace } from "../types";
import { toCrore } from "../units";
import { fiscalCoverage } from "./monthly";
import type { Monthly } from "./series";
import { PERF_THRESHOLDS as T, STARTING_ASSUMPTION } from "./thresholds";

export type GstYear = {
  fy: number;
  label: string;
  books_revenue: number | null; // rupees
  gst_turnover: number | null; // rupees, null unless all twelve months are on file
  months_on_file: number;
  missing: string[];
  gap: number | null; // books - GST, rupees
  gap_pct: number | null; // of books
  basis: string | null;
  bridge: Bridge | null;
};

export function buildGstBridge(ws: Pick<Workspace, "id" | "currency_unit" | "fiscal_year_start_month" | "comparison_basis">, statements: FinancialStatement[], series: Monthly): { years: GstYear[]; findings: DocFinding[] } {
  const fyStart = ws.fiscal_year_start_month ?? 4;
  const fy = statements.filter((s) => s.workspace_id === ws.id && s.period_type === "FY");
  // Standalone first: GST is filed by the entity, so the standalone revenue is the fair comparison.
  const pickFor = (end: string) => fy.find((s) => s.period_end_date === end && s.basis === "standalone") ?? fy.find((s) => s.period_end_date === end) ?? null;
  const ends = [...new Set(fy.map((s) => s.period_end_date))].sort();
  const months = [...series.keys()];
  const fys = [...new Set(months.map((m) => fiscalYearOfMonth(m, fyStart)))];
  const years: GstYear[] = [];
  const findings: DocFinding[] = [];
  for (const end of ends) {
    const year = fiscalYearOfMonth(end.slice(0, 7), fyStart);
    if (!fys.includes(year)) continue;
    const s = pickFor(end)!;
    const cov = fiscalCoverage(series, year, fyStart);
    const books = toCrore(s.revenue_from_operations, ws.currency_unit) * 1e7;
    const gst = cov.missing.length ? null : cov.on_file.reduce((a, m) => a + (series.get(m) ?? 0), 0);
    const gap = gst == null ? null : books - gst;
    const gapPct = gap == null || books <= 0 ? null : gap / books;
    const bridge: Bridge | null = gst == null ? null : {
      steps: [
        { id: "books", label: `Revenue from operations (${s.basis})`, value: books, kind: "total" },
        { id: "gap", label: "Not yet explained", value: -gap!, kind: "delta", implied: true, note: "Name bridge items (own GSTINs, non-GST income, credit notes, vouchers, Ind AS 115) or import GSTR-9C" },
        { id: "gst", label: "GST turnover, 12 months", value: gst, kind: "total" },
      ],
      reconciled: Math.abs(gap!) < 1,
      notes: [],
    };
    years.push({ fy: year, label: s.period_label, books_revenue: books, gst_turnover: gst, months_on_file: cov.on_file.length, missing: cov.missing, gap, gap_pct: gapPct, basis: s.basis, bridge });
    if (gapPct == null) {
      findings.push({ id: `gst.gap.${s.period_label}`, state: "not_read", severity: "info", title: `${s.period_label}: books against GST not compared`, detail: `${cov.on_file.length} of 12 months of GST turnover on file. All twelve are needed, so a missing month is never read as a smaller year.`, source_ref: null });
      continue;
    }
    const abs = Math.abs(gapPct);
    const sev = abs > T.gstGap.high ? "high" : abs > T.gstGap.medium ? "medium" : null;
    findings.push({
      id: `gst.gap.${s.period_label}`,
      state: sev ? "finding" : "clean",
      severity: sev ?? "info",
      title: `${s.period_label}: books ${gapPct >= 0 ? "above" : "below"} GST turnover by ${(abs * 100).toFixed(1)}%`,
      detail: `Revenue from operations Rs ${(books / 1e7).toFixed(2)} crore (${s.basis}) against GST turnover Rs ${(gst! / 1e7).toFixed(2)} crore for the same twelve months. ${gapPct >= 0 ? "Books above GST can mean sales not declared to GST, or revenue the company booked that is outside GST." : "GST above books can mean supplies to the company's own other GSTINs, or GSTINs that belong to another entity."} No bridge items are named yet.`,
      source_ref: `${s.period_label} statement; GSTR-3B table 3.1 for ${cov.on_file.length} months`,
      threshold_note: `${STARTING_ASSUMPTION}: above ${T.gstGap.medium * 100}% medium, above ${T.gstGap.high * 100}% high, after bridge items`,
    });
  }
  return { years, findings };
}
