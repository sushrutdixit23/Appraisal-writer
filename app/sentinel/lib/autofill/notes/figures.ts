// Sentinel autofill / notes - the statement figures a notes reader needs for scale, and a way to read a row on a statement page in the right year order.
//
// The statement reader has already chosen a basis (standalone or consolidated) and read this year's and last year's columns. A reader that needs a line the
// statements do not keep (lease liabilities, lease payments, rent concessions) goes back to the same page and reads that row. Which of the row's two year figures
// is this year's is not guessed: a field the statement reader took from the same page says it, because its value sits at one end of its own row.

import type { PdfPage } from "../../extraction";
import type { NumericField } from "../../fields";
import type { FieldHit } from "../types";
import { parseRow, parseToken, type Row } from "./numeric";

export type Figures = Partial<Record<NumericField, FieldHit>>;
/** This year's and last year's statement figures on the basis the statement reader chose. */
export type YearFigures = { current: Figures; prior: Figures | null };

/** A figure the reader is reasonably sure of: read with more than low confidence. */
export const sure = (f: Figures | null | undefined, k: NumericField): number | null => {
  const h = f?.[k];
  return h && h.confidence !== "low" && Number.isFinite(h.value) ? h.value : null;
};

/** The page a field was read from ("p.12 | Revenue ..." gives 12). */
export const pageOfHit = (h: FieldHit | undefined): number | null => {
  const m = h?.source.match(/^p\.(\d+)\s*\|/);
  return m ? Number(m[1]) : null;
};

export type YearOrder = "current_first" | "prior_first";

/** On page `num`, whether this year's figure is the first or the second of a row's last two, taken from a field the statement reader read on that page. */
export function yearOrderOn(num: number, figs: YearFigures): YearOrder | null {
  for (const h of Object.values(figs.current)) {
    if (!h || h.derived || h.confidence === "low" || pageOfHit(h) !== num) continue;
    const parts = h.source.split("|");
    if (parts.length < 3) continue;
    const cells = parts.slice(2).join(" ").trim().split(/\s+/).map(parseToken).filter((c): c is NonNullable<typeof c> => c != null).map((c) => c.value);
    if (cells.length < 2) continue;
    const [a, b] = cells.slice(-2);
    const close = (x: number) => Math.abs(x - h.value) <= Math.max(0.01, Math.abs(h.value) * 1e-6);
    if (close(a) && !close(b)) return "current_first";
    if (close(b) && !close(a)) return "prior_first";
  }
  return null;
}

/** As yearOrderOn, or, when no sure field was read on the page, from the column headings: the first two different years printed after a month near the top of
 * the page ("March 31, 2019 ... March 31, 2018"); a report title such as "Annual Report 2018-19" is not a heading. */
export function yearOrderOrHeadings(page: PdfPage, figs: YearFigures): YearOrder | null {
  const o = yearOrderOn(page.num, figs);
  if (o) return o;
  const years: number[] = [];
  for (const m of page.text.split("\n").slice(0, 25).join(" ").matchAll(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(?:\d{1,2}(?:st|nd|rd|th)?,?\s*)?(19[89]\d|20[0-4]\d)\b/gi)) {
    const y = Number(m[1]);
    if (!years.includes(y)) years.push(y);
    if (years.length === 2) break;
  }
  if (years.length < 2 || Math.abs(years[0] - years[1]) !== 1) return null;
  return years[0] > years[1] ? "current_first" : "prior_first";
}

/** A row's two year figures, this year's first. Null when the row has fewer than two. */
export function yearsOf(row: Row, order: YearOrder): { current: number; prior: number } | null {
  if (row.cells.length < 2) return null;
  const [a, b] = row.cells.slice(-2).map((c) => c.value);
  return order === "current_first" ? { current: a, prior: b } : { current: b, prior: a };
}

/** A row label without a leading dash or bullet ("- Borrowings" is "Borrowings"). */
export const bare = (label: string) => label.replace(/^[-\u2013\u2022*]\s*/, "");

/** The rows on a page whose label matches, read as figure rows. */
export function rowsOn(page: PdfPage, label: RegExp): Row[] {
  const out: Row[] = [];
  for (const line of page.text.split("\n")) {
    const row = parseRow(line);
    if (row && label.test(bare(row.label))) out.push(row);
  }
  return out;
}

/** The page a field of this year was read from, as a page object. */
export function statementPage(pages: PdfPage[], figs: YearFigures, fields: NumericField[]): PdfPage | null {
  for (const k of fields) {
    const n = pageOfHit(figs.current[k]);
    if (n == null) continue;
    const p = pages.find((x) => x.num === n);
    if (p) return p;
  }
  return null;
}

/** Earnings before interest, tax, depreciation and amortisation, before exceptional items, from figures read with more than low confidence. */
export function ebitdaOf(f: Figures | null | undefined): number | null {
  const pbt = sure(f, "profit_before_tax"), fin = sure(f, "finance_costs"), da = sure(f, "depreciation_amortisation");
  if (pbt == null || fin == null || da == null) return null;
  const exc = sure(f, "exceptional_items") ?? 0;
  return Math.round((pbt + exc + fin + da) * 100) / 100;
}

export const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

