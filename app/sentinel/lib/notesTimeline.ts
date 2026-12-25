// Sentinel - the same warning across every year on file. "What changed since last year" (notesChange.ts) compares two years; a lender renewing for the fourth time
// wants the run: which warnings have been there every year, which came back, and which years nobody read.
//
// One row per check, one column per year. A cell says one of four things, and never lets a gap look like a clean year:
//   raised       the check found it that year, with severity, figure and page
//   not_raised   that note WAS read that year and the check did not find it
//   not_read     an annual report is on file for that year but that note was not recognised
//   no_report    no annual-report notes are on file for that year
//
// A row is a check, not a sentence: "8.5% of receivables" and "5.1% of receivables" are one row, and so is the same CARO question under the 2016 and the 2020 Order.
// Contingent liabilities are the exception: each kind (tax demands, guarantees) is its own row. Medium and high findings only.

import { parseChecks } from "./autofill/annualChecks";
import { NOTE_LABEL, parseNotes, type NoteKind } from "./autofill/notes";
import { findingKey } from "./notesChange";
import type { FinancialStatement, Workspace } from "./types";

export type TimelineCell =
  | { state: "raised"; severity: "high" | "medium"; figure: number | null; /** The figure with its unit as worded: "8.5%", "400 crore". */ figure_text: string | null; page: number | null; title: string; count: number }
  | { state: "not_raised" | "not_read" | "no_report" };
export type TimelineRow = {
  key: string; where: string;
  /** The wording of the latest year it was raised. */
  title: string;
  cells: TimelineCell[];
  /** Years raised, and years in which the check could have been raised (the note was read). */
  raised: number; readable: number;
  /** Unbroken years raised up to the latest year on file, counting only while the note was read: a year not read ends the run, because nobody knows. */
  run: number;
  pattern: "every_year" | "new" | "returned" | "gone" | "on_and_off";
};
export type NotesTimeline = { years: { label: string; end: string; has_report: boolean }[]; rows: TimelineRow[]; basis: string };

/** The same question under CARO 2016 and CARO 2020. */
const SAME: Record<string, string> = { caro16_vii: "caro_vii", caro16_viii: "caro_ix", caro16_x: "caro_xi" };
const keyOf = (id: string, title: string) => (id === "contingent" ? findingKey(id, title) : SAME[id] ?? id);
const figureOf = (title: string): { figure: number | null; figure_text: string | null } => {
  const m = /(-?\d[\d,]*(?:\.\d+)?)\s*(?:%|days\b|x\b|times\b|crore\b|lakh\b|million\b)/i.exec(title);
  return m ? { figure: Number(m[1].replace(/,/g, "")), figure_text: m[0] } : { figure: null, figure_text: null };
};
const DAY = 86_400_000;

/** From the first annual report on file to the last, on one basis, when that spans at least three years; otherwise null (two years are what "What changed" is for). Years
 * between them with no report are shown as columns with no report. */
