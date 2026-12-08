// Sentinel evaluation - the statements read from a PDF, checked against the same company's own XBRL file.
//
// An XBRL instance is the company's machine-readable filing: nobody read it off a page, so it does not share the PDF reader's mistakes. Reading both with
// Sentinel's own readers and comparing the figures, period by period and line by line, is independent evidence for the PDF reading that does not rest on
// the author's opinion or on a figure typed by hand.
//
// What it does NOT show: a line that only one file has is not an error (a PDF has lines an XBRL file leaves untagged, and the reverse). Two files can
// legitimately differ on basis (standalone against consolidated) or on a restated prior year; periods are therefore matched by end date and, when both
// files state it, by basis. Agreement within the tolerance is evidence for the reading, not proof of it.

import type { AutofillPeriod, AutofillResult } from "../autofill/types";
import { croreFactor } from "../units";

export type Verdict = "agree" | "differ";
export type CheckRow = { period: string; basis: string | null; field: string; xbrl: number; pdf: number; diffPct: number; verdict: Verdict; derived: boolean };
export type CheckReport = {
  rows: CheckRow[];
  compared: number;
  agree: number;
  differ: number;
  periodsMatched: string[];
  periodsOnlyInXbrl: string[];
  periodsOnlyInPdf: string[];
  onlyInXbrl: number;
  onlyInPdf: number;
  warnings: string[];
};

export type CheckOptions = {
  /** Relative tolerance. Rounding to a unit (lakh to crore) moves a figure by well under half a percent. */
  tolerance?: number;
  /** Differences smaller than this many crore are rounding, whatever the percentage. */
  absoluteCrore?: number;
};

const key = (p: AutofillPeriod) => p.period_end_date ?? p.key;

export function compareReadings(xbrl: AutofillResult, pdf: AutofillResult, opts: CheckOptions = {}): CheckReport {
  const tol = opts.tolerance ?? 0.005;
  const abs = opts.absoluteCrore ?? 0.01;
  const warnings: string[] = [];
  if (!xbrl.unit.unit) warnings.push("The XBRL file's unit could not be read; figures were taken as crore.");
  if (!pdf.unit.unit) warnings.push("The PDF's unit could not be read; figures were taken as crore.");
  const fx = croreFactor(xbrl.unit.unit);
  const fp = croreFactor(pdf.unit.unit);

  const report: CheckReport = { rows: [], compared: 0, agree: 0, differ: 0, periodsMatched: [], periodsOnlyInXbrl: [], periodsOnlyInPdf: [], onlyInXbrl: 0, onlyInPdf: 0, warnings };
  const pdfPeriods = pdf.periods.filter((p) => p.period_end_date);
  const used = new Set<AutofillPeriod>();

  for (const xp of xbrl.periods) {
    const match = pdfPeriods.find((pp) => !used.has(pp) && pp.period_end_date === xp.period_end_date && (!xp.basis || !pp.basis || xp.basis === pp.basis));
    if (!match) { report.periodsOnlyInXbrl.push(key(xp)); continue; }
    used.add(match);
    report.periodsMatched.push(key(xp));
    const fields = new Set([...Object.keys(xp.fields), ...Object.keys(match.fields)]);
    for (const f of fields) {
      const a = xp.fields[f as keyof typeof xp.fields];
      const b = match.fields[f as keyof typeof match.fields];
      if (a && !b) { report.onlyInXbrl++; continue; }
      if (!a && b) { report.onlyInPdf++; continue; }
      if (!a || !b) continue;
      const av = a.value * fx;
      const bv = b.value * fp;
      const scale = Math.max(Math.abs(av), Math.abs(bv));
      const diffPct = scale === 0 ? 0 : Math.abs(av - bv) / scale;
      const agree = diffPct <= tol || Math.abs(av - bv) <= abs;
      report.rows.push({ period: key(xp), basis: match.basis ?? xp.basis, field: f, xbrl: av, pdf: bv, diffPct, verdict: agree ? "agree" : "differ", derived: Boolean(a.derived || b.derived) });
      report.compared++;
      if (agree) report.agree++; else report.differ++;
    }
  }
  for (const pp of pdfPeriods) if (!used.has(pp)) report.periodsOnlyInPdf.push(key(pp));
  if (report.periodsMatched.length === 0) warnings.push("No period end date appears in both files, so nothing could be compared. Check that both files are for the same company and year.");
  return report;
}

export function formatReport(r: CheckReport): string {
  const L: string[] = [];
  const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  L.push(`Periods compared: ${r.periodsMatched.join(", ") || "none"}`);
  if (r.periodsOnlyInXbrl.length) L.push(`Only in the XBRL file: ${r.periodsOnlyInXbrl.join(", ")}`);
  if (r.periodsOnlyInPdf.length) L.push(`Only in the PDF: ${r.periodsOnlyInPdf.join(", ")}`);
  L.push("");
  L.push("period      basis         line                                  XBRL (cr)        PDF (cr)   diff    result");
  for (const x of r.rows.filter((x) => x.verdict === "differ").concat(r.rows.filter((x) => x.verdict === "agree"))) {
    L.push(`${x.period.padEnd(11)} ${(x.basis ?? "-").padEnd(13)} ${x.field.padEnd(34)} ${fmt(x.xbrl).padStart(14)} ${fmt(x.pdf).padStart(15)}  ${(x.diffPct * 100).toFixed(2).padStart(5)}%  ${x.verdict.toUpperCase()}${x.derived ? " (a derived figure on one side)" : ""}`);
  }
  L.push("");
  L.push(`Lines in both files: ${r.compared}. Agree: ${r.agree}. Differ: ${r.differ}.`);
  L.push(`Lines only in one file (not an error): XBRL only ${r.onlyInXbrl}, PDF only ${r.onlyInPdf}.`);
  for (const w of r.warnings) L.push(`Note: ${w}`);
  L.push("A DIFFERS row is a reason to open both filings at that line. It does not say which side is wrong; a restated figure or a different basis can explain it.");
  return L.join("\n");
}
