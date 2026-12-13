// Sentinel - a retailer's store-level MIS: sales by store by month, with the store's area and, where given, its opening
// and closing dates and bills. Two layouts: one row per store and month (long), or one row per store with months
// across (wide). Columns are found by their headings. The MIS is the borrower's own report, not audited. See
// docs/doctypes/store_mis.md.

import { monthBounds } from "./facts";
import { parseAmount, parseDayCell, parseMonthCell, unitFactor } from "./sheet";
import { DocReadError, type DocRead, type DocType, type PeriodFact, type RawFile } from "./types";

export const STORE_MIS_VERSION = 1;
export const STORE_METRICS = ["store_sales", "store_area_sqft", "store_bills", "store_opened", "store_closed"];

type Cols = { store: number; name: number; city: number; state: number; month: number; sales: number; area: number; opened: number; closed: number; bills: number };
const norm = (c: string) => c.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function header(rows: string[][]): { row: number; cols: Cols; months: Map<number, { year: number; month: number }> } | null {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const cells = rows[r].map(norm);
    const find = (re: RegExp) => cells.findIndex((c) => re.test(c));
    const store = find(/^(store|outlet|branch|shop|site)( code| id| no| number)?$/);
    const name = find(/^(store|outlet|branch|shop|site)? ?name$|^location$/);
    const sales = find(/^(net |gross )?(sales|revenue|turnover)( value| amount| net| excl.*| incl.*)?$/);
    const month = find(/^(month|period|month year)$/);
    const months = new Map<number, { year: number; month: number }>();
    rows[r].forEach((c, i) => { const m = parseMonthCell(c); if (m) months.set(i, m); });
    const key = store >= 0 ? store : name;
    if (key < 0) continue;
    if ((sales >= 0 && month >= 0) || months.size >= 2) {
      return {
        row: r,
        months: sales >= 0 && month >= 0 ? new Map() : months,
        cols: {
          store: key, name: store >= 0 ? name : -1, city: find(/^(city|town)$/), state: find(/^state$/), month, sales,
          area: find(/area|sq ?ft|sqft|carpet|square feet/), opened: find(/open(ing|ed)? ?(date|month)?$|^launch|date of opening|doo/), closed: find(/clos(ing|ed|ure) ?(date|month)?$/), bills: find(/^(no of )?(bills|transactions|invoices|tickets)$/),
        },
      };
    }
  }
  return null;
}

const monthOf = (raw: string): { year: number; month: number } | null => {
  const d = parseDayCell(raw);
  if (d) return { year: Number(d.slice(0, 4)), month: Number(d.slice(5, 7)) };
  return parseMonthCell(raw);
};

