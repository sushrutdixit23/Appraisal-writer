// Sentinel - the monthly stock statement a borrower sends its bank for drawing power: stock by kind, debtors (with
// ageing where given), creditors, the month's sales and purchases, and the drawing power, limit and outstanding.
// Banks use their own templates, so the reader goes by row labels, not by position. It reads one month ("Stock statement
// as on 31.10.2026") or several months side by side (month headings over the figures). The figures are the borrower's own,
// not audited; every finding says so. See docs/doctypes/stock_statement.md.

import { monthBounds } from "./facts";
import { monthInFilename, monthInText, parseAmount, parseMonthCell, rowLabel, unitFactor } from "./sheet";
import { DocReadError, type Confidence, type DocFinding, type DocRead, type DocType, type PeriodFact, type RawFile } from "./types";

export const STOCK_VERSION = 1;

type Rule = { metric: string | null; test: (l: string) => boolean };
const has = (re: RegExp) => (l: string) => re.test(l);
const debtor = /debtor|receivable|book debt/;
/** First rule that matches wins; a null metric means the row is part of the bank's own working (margins, paid stock) and is skipped. */
const RULES: Rule[] = [
  { metric: null, test: has(/margin|%|percent|cumulative|year to date|\bytd\b|previous month|last month/) },
  { metric: "dp_drawing_power", test: has(/drawing power|\bd\.?p\.?\b/) },
  { metric: "dp_limit", test: has(/sanction(ed)?\s*limit|limit\s*sanctioned|(cc|cash credit|working capital|fund based)\s*limit|^limit$/) },
  { metric: "receivables_over_90", test: (l) => debtor.test(l) && /(above|over|more than|beyond|exceeding|older than|>)\s*90|90\s*days?\s*(and|&)?\s*(above|over|more)|>\s*3\s*months|over\s*3\s*months/.test(l) },
  { metric: "receivables_upto_90", test: (l) => debtor.test(l) && /(up\s*to|upto|less than|within|below|not exceeding|<)\s*90|0\s*[-–to]+\s*90|<\s*3\s*months|up\s*to\s*3\s*months/.test(l) },
  { metric: "receivables_total", test: has(debtor) },
  { metric: "creditors_total", test: has(/creditors|payables/) },
  { metric: null, test: has(/paid[\s-]*(up\s*)?stock|net stock|net working|eligible|available for|chargeable|total current assets|total assets/) },
  { metric: "stock_raw_material", test: has(/raw material/) },
  { metric: "stock_wip", test: has(/work[\s-]*in[\s-]*(progress|process)|\bwip\b|semi[\s-]*finished/) },
  { metric: "stock_finished_goods", test: has(/finished goods/) },
  { metric: "stock_in_trade", test: has(/stock[\s-]*in[\s-]*trade|traded goods|trading goods|goods for resale|merchandise/) },
  { metric: "stock_stores_spares", test: has(/stores|spares|packing material|consumables/) },
  { metric: "stock_total", test: has(/(total|closing)\s+(stock|inventor)|^(stock|inventory|inventories)(\s+total)?$|^closing stock/) },
  { metric: "ss_sales", test: has(/^(gross |net |total )?sales|sales (during|for|in) the month|turnover/) },
  { metric: "ss_purchases", test: has(/purchases/) },
  { metric: "dp_outstanding", test: has(/outstanding|balance (in|of) (the )?(cc|cash credit|od|account)|utili[sz](ed|ation)|amount drawn/) },
];
const COMPONENTS = ["stock_raw_material", "stock_wip", "stock_finished_goods", "stock_in_trade", "stock_stores_spares"];
export const STOCK_METRICS = ["stock_total", ...COMPONENTS, "receivables_total", "receivables_upto_90", "receivables_over_90", "creditors_total", "ss_sales", "ss_purchases", "dp_drawing_power", "dp_limit", "dp_outstanding"];

const metricOf = (label: string): string | null | undefined => {
  const l = label.toLowerCase().replace(/[:.]+$/, "").replace(/^(less|add)\s*:?\s*/, "").replace(/\s+/g, " ").trim();
  if (!l) return undefined;
  for (const r of RULES) if (r.test(l)) return r.metric;
  return undefined;
};

