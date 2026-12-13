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
  const top = page.text.split("\n").slice(0, 25).join(" ");
  const MONTH_YEAR = String.raw`(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(?:\d{1,2}(?:st|nd|rd|th)?,?\s*)?(19[89]\d|20[0-4]\d)\b`;
  const pick = (re: RegExp) => {
    const ys: number[] = [];
    for (const m of top.matchAll(re)) { const y = Number(m[1]); if (!ys.includes(y)) ys.push(y); if (ys.length === 2) break; }
    return ys;
  };
  // Column headings ("as at", "year ended", "15 months ended") first, so a period line above them ("For the period 1st January, 2016 to 31st March, 2017") does not
  // set the order; any month and year when there are none.
  let years = pick(new RegExp(String.raw`\b(?:as at|as on|ended|ending)\s+(?:\d{1,2}(?:st|nd|rd|th)?\s+)?` + MONTH_YEAR, "gi"));
  if (years.length < 2) years = pick(new RegExp(String.raw`\b` + MONTH_YEAR, "gi"));
  // One year apart, or two where the prior period ran longer than a year (Videocon FY2016-17 compares with a 15-month period to December 2015).
  if (years.length < 2 || Math.abs(years[0] - years[1]) < 1 || Math.abs(years[0] - years[1]) > 2) return null;
  return years[0] > years[1] ? "current_first" : "prior_first";
}

/** A row's two year figures, this year's first. Null when the row has fewer than two. */
export function yearsOf(row: Row, order: YearOrder, page?: PdfPage): { current: number; prior: number } | null {
  if (row.cells.length < 2) return null;
  // A table with two dates, each split into non-current and current columns ("March 31, 2018 | March 31, 2017" over "Non Current | Current | Non Current |
  // Current"): a row of four figures is the two parts of this year and the two of last year, each pair added.
  if (page && row.cells.length === 4 && splitColumns(page)) {
    const [a, b, c, d] = row.cells.map((x) => x.value);
    const first = Math.round((a + b) * 100) / 100, second = Math.round((c + d) * 100) / 100;
    return order === "current_first" ? { current: first, prior: second } : { current: second, prior: first };
  }
  // A page that prints a restated opening balance as a third date column: the year and the year before are the first two of the row's last three figures.
  if (page && row.cells.length >= 3 && dateColumns(page) >= 3) {
    const [a, b, c] = row.cells.slice(-3).map((x) => x.value);
    return order === "current_first" ? { current: a, prior: b } : { current: c, prior: b };
  }
  const [a, b] = row.cells.slice(-2).map((c) => c.value);
  return order === "current_first" ? { current: a, prior: b } : { current: b, prior: a };
}