export function readStoreRows(rows: string[][], filename: string): DocRead {
  void filename;
  const h = header(rows);
  if (!h) throw new DocReadError("This looks like a store MIS but no heading row with a store column and either a month and sales column, or months across, was found.");
  const unit = unitFactor(rows.slice(0, h.row + 1));
  const factor = unit?.factor ?? 1;
  const notes: string[] = [];
  if (!unit) notes.push("The MIS does not say its unit, so sales are read as rupees.");
  const facts: PeriodFact[] = [];
  const seen = new Map<string, number>(); // store|month -> row, to catch the same store and month twice
  const stores = new Set<string>();
  const areaOnly = new Map<string, { area: number; row: number }>();
  const dates: { store: string; metric: "store_opened" | "store_closed"; m: { year: number; month: number }; row: number }[] = [];
  const conf = unit ? "high" : "medium";
  const L = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)));
  const put = (m: { year: number; month: number }, metric: string, store: string, value: number | null, ref: string, u = "INR") =>
    facts.push({ ...monthBounds(m.year, m.month), grain: "month", metric, dimension_type: "store", dimension_key: store, value, unit: u, source_ref: ref, confidence: u === "INR" ? conf : "high" });
  const dupes: string[] = [];
  let skipped = 0;

  for (let r = h.row + 1; r < rows.length; r++) {
    const row = rows[r];
    const id = (row[h.cols.store] ?? "").trim();
    if (!id || /^(total|grand total|sub ?total)/i.test(id)) continue;
    const label = h.cols.name >= 0 && row[h.cols.name]?.trim() ? `${id} ${row[h.cols.name].trim()}` : id;
    const key = id.slice(0, 80);
    stores.add(key);
    const area = h.cols.area >= 0 ? parseAmount(row[h.cols.area]) : undefined;
    for (const [metric, col] of [["store_opened", h.cols.opened], ["store_closed", h.cols.closed]] as const) {
      const m = col >= 0 ? monthOf(row[col] ?? "") : null;
      if (m) dates.push({ store: key, metric, m, row: r + 1 });
    }
    if (h.months.size) {
      for (const [col, m] of h.months) {
        const v = parseAmount(row[col]);
        if (v === undefined) continue;
        put(m, "store_sales", key, v == null ? null : v * factor, `row ${r + 1}, column ${L(col)}: ${label}`);
      }
      if (typeof area === "number") areaOnly.set(key, { area, row: r + 1 });
      continue;
    }
    const m = monthOf(row[h.cols.month] ?? "");
    const v = parseAmount(row[h.cols.sales]);
    if (!m || v === undefined) { skipped++; continue; }
    const k = `${key}|${m.year}-${m.month}`;
    if (seen.has(k)) { dupes.push(`${label}, ${m.year}-${String(m.month).padStart(2, "0")} (rows ${seen.get(k)} and ${r + 1})`); continue; }
    seen.set(k, r + 1);
    put(m, "store_sales", key, v == null ? null : v * factor, `row ${r + 1}: ${label}`);
    if (typeof area === "number") put(m, "store_area_sqft", key, area, `row ${r + 1}, area`, "sqft");
    const bills = h.cols.bills >= 0 ? parseAmount(row[h.cols.bills]) : undefined;
    if (typeof bills === "number") put(m, "store_bills", key, bills, `row ${r + 1}, bills`, "count");
  }
  if (!facts.length) throw new DocReadError("The heading row was found but no store's sales could be read under it.");
  // Wide layout: the area column applies to every month on the sheet.
  if (h.months.size) for (const [key, a] of areaOnly) for (const m of h.months.values()) put(m, "store_area_sqft", key, a.area, `row ${a.row}, area`, "sqft");
  const seenDates = new Set<string>();
  for (const d of dates) {
    const k = `${d.store}|${d.metric}`;
    if (seenDates.has(k)) continue;
    seenDates.add(k);
    put(d.m, d.metric, d.store, 1, `row ${d.row}, ${d.metric === "store_opened" ? "opening" : "closing"} date`, "count");
  }
  if (dupes.length) notes.push(`The same store and month appear twice; the first row was kept: ${dupes.slice(0, 5).join("; ")}.`);
  if (skipped) notes.push(`${skipped} rows had a store but no readable month or sales and were left out.`);
  if (h.cols.area < 0) notes.push("No area column, so sales per sq ft cannot be worked out from this MIS.");
  const months = [...new Set(facts.filter((f) => f.metric === "store_sales").map((f) => f.period_start.slice(0, 7)))].sort();
  if (!months.length) throw new DocReadError("No store's sales month could be read.");
  return {
    doc_type: "store_mis",
    reader_version: STORE_MIS_VERSION,
    period_start: `${months[0]}-01`,
    period_end: monthBounds(Number(months.at(-1)!.slice(0, 4)), Number(months.at(-1)!.slice(5))).period_end,
    facts,
    findings: [],
    coverage: { periods: months, not_read: [] },
    notes,
    summary: { stores: stores.size, from: months[0], to: months.at(-1)!, layout: h.months.size ? "months across" : "one row per store and month", unit: unit?.label ?? "rupees (assumed)" },
  };
}

export function sniffStore(file: RawFile): number {
  if (!file.rows?.length) return 0;
  const h = header(file.rows);
  const text = file.rows.slice(0, 20).map((r) => r.join(" ")).join(" ").toLowerCase();
  const words = /store|outlet/.test(text) && /mis|store[- ]wise|store performance|sales by store/.test(text);
  if (h && (h.cols.area >= 0 || words)) return 0.85;
  if (h) return 0.6;
  return 0;
}

export const storeMisType: DocType = {
  id: "store_mis",
  label: "Store-level MIS (Excel or CSV, sales by store by month)",
  version: STORE_MIS_VERSION,
  accepts: ["xlsx", "csv"],
  sniff: sniffStore,
  read: (file) => {
    if (!file.rows?.length) throw new DocReadError("The store MIS has no rows to read.");
    return readStoreRows(file.rows, file.filename);
  },
  checks: [],
  exportMap: [{ table: "FactByStore", metrics: STORE_METRICS }],
};
