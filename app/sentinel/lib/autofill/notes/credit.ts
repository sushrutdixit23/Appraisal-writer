// Sentinel autofill / notes - the note figures a credit view needs as numbers, not only as findings: when borrowings fall due (the debt wall), the
// contingent liabilities the company prints, and the year's loans and guarantees to related parties. Each figure keeps its page and the unit it is printed
// in, so the Credit page can cite it and put it on the same scale as the statements. Nothing is estimated: a figure the note does not print is absent.

import type { ContingentItem } from "./contingent";
import type { MaturityTable } from "./maturity";
import type { RptTable } from "./relatedParty";

export type DebtWall = {
  page: number;
  unit: string | null;
  /** The year the table is stated at, when the page names one. */
  year: number | null;
  /** One name per bucket, earliest first: "Within 1 year", then the later buckets as printed ("1-2 years", "More than 5 years"), or "Later" when the headings
   * could not be matched to the buckets. */
  labels: string[];
  /** Borrowings due in each bucket: every borrowings row of the table added up, bucket by bucket. */
  borrowings: number[];
  total: number;
  /** The rows that were added, as printed, so a reader can check them. */
  rows: string[];
};

export type ContingentTotal = { page: number; unit: string | null; current: number; prior: number | null; /** How the total was arrived at. */ basis: "printed_total" | "one_amount" | "sum_of_amounts"; count: number };

export type RelatedExposure = { page: number; unit: string | null; /** Loans, deposits and guarantees given to related parties in the year. */ given: number; rows: { label: string; total: number }[] };

export type CreditFigures = { debt_wall?: DebtWall; contingent?: ContingentTotal; related_exposure?: RelatedExposure };

const LATER = /(\d+(?:\.\d+)?\s*(?:-|–|to)\s*\d+(?:\.\d+)?\s*years?|(?:more|over|beyond|above|after|greater)\s*(?:than\s*)?\d+\s*years?|>\s*\d+\s*years?)/gi;

/** Names for the buckets after the first, from the printed headings, when there is exactly one heading per bucket. */
export function bucketLabels(header: string | undefined, count: number): string[] {
  const first = "Within 1 year";
  if (count <= 1) return [first];
  const found = [...(header ?? "").matchAll(LATER)].map((m) => m[1].replace(/\s+/g, " ").replace(/\s*(?:-|–|to)\s*/, "-").replace(/^./, (c) => c.toUpperCase()).trim());
  if (found.length === count - 1) return [first, ...found];
  return count === 2 ? [first, "After 1 year"] : [first, ...Array.from({ length: count - 1 }, (_, k) => `Later (${k + 1})`)];
}

export function debtWall(tables: MaturityTable[]): DebtWall | null {
  const latest = Math.max(0, ...tables.map((t) => t.year_hint ?? 0));
  for (const t of tables.filter((x) => (x.year_hint ?? 0) === latest)) {
    const rows = t.rows.filter((r) => r.kind === "borrowings");
    if (rows.length === 0) continue;
    const n = rows[0].buckets.length;
    // Rows with different bucket layouts cannot be added column by column; a mixed table is left out rather than guessed.
    if (rows.some((r) => r.buckets.length !== n)) continue;
    const borrowings = Array.from({ length: n }, (_, k) => round(rows.reduce((s, r) => s + r.buckets[k], 0)));
    const total = round(rows.reduce((s, r) => s + r.total, 0));
    if (total <= 0) continue;
    return { page: t.page, unit: t.unit, year: t.year_hint, labels: bucketLabels(t.header, n), borrowings, total, rows: rows.map((r) => r.text.slice(0, 200)) };
  }
  return null;
}

/** The latest year's contingent liabilities as one figure: the printed total when the note has one, else the one amount it states, else the distinct amounts added up. */
export function contingentTotal(items: ContingentItem[]): ContingentTotal | null {
  if (items.length === 0) return null;
  const latestYear = Math.max(0, ...items.map((i) => i.years?.[0] ?? 0));
  const ofYear = items.filter((i) => latestYear === 0 || i.years == null || i.years[0] === latestYear);
  const total = ofYear.find((i) => i.kind === "table_total") ?? ofYear.find((i) => i.subject === "Total");
  if (total) return { page: total.page, unit: total.unit, current: total.current, prior: total.prior, basis: "printed_total", count: 1 };
  const seen = new Map<string, ContingentItem>();
  for (const i of ofYear.filter((x) => x.kind === "sentence")) seen.set(`${i.subject}|${i.current}|${i.prior}`, i);
  const distinct = [...seen.values()];
  if (distinct.length === 0) return null;
  const units = new Set(distinct.map((i) => i.unit));
  if (units.size > 1) return null; // amounts in different units are not added
  if (distinct.length === 1) return { page: distinct[0].page, unit: distinct[0].unit, current: distinct[0].current, prior: distinct[0].prior, basis: "one_amount", count: 1 };
  const prior = distinct.every((i) => i.prior != null) ? round(distinct.reduce((s, i) => s + (i.prior ?? 0), 0)) : null;
  return { page: distinct[0].page, unit: distinct[0].unit, current: round(distinct.reduce((s, i) => s + i.current, 0)), prior, basis: "sum_of_amounts", count: distinct.length };
}

export function relatedExposure(tables: RptTable[]): RelatedExposure | null {
  const latest = Math.max(0, ...tables.map((t) => t.year_hint ?? 0));
  for (const t of tables.filter((x) => (x.year_hint ?? 0) === latest)) {
    const rows = t.rows.filter((r) => r.kind === "loan_given" || r.kind === "guarantee_given");
    const given = round(rows.reduce((s, r) => s + r.total, 0));
    if (given > 0) return { page: t.page, unit: t.unit, given, rows: rows.slice(0, 12).map((r) => ({ label: r.label.slice(0, 80), total: r.total })) };
  }
  return null;
}

export function creditFigures(maturity: MaturityTable[], contingent: ContingentItem[], rpt: RptTable[]): CreditFigures | null {
  const out: CreditFigures = {};
  const w = debtWall(maturity);
  if (w) out.debt_wall = w;
  const c = contingentTotal(contingent);
  if (c) out.contingent = c;
  const r = relatedExposure(rpt);
  if (r) out.related_exposure = r;
  return Object.keys(out).length ? out : null;
}

const round = (v: number) => Math.round(v * 100) / 100;