export function buildNotesTimeline(workspace: Workspace, statements: FinancialStatement[]): NotesTimeline | null {
  const fy = statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY");
  const on = fy.filter((s) => s.basis === workspace.comparison_basis);
  const pool = [...(on.length ? on : fy)].sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
  const basis = pool[pool.length - 1]?.basis ?? workspace.comparison_basis;
  type Year = { label: string; end: string; found: Map<string, { cell: Extract<TimelineCell, { state: "raised" }>; where: string; kind: string }>; read: Set<string>; has_report: boolean };
  const years: Year[] = [];
  for (const s of pool.filter((x) => x.basis === basis)) {
    const notes = parseNotes(s.annual_report_notes), checks = parseChecks(s.annual_report_checks);
    const y: Year = { label: s.period_label, end: s.period_end_date, found: new Map(), read: new Set(), has_report: !!notes || !!checks };
    for (const [k, n] of Object.entries(notes?.read ?? {})) if (n > 0) y.read.add(k);
    if (checks && checks.opinion !== "unknown") y.read.add("auditor");
    const add = (kind: string, where: string, f: { id: string; severity: string; title: string; page: number | null }) => {
      if (f.severity !== "high" && f.severity !== "medium") return;
      const k = `${kind}:${keyOf(f.id, f.title)}`;
      const was = y.found.get(k);
      const cell = { state: "raised" as const, severity: f.severity as "high" | "medium", ...figureOf(f.title), page: f.page, title: f.title, count: (was?.cell.count ?? 0) + 1 };
      // The worst finding of the year stands for it; ties keep the first, which is the standalone or earlier page.
      if (!was || (was.cell.severity === "medium" && f.severity === "high")) y.found.set(k, { cell, where, kind });
      else was.cell.count++;
      y.read.add(kind);
    };
    for (const f of notes?.findings ?? []) add(f.note, NOTE_LABEL[f.note as NoteKind], f);
    for (const f of checks?.findings ?? []) add("auditor", "Auditor's report", f);
    // A year missing between two on file is a column too, so a hole is seen as a hole.
    const last = years[years.length - 1];
    if (last) for (let gap = Math.round((Date.parse(y.end) - Date.parse(last.end)) / DAY / 365.25) - 1, end = last.end; gap > 0 && gap < 15; gap--) {
      end = `${Number(end.slice(0, 4)) + 1}${end.slice(4)}`;
      years.push({ label: `FY${end.slice(2, 4)}`, end, found: new Map(), read: new Set(), has_report: false });
    }
    years.push(y);
  }
  // The grid runs from the first report to the last: figures typed in for later years are not years a report is missing from the middle of.
  while (years.length && !years[years.length - 1].has_report) years.pop();
  while (years.length && !years[0].has_report) years.shift();
  if (years.length < 3 || years.filter((y) => y.has_report).length < 2) return null;

  const keys = new Map<string, { where: string; kind: string }>();
  for (const y of years) for (const [k, v] of y.found) keys.set(k, { where: v.where, kind: v.kind });
  const rows: TimelineRow[] = [...keys].map(([key, { where, kind }]) => {
    const cells: TimelineCell[] = years.map((y) => y.found.get(key)?.cell ?? { state: !y.has_report ? "no_report" : y.read.has(kind) ? "not_raised" : "not_read" });
    const known = cells.filter((c) => c.state === "raised" || c.state === "not_raised");
    let run = 0;
    for (let i = cells.length - 1; i >= 0 && cells[i].state === "raised"; i--) run++;
    const raised = known.filter((c) => c.state === "raised").length;
    const latest = known[known.length - 1].state === "raised";
    const title = [...cells].reverse().find((c) => c.state === "raised") as Extract<TimelineCell, { state: "raised" }>;
    const flips = known.filter((c, i) => i > 0 && c.state !== known[i - 1].state).length;
    const pattern = raised === known.length ? "every_year" : flips === 1 ? (latest ? "new" : "gone") : latest ? "returned" : "on_and_off";
    return { key, where, title: title.title, cells, raised, readable: known.length, run, pattern };
  });
  const worst = (r: TimelineRow) => (r.cells.some((c) => c.state === "raised" && c.severity === "high") ? 0 : 1);
  const now = (r: TimelineRow) => (r.cells[r.cells.length - 1].state === "raised" ? 0 : 1);
  rows.sort((a, b) => now(a) - now(b) || worst(a) - worst(b) || b.raised - a.raised || a.where.localeCompare(b.where) || a.key.localeCompare(b.key));
  return { years: years.map(({ label, end, has_report }) => ({ label, end, has_report })), rows, basis };
}

/** One sentence per row, for the row's own line and for a screen reader. "Every year" is said only of the years that were read. */
export function patternLine(r: TimelineRow, years: NotesTimeline["years"]): string {
  const at = (i: number) => years[i]?.label ?? "";
  const first = r.cells.findIndex((c) => c.state === "raised");
  const unread = r.cells.length - r.readable;
  const tail = unread ? `; ${unread} year${unread === 1 ? "" : "s"} not read` : "";
  if (r.pattern === "every_year") return r.readable === 1 ? `Raised in ${at(first)}, the only year read${tail}.` : `Raised in all ${r.readable} years read${tail}.`;
  if (r.pattern === "new") return `First raised in ${at(first)}, and not in the earlier year${r.readable - r.raised === 1 ? "" : "s"} read${tail}.`;
  if (r.pattern === "gone") return `Last raised in ${at(r.cells.map((c) => c.state).lastIndexOf("raised"))}; read since and not there${tail}.`;
  if (r.pattern === "returned") return `Went away and came back: raised in ${r.raised} of ${r.readable} years read${tail}.`;
  return `Comes and goes: raised in ${r.raised} of ${r.readable} years read, not in the latest${tail}.`;
}