// Some statement tables carry a note-number column ("Revenue From Operations  25  6,261.04  20,118.32"), and the statement reader may then keep the note number,
// or a figure from the other basis's page, with low confidence. For the lines below, a notes reader instead reads the row again on the page where the statement
// reader found a line it was sure of (profit before tax for the profit and loss lines, total equity or total assets for the balance-sheet lines), takes the row's
// last two figures, and orders them by that sure line. A line the statement reader was sure of is kept as read.
const PL_ANCHORS: NumericField[] = ["profit_before_tax", "total_income", "revenue_from_operations"];
const BS_ANCHORS: NumericField[] = ["total_equity", "total_assets"];
const RELABEL: Partial<Record<NumericField, { label: RegExp; on: "pl" | "bs" }>> = {
  revenue_from_operations: { label: /^revenue from operations\b/i, on: "pl" },
  other_income: { label: /^other income\b/i, on: "pl" },
  finance_costs: { label: /^finance cost/i, on: "pl" },
  depreciation_amortisation: { label: /^depreciation\b/i, on: "pl" },
  exceptional_items: { label: /^exceptional items?\b/i, on: "pl" },
  inventory: { label: /^inventories\b/i, on: "bs" },
  cash_and_equivalents: { label: /^cash and cash equivalents\b/i, on: "bs" },
};

function anchorPage(pages: PdfPage[], figs: YearFigures, anchors: NumericField[]): PdfPage | null {
  for (const k of anchors) {
    const h = figs.current[k];
    if (!h || h.derived || h.confidence === "low") continue;
    const n = pageOfHit(h);
    const p = n == null ? null : pages.find((x) => x.num === n);
    if (p) return p;
  }
  for (const k of anchors) {
    const n = pageOfHit(figs.current[k]);
    const p = n == null ? null : pages.find((x) => x.num === n);
    if (p) return p;
  }
  return null;
}

/** The figures with low-confidence or missing lines read again from the statement page, as described above. Lines that cannot be read again are left as they were. */
export function repairFigures(pages: PdfPage[], figs: YearFigures | null | undefined): YearFigures | null {
  if (!figs) return null;
  const current: Figures = { ...figs.current }, prior: Figures = { ...(figs.prior ?? {}) };
  const pl = anchorPage(pages, figs, PL_ANCHORS), bs = anchorPage(pages, figs, BS_ANCHORS);
  for (const [k, spec] of Object.entries(RELABEL) as [NumericField, { label: RegExp; on: "pl" | "bs" }][]) {
    const h = figs.current[k];
    if (h && h.confidence !== "low") continue;
    const page = spec.on === "pl" ? pl : bs;
    if (!page) continue;
    const order = yearOrderOrHeadings(page, figs);
    const row = order ? rowsOn(page, spec.label)[0] : undefined;
    const y = row && order ? yearsOf(row, order) : null;
    if (!y) continue;
    const src = `p.${page.num} | ${row!.label} | ${row!.cells.map((c) => String(c.value)).join("  ")}`;
    current[k] = { value: y.current, source: src, confidence: "medium" };
    if (figs.prior) prior[k] = { value: y.prior, source: src, confidence: "medium" };
  }
  // Borrowings added up from their parts with low confidence can take rows from another page or basis. They are added up again on the balance-sheet page alone:
  // the non-current and current borrowings rows, and a current-maturities row where the face prints one.
  const td = figs.current.total_debt;
  if ((!td || td.confidence === "low") && bs) {
    const order = yearOrderOrHeadings(bs, figs);
    const rows = order ? rowsOn(bs, /^(?:\(?[a-z0-9ivx]+[.)]\s*)?(?:(?:long|short)[\s-]*term\s+)?borrowings\b|^current maturities of long[\s-]*term (?:borrowings|debt)/i) : [];
    const ys = rows.map((r) => yearsOf(r, order!)).filter((y): y is NonNullable<typeof y> => y != null && y.current >= 0);
    if (ys.length) {
      const src = `p.${bs.num} | Borrowings | ${ys.length} balance-sheet rows added`;
      const add = (k: "current" | "prior") => Math.round(ys.reduce((a, y) => a + y[k], 0) * 100) / 100;
      current.total_debt = { value: add("current"), source: src, confidence: "medium", derived: "borrowings rows on the balance-sheet page added" };
      if (figs.prior) prior.total_debt = { value: add("prior"), source: src, confidence: "medium", derived: "borrowings rows on the balance-sheet page added" };
    }
  }
  // Trade payables printed as a heading with the micro and small enterprises and the others lines under it: the lines under it are added.
  const tp = figs.current.trade_payables;
  if ((!tp || tp.confidence === "low") && bs) {
    const order = yearOrderOrHeadings(bs, figs);
    const lines = bs.text.split("\n");
    const at = lines.findIndex((l) => /^\s*(?:[-\u2013\u2022*]\s*)?trade payables\b/i.test(l));
    if (order && at >= 0) {
      let c = 0, pr = 0, n = 0;
      const own = parseRow(lines[at]);
      const ownY = own && own.cells.length >= 2 ? yearsOf(own, order) : null;
      if (ownY) { c = ownY.current; pr = ownY.prior; n = 1; }
      else {
        for (const l of lines.slice(at + 1, at + 5)) {
          const r = parseRow(l);
          if (!r || !/micro|small|others|outstanding dues/i.test(bare(r.label))) break;
          const y = yearsOf(r, order);
          if (!y) break;
          c += y.current; pr += y.prior; n++;
        }
      }
      if (n) {
        const src = `p.${bs.num} | Trade payables | ${n === 1 && ownY ? "as printed" : `${n} lines under the heading added`}`;
        current.trade_payables = { value: Math.round(c * 100) / 100, source: src, confidence: "medium", ...(n > 1 || !ownY ? { derived: "lines under the trade payables heading added" } : {}) };
        if (figs.prior) prior.trade_payables = { value: Math.round(pr * 100) / 100, source: src, confidence: "medium" };
      }
    }
  }
  return { current, prior: figs.prior ? prior : null };
}