type Cell = { value: number | null; row: number; col: number; label: string };
type Month = { key: string; year: number; month: number; col: number | null; cells: Map<string, Cell> };

const letter = (i: number) => String.fromCharCode(65 + i);
const colName = (c: number) => (c < 26 ? letter(c) : letter(Math.floor(c / 26) - 1) + letter(c % 26));

/** Months laid side by side: a heading row with at least two month cells. */
function monthColumns(rows: string[][]): { headerRow: number; cols: Map<number, { year: number; month: number }> } | null {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const cols = new Map<number, { year: number; month: number }>();
    rows[r].forEach((c, i) => { const m = parseMonthCell(c); if (m && i > 0) cols.set(i, m); });
    if (cols.size >= 2) return { headerRow: r, cols };
  }
  return null;
}

export function readStockRows(rows: string[][], filename: string): DocRead {
  const unit = unitFactor(rows);
  const factor = unit?.factor ?? 1;
  const notes: string[] = [];
  if (!unit) notes.push("The sheet does not say its unit, so the figures are read as rupees. Check one figure against the bank's copy.");
  const conf: Confidence = unit ? "high" : "medium";
  const months: Month[] = [];
  const across = monthColumns(rows);
  if (across) {
    for (const [col, m] of across.cols) months.push({ key: `${m.year}-${String(m.month).padStart(2, "0")}`, ...m, col, cells: new Map() });
  } else {
    const text = rows.slice(0, 25).map((r) => r.join(" ")).join(" \n ");
    const m = monthInText(text) ?? rows.slice(0, 25).flat().map(parseMonthCell).find((x) => x) ?? monthInFilename(filename);
    if (!m) throw new DocReadError("This looks like a stock statement but its month could not be read. Add a line such as 'Stock statement as on 31.10.2026' at the top, or month headings above the figures.");
    months.push({ key: `${m.year}-${String(m.month).padStart(2, "0")}`, ...m, col: null, cells: new Map() });
  }
  const firstMonthCol = across ? Math.min(...across.cols.keys()) : Infinity;
  const startRow = across ? across.headerRow + 1 : 0;
  const unread: string[] = [];
  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    const { label, firstValueCol } = across ? { label: row.slice(0, firstMonthCol).filter((c) => c.trim() && parseAmount(c) === undefined).join(" "), firstValueCol: -1 } : rowLabel(row);
    const metric = metricOf(label);
    if (metric === undefined) {
      if (label && row.some((c) => parseAmount(c) != null)) unread.push(label);
      continue;
    }
    if (metric === null) continue;
    for (const mo of months) {
      const col = mo.col ?? firstValueCol;
      if (col < 0) continue;
      const v = parseAmount(row[col]);
      if (v === undefined) continue;
      if (mo.cells.has(metric)) { notes.push(`${label} (row ${r + 1}) was read as ${metric.replace(/_/g, " ")} too; the first row was kept.`); continue; }
      mo.cells.set(metric, { value: v == null ? null : v * factor, row: r + 1, col, label });
    }
  }
  if (!months.some((m) => m.cells.size)) throw new DocReadError("This looks like a stock statement but none of its rows could be matched (stock, debtors, creditors, drawing power). Check that the labels are in the first columns.");

  const facts: PeriodFact[] = [];
  const findings: DocFinding[] = [];
  for (const mo of months.sort((a, b) => a.key.localeCompare(b.key))) {
    const b = monthBounds(mo.year, mo.month);
    const put = (metric: string, value: number | null, ref: string, confidence: Confidence = conf) => facts.push({ ...b, grain: "month", metric, dimension_type: "total", dimension_key: "", value, unit: "INR", source_ref: ref, confidence });
    const ref = (c: Cell) => `row ${c.row}, column ${colName(c.col)}: ${c.label}`;
    for (const [metric, c] of mo.cells) put(metric, c.value, ref(c));
    const parts = COMPONENTS.map((k) => mo.cells.get(k)).filter((c): c is Cell => !!c && c.value != null);
    const total = mo.cells.get("stock_total");
    const sum = parts.reduce((s, c) => s + (c.value as number), 0);
    if (!total && parts.length) put("stock_total", sum, `sum of ${parts.map((c) => `row ${c.row}`).join(", ")}`, "medium");
    if (total?.value != null && parts.length >= 2 && Math.abs(sum - total.value) > Math.max(1, Math.abs(total.value) * 0.01)) {
      findings.push({ id: `stock.components.${mo.key}`, state: "finding", severity: "medium", title: `${mo.key}: the kinds of stock do not add to the printed total`, detail: `The rows add to Rs ${Math.round(sum).toLocaleString("en-IN")}; the total row says Rs ${Math.round(total.value).toLocaleString("en-IN")}.`, source_ref: ref(total) });
    }
    const upto = mo.cells.get("receivables_upto_90"), over = mo.cells.get("receivables_over_90");
    if (!mo.cells.get("receivables_total") && upto?.value != null && over?.value != null) put("receivables_total", upto.value + over.value, `sum of rows ${upto.row} and ${over.row}`, "medium");
    const dp = mo.cells.get("dp_drawing_power"), out = mo.cells.get("dp_outstanding");
    if (dp?.value != null && out?.value != null) {
      const above = out.value > dp.value;
      findings.push({ id: `stock.dp_over.${mo.key}`, state: above ? "finding" : "clean", severity: "high", title: above ? `${mo.key}: outstanding above drawing power` : `${mo.key}: outstanding within drawing power`, detail: `Outstanding Rs ${Math.round(out.value).toLocaleString("en-IN")} against drawing power Rs ${Math.round(dp.value).toLocaleString("en-IN")}, as the borrower's statement gives them.`, source_ref: ref(out) });
    } else {
      findings.push({ id: `stock.dp_over.${mo.key}`, state: "not_read", severity: "info", title: `${mo.key}: drawing power against outstanding not read`, detail: "The statement does not give both the drawing power and the outstanding.", source_ref: null });
    }
  }
  if (unread.length) notes.push(`Rows not matched to any figure: ${[...new Set(unread)].slice(0, 12).join("; ")}.`);
  const keys = months.map((m) => m.key);
  return {
    doc_type: "stock_statement",
    reader_version: STOCK_VERSION,
    period_start: monthBounds(months[0].year, months[0].month).period_start,
    period_end: monthBounds(months.at(-1)!.year, months.at(-1)!.month).period_end,
    facts,
    findings,
    coverage: { periods: keys, not_read: [] },
    notes,
    summary: { months: keys.join(", "), unit: unit?.label ?? "rupees (assumed)", layout: across ? "months side by side" : "one month" },
  };
}

export function sniffStock(file: RawFile): number {
  if (!file.rows?.length) return 0;
  const text = file.rows.slice(0, 80).map((r) => r.join(" ")).join(" ").toLowerCase();
  const items = [/raw material/, /finished goods/, /stock[\s-]*in[\s-]*trade/, /work[\s-]*in[\s-]*progress/, /(sundry )?debtors|receivables/, /creditors/, /closing stock|total stock|inventor/].filter((re) => re.test(text)).length;
  const strong = /stock statement|drawing power|statement of stock|stock and book debts|stock & book debts/.test(text);
  if (strong && items >= 2) return 0.9;
  if (strong || items >= 3) return 0.6;
  return items >= 2 ? 0.35 : 0;
}

export const stockStatementType: DocType = {
  id: "stock_statement",
  label: "Stock statement for drawing power (Excel or CSV)",
  version: STOCK_VERSION,
  accepts: ["xlsx", "csv"],
  sniff: sniffStock,
  read: (file) => {
    if (!file.rows?.length) throw new DocReadError("The stock statement has no rows to read.");
    return readStockRows(file.rows, file.filename);
  },
  checks: [],
  exportMap: [{ table: "FactMonthly", metrics: STOCK_METRICS }],
};