/** A row label without a leading dash or bullet ("- Borrowings" is "Borrowings"). */
export const bare = (label: string) => label.replace(/^[-\u2013\u2022*]\s*/, "").replace(/^[IVX]{1,4}\s+(?=[A-Z])/, "").replace(/^(?:\(?(?:[ivx]{1,5}|[a-z]|\d{1,2})\)\s*|(?:[ivx]{1,5}|[a-z]|\d{1,2})\.\s+)/i, "");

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
const BS_ANCHORS: NumericField[] = ["total_equity", "total_assets", "inventory", "trade_receivables"];
const RELABEL: Partial<Record<NumericField, { label: RegExp; on: "pl" | "bs" }>> = {
  revenue_from_operations: { label: /^revenue from operations\b/i, on: "pl" },
  other_income: { label: /^other income\b/i, on: "pl" },
  finance_costs: { label: /^finance cost/i, on: "pl" },
  depreciation_amortisation: { label: /^depreciation\b/i, on: "pl" },
  exceptional_items: { label: /^exceptional items?\b/i, on: "pl" },
  inventory: { label: /^inventories\b/i, on: "bs" },
  cash_and_equivalents: { label: /^cash and (?:cash equivalents|bank balances)\b/i, on: "bs" },
  total_equity: { label: /^total equity\b/i, on: "bs" },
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

/** With no profit and loss line read at all: the statement of profit and loss printed within a few pages after the balance sheet, a page headed so that has a
 * revenue from operations row. */
function profitAndLossNear(pages: PdfPage[], bs: PdfPage | null): PdfPage | null {
  if (!bs) return null;
  for (const p of pages) {
    if (p.num <= bs.num || p.num > bs.num + 3) continue;
    const top = p.text.split("\n").slice(0, 15).join(" ");
    if (/statement of profit (?:and|&) loss|profit (?:and|&) loss account/i.test(top) && rowsOn(p, /^revenue from operations\b/i).length) return p;
  }
  return null;
}

/** The figures with low-confidence or missing lines read again from the statement page, as described above. Lines that cannot be read again are left as they were. */
export function repairFigures(pages: PdfPage[], figs: YearFigures | null | undefined): YearFigures | null {
  if (!figs) return null;
  const current: Figures = { ...figs.current }, prior: Figures = { ...(figs.prior ?? {}) };
  const bs = anchorPage(pages, figs, BS_ANCHORS), pl = anchorPage(pages, figs, PL_ANCHORS) ?? profitAndLossNear(pages, bs);
  for (const [k, spec] of Object.entries(RELABEL) as [NumericField, { label: RegExp; on: "pl" | "bs" }][]) {
    const h = figs.current[k];
    if (h && h.confidence !== "low" && !noteNumber(h)) continue;
    const page = spec.on === "pl" ? pl : bs;
    if (!page) continue;
    const order = yearOrderOrHeadings(page, figs);
    const row = order ? rowsOn(page, spec.label)[0] : undefined;
    const y = row && order ? yearsOf(row, order, page) : null;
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
    const ys = rows.map((r) => yearsOf(r, order!, bs)).filter((y): y is NonNullable<typeof y> => y != null && y.current >= 0);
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
      const ownY = own && own.cells.length >= 2 ? yearsOf(own, order, bs) : null;
      if (ownY) { c = ownY.current; pr = ownY.prior; n = 1; }
      else {
        for (const l of lines.slice(at + 1, at + 5)) {
          const r = parseRow(l);
          if (!r || !/micro|small|others|outstanding dues/i.test(bare(r.label))) break;
          const y = yearsOf(r, order, bs);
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
  // Total equity with no total line (the older Indian GAAP layout prints "Shareholders' Funds" with share capital and reserves and surplus under it and an unlabelled
  // subtotal): share capital and reserves (or other equity) on the balance-sheet page are added.
  const te = current.total_equity;
  if ((!te || te.confidence === "low") && bs) {
    const order = yearOrderOrHeadings(bs, figs);
    const cap = order ? rowsOn(bs, /^(?:equity )?share capital\b/i)[0] : undefined;
    const res = order ? rowsOn(bs, /^(?:reserves and surplus|other equity)\b/i)[0] : undefined;
    const yc = cap && order ? yearsOf(cap, order, bs) : null, yr = res && order ? yearsOf(res, order, bs) : null;
    if (yc && yr) {
      const src = `p.${bs.num} | Share capital + ${res!.label} | added`;
      const d = "share capital and reserves on the balance-sheet page added";
      current.total_equity = { value: Math.round((yc.current + yr.current) * 100) / 100, source: src, confidence: "medium", derived: d };
      if (figs.prior) prior.total_equity = { value: Math.round((yc.prior + yr.prior) * 100) / 100, source: src, confidence: "medium", derived: d };
    }
  }
  // Total assets printed with no label but "Total" (Jaypee Infratech FY17): the balance sheet's first two rows labelled just Total, taken only when they agree,
  // because the first is the assets and the second the equity and liabilities.
  const ta = current.total_assets;
  if ((!ta || ta.confidence === "low") && bs) {
    const order = yearOrderOrHeadings(bs, figs);
    const totals = order ? rowsOn(bs, /^total$/i).filter((r) => r.cells.length >= 2) : [];
    const y1 = totals[0] ? yearsOf(totals[0], order!, bs) : null, y2 = totals[1] ? yearsOf(totals[1], order!, bs) : null;
    if (y1 && y2 && y1.current > 0 && y1.current === y2.current && y1.prior === y2.prior) {
      const src = `p.${bs.num} | Total | ${totals[0].cells.map((c) => String(c.value)).join("  ")}`;
      const d = "the balance sheet's two Total rows, which agree";
      current.total_assets = { value: y1.current, source: src, confidence: "medium", derived: d };
      if (figs.prior) prior.total_assets = { value: y1.prior, source: src, confidence: "medium", derived: d };
    }
  }
  return { current, prior: figs.prior ? prior : null };
}

/** A line the statement reader was sure of that holds the note number rather than the figure: a whole number under 100 that is the first of three or more
 * numbers in the line it read ("Inventories  18  28,660.70  23,649.06" read as 18). */
function noteNumber(h: FieldHit): boolean {
  if (!Number.isInteger(h.value) || h.value <= 0 || h.value > 99) return false;
  const nums = (h.source.split("|")[2] ?? "").match(/\(?-?[\d,]+(?:\.\d+)?\)?/g) ?? [];
  return nums.length >= 3 && Number(nums[0]!.replace(/[(),]/g, "")) === h.value;
}

/** Whether the page's headings split each date into non-current and current columns. */
const SPLIT = /\bnon[\s-]*current\s+current\s+non[\s-]*current\s+current\b/i;
const SPLIT_PAGES = new WeakMap<PdfPage, boolean>();
function splitColumns(page: PdfPage): boolean {
  let v = SPLIT_PAGES.get(page);
  if (v == null) { v = SPLIT.test(page.text.replace(/\s+/g, " ")); SPLIT_PAGES.set(page, v); }
  return v;
}

/** How many different "as at" dates the page's column headings give. Three where a restated opening balance sheet is printed beside the two years. */
const DATE_COLUMNS = new WeakMap<PdfPage, number>();
function dateColumns(page: PdfPage): number {
  const known = DATE_COLUMNS.get(page);
  if (known != null) return known;
  const seen = new Set<string>();
  for (const m of page.text.replace(/\s+/g, " ").matchAll(/\bas at\s+((?:\d{1,2}\s?(?:st|nd|rd|th)?\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(?:\d{1,2},?\s*)?(?:19|20)\d\d)/gi)) {
    // "31st March, 2017" and "31st Mar., 2017" are one date: keyed by day, the month's first three letters and the year.
    const d = m[1].toLowerCase(), mon = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/.exec(d)?.[1] ?? "", yr = /(?:19|20)\d\d/.exec(d)?.[0] ?? "", day = /\b(\d{1,2})(?:st|nd|rd|th)?\b(?!\d)/.exec(d.replace(yr, ""))?.[1] ?? "";
    seen.add(`${day}${mon}${yr}`);
  }
  DATE_COLUMNS.set(page, seen.size);
  return seen.size;
}



export type FoundRows = { current: number; prior: number | null; page: number; rows: string[] };

/** The first page (in the window given) with rows whose label matches, those rows added, in the page's own year order. A page whose year order cannot be told
 * (no sure statement line on it, no month-and-year column headings) is passed over, so a figure is never put in the wrong year. */
export function findRows(pages: PdfPage[], figs: YearFigures, label: RegExp, window?: { from?: number; to?: number; absolute?: boolean }): FoundRows | null {
  for (const p of pages) {
    if (window?.from != null && p.num < window.from) continue;
    if (window?.to != null && p.num > window.to) continue;
    const rows = rowsOn(p, label).filter((r) => r.cells.length >= 2);
    if (!rows.length) continue;
    const order = yearOrderOrHeadings(p, figs);
    if (!order) continue;
    let c = 0, pr = 0;
    for (const r of rows) { const y = yearsOf(r, order, p)!; c += window?.absolute ? Math.abs(y.current) : y.current; pr += window?.absolute ? Math.abs(y.prior) : y.prior; }
    return { current: Math.round(c * 100) / 100, prior: Math.round(pr * 100) / 100, page: p.num, rows: rows.map((r) => r.text.slice(0, 140)) };
  }
  return null;
}

/** The notes that belong to the statements the reader chose: from the balance-sheet page to 120 pages after it (standalone and consolidated notes each follow
 * their own statements). The whole report when the balance sheet was not found. */
export function notesWindow(pages: PdfPage[], figs: YearFigures): { from?: number; to?: number } {
  const bs = statementPage(pages, figs, ["total_equity", "total_assets"]);
  return bs ? { from: bs.num, to: bs.num + 120 } : {};
}

/** A sentence anywhere in the report (spaces joined), first match. */
export function sentence(pages: PdfPage[], re: RegExp): { page: number; text: string } | null {
  for (const p of pages) {
    const flat = p.text.replace(/\s+/g, " ");
    const m = re.exec(flat);
    if (m) {
      const start = Math.max(0, flat.lastIndexOf(".", m.index) + 1);
      const end = flat.indexOf(".", m.index + m[0].length);
      return { page: p.num, text: flat.slice(start, end < 0 ? undefined : end + 1).trim().slice(0, 300) };
    }
  }
  return null;
}

/** Interest (borrowing costs) capitalised into assets or inventory this year: a row in the notes, else a sentence giving the amount. */
const CAPITALISED_ROW = /^(?:(?:less\s*:?\s*)?(?:interest|borrowing costs?|finance costs?)\s+(?:capitali[sz]ed|transferred to (?:inventor(?:y|ies)|capital work[\s-]*in[\s-]*progress|cwip|projects?))|(?:amount of )?borrowing costs? capitali[sz]ed)\b/i;
const CAPITALISED_TEXT = /(?:borrowing costs?|interest)\s+(?:of|amounting to)?\s*(?:rs\.?|inr|`|\u20b9)?\s*([\d,]+(?:\.\d+)?)\s*(?:crores?|lakhs?|millions?)?\s+(?:\([^)]{0,40}\)\s+)?(?:has|have)\s+been\s+capitali[sz]ed/i;
export function capitalisedInterest(pages: PdfPage[], figs: YearFigures): { amount: number; page: number; source: string } | null {
  const w = notesWindow(pages, figs);
  const r = findRows(pages, figs, CAPITALISED_ROW, { ...w, absolute: true });
  if (r && r.current > 0) return { amount: r.current, page: r.page, source: r.rows.join(" / ") };
  for (const p of pages) {
    if (w.from != null && (p.num < w.from || p.num > (w.to ?? Infinity))) continue;
    const m = CAPITALISED_TEXT.exec(p.text.replace(/\s+/g, " "));
    if (m) { const v = Number(m[1].replace(/,/g, "")); if (v > 0) return { amount: v, page: p.num, source: m[0].slice(0, 200) }; }
  }
  return null;
}
