// Sentinel autofill / notes - the note figures a credit view needs as numbers, not only as findings: when borrowings fall due (the debt wall), the
// contingent liabilities the company prints, and the year's loans and guarantees to related parties. Each figure keeps its page and the unit it is printed
// in, so the Credit page can cite it and put it on the same scale as the statements. Nothing is estimated: a figure the note does not print is absent.

import type { ContingentItem } from "./contingent";
import type { MaturityPattern } from "./lenderDisclosures";
import type { LenderFigure } from "./nbfc";
import type { MaturityTable } from "./maturity";
import type { RptTable } from "./relatedParty";

export type DebtWall = {
  page: number;
  unit: string | null;
  /** The year the table is stated at, when the page names one. */
  year: number | null;
  /** One name per bucket, earliest first, as printed ("On demand", "Within 1 year", "1-5 years", "More than 5 years"), or plain names ("Within 1 year",
   * "Later (1)") when the headings could not be matched one to one. */
  labels: string[];
  /** How many of the first buckets fall due within twelve months: "On demand" and "Within 1 year" both do. */
  within_year_buckets: number;
  /** Borrowings due in each bucket: every borrowings row of the table added up, bucket by bucket. */
  borrowings: number[];
  total: number;
  /** The rows that were added, as printed, so a reader can check them. */
  rows: string[];
};

export type ContingentTotal = { page: number; unit: string | null; current: number; prior: number | null; /** How the total was arrived at. */ basis: "printed_total" | "one_amount" | "sum_of_amounts"; count: number };

export type RelatedExposure = { page: number; unit: string | null; /** Loans, deposits and guarantees given to related parties in the year. */ given: number; rows: { label: string; total: number }[] };

/** A lender's maturity pattern, bucket by bucket, in the table's own unit: what falls due to it (loans and investments) and from it (deposits and borrowings). */
export type AssetLiabilityGap = { page: number; unit: string | null; in: number[]; out: number[]; /** Buckets within a month, and within a year, from the first. */ month: number; year: number; /** Rows printed one figure short and read in printed order. */ short_rows?: string[] };
/** A lender's own capital and asset-quality ratios as printed, in per cent, with last year's where printed. */
export type LenderRatios = { crar?: [number, number | null]; gnpa?: [number, number | null]; nnpa?: [number, number | null]; page: number };

export type CreditFigures = { debt_wall?: DebtWall; contingent?: ContingentTotal; related_exposure?: RelatedExposure; alm?: AssetLiabilityGap; lender?: LenderRatios };

// The bucket headings, in the order a table prints them. "On demand" and "less than 1 year" are both due within twelve months.
const HEADING = /(on demand|repayable on demand|(?:less than|within|up ?to|under|not later than|0\s*[-–]\s*1)\s*(?:1|one)\s*years?|(?:\d+|one|two|three|four|five)\s*(?:-|–|to)\s*(?:\d+|two|three|four|five)(?:\s*years?)?(?![\d.,])|(?:more|over|beyond|above|after|greater)\s*(?:than\s*)?(?:\d+|one|two|three|four|five)(?:\s*years?)?(?![\d.,])|>\s*(?:\d+|one)\s*years?|\d+\s*\+\s*years?)/gi;
const WORDS: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5" };

const tidy = (h: string) =>
  h.replace(/\s+/g, " ").trim().toLowerCase()
    .replace(/\b(one|two|three|four|five)\b/g, (w) => WORDS[w])
    .replace(/^(?:less than|within|up ?to|under|not later than|0\s*[-–]\s*1)\s*1\s*years?$/, "within 1 year")
    .replace(/^repayable on demand$/, "on demand")
    .replace(/\s*(?:-|–|to)\s*/, "-")
    .replace(/(\d)$/, "$1 years").replace(/years?$/, "years").replace(/^(\d)\+ years$/, "more than $1 years").replace(/^>\s*/, "more than ")
    .replace(/^(\d+)-(\d+) years$/, "$1-$2 years").replace(/^1 years$/, "1 year").replace(/within 1 years/, "within 1 year")
    .replace(/^./, (c) => c.toUpperCase());

/** Names for the buckets, from the printed headings, when there is exactly one heading per bucket; plain names otherwise. */
export function bucketLabels(header: string | undefined, count: number): string[] {
  const found = [...(header ?? "").matchAll(HEADING)].map((m) => tidy(m[1]));
  if (found.length === count) return found;
  // The first heading is often split over two lines and missed ("Less than" / "1 year"), leaving the later ones: those still name the later buckets.
  if (found.length === count - 1 && !/^(?:Within 1 year|On demand)$/.test(found[0] ?? "")) return ["Within 1 year", ...found];
  return count === 2 ? ["Within 1 year", "After 1 year"] : ["Within 1 year", ...Array.from({ length: count - 1 }, (_, k) => `Later (${k + 1})`)];
}

export function debtWall(tables: MaturityTable[]): DebtWall | null {
  const latest = Math.max(0, ...tables.map((t) => t.year_hint ?? 0));
  for (const t of tables.filter((x) => (x.year_hint ?? 0) === latest)) {
    // A page often prints this year's and last year's table one after the other, which read as one table: the first row of each label is this year's.
    const seen = new Set<string>();
    const rows = t.rows.filter((r) => {
      if (r.kind !== "borrowings") return false;
      const key = r.label.toLowerCase().replace(/[^a-z]/g, "");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (rows.length === 0) continue;
    const n = rows[0].buckets.length;
    // Rows with different bucket layouts cannot be added column by column; a mixed table is left out rather than guessed.
    if (rows.some((r) => r.buckets.length !== n)) continue;
    const borrowings = Array.from({ length: n }, (_, k) => round(rows.reduce((s, r) => s + r.buckets[k], 0)));
    const total = round(rows.reduce((s, r) => s + r.total, 0));
    if (total <= 0) continue;
    const labels = bucketLabels(t.header, n);
    const within = Math.max(1, labels.findIndex((l) => !/^(?:On demand|Within 1 year)$/.test(l)) === -1 ? labels.length : labels.findIndex((l) => !/^(?:On demand|Within 1 year)$/.test(l)));
    return { page: t.page, unit: t.unit, year: t.year_hint, labels, within_year_buckets: within, borrowings, total, rows: rows.map((r) => r.text.slice(0, 200)) };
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

export function creditFigures(maturity: MaturityTable[], contingent: ContingentItem[], rpt: RptTable[], lender?: { pattern: MaturityPattern | null; ratios: LenderFigure[] }): CreditFigures | null {
  const out: CreditFigures = {};
  if (lender?.pattern?.buckets) {
    const p = lender.pattern, b = p.buckets!;
    out.alm = { page: p.page, unit: p.unit ?? null, in: b.in.map(round), out: b.out.map(round), month: b.month, year: b.year, ...(p.short_rows?.length ? { short_rows: p.short_rows } : {}) };
  }
  if (lender && lender.ratios.length) {
    const pick = (id: LenderFigure["id"]) => lender.ratios.find((r) => r.id === id);
    const r: LenderRatios = { page: lender.ratios[0].page };
    for (const id of ["crar", "gnpa", "nnpa"] as const) { const f = pick(id); if (f) r[id] = [f.current, f.previous]; }
    out.lender = r;
  }
  const w = debtWall(maturity);
  if (w) out.debt_wall = w;
  const c = contingentTotal(contingent);
  if (c) out.contingent = c;
  const r = relatedExposure(rpt);
  if (r) out.related_exposure = r;
  return Object.keys(out).length ? out : null;
}

const round = (v: number) => Math.round(v * 100) / 100;
