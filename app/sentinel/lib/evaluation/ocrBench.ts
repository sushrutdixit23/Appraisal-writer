// Sentinel - measuring OCR before trusting it. A scanned statement is read by an engine, and the only honest question about the engine is: of the
// figures that are printed on the page, how many came out exactly right, how many came out WRONG (the dangerous kind: a 6 read as a 5 still passes every
// footing check if the misreading is consistent), and how many did not come out at all? This file is the paper side of that measurement: it builds
// page contents with known figures, prints them the way Indian statements print them (lakh grouping, a note column, two year columns), and scores any
// engine's text against what was printed. Rendering the page to an image, degrading it and running an engine is in scripts/ocr-bench.ts.
//
// It measures an engine on pages made here, which is a floor on how it does on a real scan, not a promise: real annual reports have stamps, skew,
// show-through and fonts this does not imitate. Run the same score on real scanned pages (with their figures typed in) before any claim about them.

import { rng } from "./reviewSample";

export type TruthRow = { label: string; note: string | null; figures: number[] };

/** 126691 -> "1,26,691": the first three digits from the right, then pairs, as Indian statements print them. */
export function formatIndian(n: number): string {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n)));
  const body = s.length <= 3 ? s : `${s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${s.slice(-3)}`;
  return neg ? `(${body})` : body;
}

const LABELS = [
  "Property, plant and equipment", "Right-of-use assets", "Capital work-in-progress", "Goodwill", "Other intangible assets", "Investments",
  "Trade receivables", "Cash and cash equivalents", "Loans", "Other financial assets", "Inventories", "Total current assets", "Total assets",
  "Equity share capital", "Other equity", "Total equity", "Borrowings", "Lease liabilities", "Trade payables", "Other financial liabilities",
  "Provisions", "Total current liabilities", "Total liabilities",
];

/** A page of rows with deterministic figures: the same seed gives the same page, so two engines are scored on the same thing. */
export function syntheticRows(seed: number, count = 20): TruthRow[] {
  const r = rng(seed);
  const rows: TruthRow[] = [];
  for (let i = 0; i < Math.min(count, LABELS.length); i++) {
    const big = r() < 0.35;
    const cur = Math.round((big ? 20_000 + r() * 130_000 : 40 + r() * 9_000));
    const prior = Math.max(1, Math.round(cur * (0.78 + r() * 0.4)));
    rows.push({ label: LABELS[i], note: r() < 0.6 ? (r() < 0.5 ? `${2 + Math.floor(r() * 3)}.${1 + Math.floor(r() * 19)}` : String(2 + Math.floor(r() * 40))) : null, figures: [cur, prior] });
  }
  return rows;
}

const words = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
const NUM = /\(?\d[\d,]*(?:\.\d+)?\)?/g;
export const numbersIn = (line: string): number[] =>
  (line.match(NUM) ?? []).map((t) => { const neg = t.startsWith("("); const v = Number(t.replace(/[(),]/g, "")); return neg ? -v : v; }).filter((v) => Number.isFinite(v));

export type OcrScore = {
  rows: number;
  figures: number;
  /** Printed figure found, exactly, on the line that carries its label. */
  exact: number;
  /** The label's line was found but the figure is not on it: the engine produced a different number (or dropped this one). The dangerous count. */
  misread: number;
  /** No line carrying the label was found at all. */
  missing: number;
  /** Rows with every figure exactly right. */
  rowsExact: number;
  /** What went wrong, for reading: label, the printed figure, and the numbers on the engine's line. */
  errors: { label: string; printed: number; got: number[] }[];
};

/** Score an engine's text against the figures printed. A row's line is the one sharing the most of its label's words (at least 60%). */
export function scoreOcr(truth: TruthRow[], text: string): OcrScore {
  const lines = text.split(/\r?\n/).map((l) => ({ l, w: new Set(words(l)) })).filter((x) => x.w.size > 0);
  const out: OcrScore = { rows: truth.length, figures: 0, exact: 0, misread: 0, missing: 0, rowsExact: 0, errors: [] };
  const used = new Set<number>();
  // Longer labels first, so "Total current assets" claims its own line before "Total assets" can borrow it.
  const order = [...truth].sort((a, b) => words(b.label).length - words(a.label).length);
  for (const row of order) {
    const need = words(row.label);
    let best = -1, bestScore = 0;
    lines.forEach((x, i) => {
      if (used.has(i)) return;
      const hit = need.filter((w) => x.w.has(w)).length / need.length;
      if (hit > bestScore) { bestScore = hit; best = i; }
    });
    out.figures += row.figures.length;
    if (best < 0 || bestScore < 0.6) { out.missing += row.figures.length; continue; }
    used.add(best);
    const got = numbersIn(lines[best].l);
    let all = true;
    for (const f of row.figures) {
      if (got.includes(f)) out.exact++;
      else { out.misread++; all = false; out.errors.push({ label: row.label, printed: f, got }); }
    }
    if (all) out.rowsExact++;
  }
  return out;
}

export const exactRate = (s: OcrScore): number => (s.figures === 0 ? 0 : s.exact / s.figures);
