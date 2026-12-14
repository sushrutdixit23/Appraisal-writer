// Sentinel - CMA data workbook (Credit Monitoring Arrangement), the format a bank's credit officer works in.
//
// Indian banks assess working-capital limits on CMA data laid out as the RBI's forms: II operating statement,
// III analysis of the balance sheet, IV current assets and current liabilities, V computation of the maximum
// permissible bank finance (MPBF), VI funds flow. Sentinel cannot fill every line a bank's own template has
// (that template splits reserves, term-loan instalments, sundry creditors by kind and more), so this workbook
// carries every line the filed statements DO give, laid out in that order, and says plainly which lines are
// not split in the data.
//
// Two rules, the same ones the statements workbook keeps:
//   1. A figure the filing printed is written as a plain value, never a formula.
//   2. A figure Sentinel works out is a LIVE formula over those cells, with the result cached beside it, so the
//      banker can audit or change the arithmetic in Excel. When an input is missing the cell says "n/a" rather
//      than a formula that would quietly treat the blank as zero.
//
// Short-term bank borrowings are not a separate field in Sentinel's data, but MPBF depends on them (the other
// current liabilities exclude bank finance). Form V therefore has one yellow input row for them, starting at 0,
// and every MPBF line is a formula over it - type the sanctioned working-capital limit in and the sheet redoes
// the assessment.
//
// When the caller has a stock statement for a year-end month, that month's outstanding (the borrower's own figure) is put in the input as a
// starting point, with a note saying so; it stays yellow and can be overwritten.
//
// Also, when the route gives them: Form I lists the working capital and other limits from the facility terms entered in Sentinel, with a
// yellow proposed limit; a Projections sheet takes typed estimate and projected years, which every form and the Ratios sheet then carry in
// columns of their own beside the filed years; and a Ratios sheet gathers the ratios a credit officer reads, for filed and projected years.
//
// cmaFigures() does the same arithmetic in TypeScript so tests can check the cached results against it.

import ExcelJS from "exceljs";
import { evaluateOn, isAmountMetric, METRIC_INFO, TIGHT_HEADROOM, type CovenantRow } from "../covenants";
import type { FinancialStatement } from "../types";

export type CmaPeriod = {
  label: string;
  basis: string;
  values: Record<string, number | null>;
};

export type CmaExportData = {
  companyName: string;
  /** The unit of every amount, as a label ("Rs crore"). */
  currencyUnit: string;
  periods: CmaPeriod[];
  /** The caller's own covenants for the company. An amount limit (minimum net worth) must already be in `currencyUnit`. With any, a
   * Covenants sheet tests each one on every year, with live formulas over the forms. */
  covenants?: CovenantRow[];
  /** The facility terms in force, amounts in `currencyUnit`. With any, a Form I sheet lists them. */
  limits?: CmaLimit[];
  /** Labels of the estimate and projected years to add, such as "FY27 (estimate)". With any, a Projections sheet takes their figures. */
  projections?: string[];
  /** Where each filed year's bank borrowings figure came from, for the note on its input cell; null when it was not prefilled. */
  bankBorrowingsFrom?: (string | null)[];
};

export type CmaLimit = {
  facility: string;
  lender: string | null;
  kind: string;
  existing: number;
  margin_stock: number | null;
  margin_receivables: number | null;
  deduct_creditors: boolean;
  review_due_date: string | null;
  effective_from: string;
};

/** The next years after the last filed one: the first an estimate, the rest projected. "FY26" gives FY27, FY28, FY29; any other label
 * gives "Year 1" and so on. */
export function projectionLabels(lastLabel: string, count = 3): string[] {
  const m = /^FY(\d{2}|\d{4})$/.exec(lastLabel.trim());
  return Array.from({ length: count }, (_, i) => {
    const kind = i === 0 ? "estimate" : "projected";
    if (!m) return `Year ${i + 1} (${kind})`;
    const next = Number(m[1]) + i + 1;
    return `FY${m[1].length === 2 ? String(next % 100).padStart(2, "0") : next} (${kind})`;
  });
}

type V = Record<string, number | null>;
const n = (v: V, k: string): number | null => (v[k] == null || !Number.isFinite(v[k] as number) ? null : (v[k] as number));
type N = number | null;
const sub = (a: N, ...bs: N[]): N => (a == null || bs.some((b) => b == null) ? null : bs.reduce<number>((acc, b) => acc - (b as number), a));
const add = (...xs: N[]): N => (xs.some((x) => x == null) ? null : xs.reduce<number>((acc, x) => acc + (x as number), 0));
const ratio = (a: N, b: N): N => (a == null || b == null || b === 0 ? null : a / b);
const scale = (k: number, a: N): N => (a == null ? null : k * a);

/** The worked-out CMA lines for one period, with bank borrowings as given (0 when unknown). Null when an input is missing. */
export function cmaFigures(v: V, bankBorrowings = 0) {
  const rev = n(v, "revenue_from_operations"), cogs = n(v, "cost_of_goods_sold");
  const ta = n(v, "total_assets"), ca = n(v, "current_assets"), inv = n(v, "inventory"), rec = n(v, "trade_receivables"), cash = n(v, "cash_and_equivalents");
  const cl = n(v, "current_liabilities"), tp = n(v, "trade_payables"), tl = n(v, "total_liabilities"), te = n(v, "total_equity"), debt = n(v, "total_debt");
  const ebitda = n(v, "ebitda"), fin = n(v, "finance_costs"), pat = n(v, "profit_after_tax");
  const cfo = n(v, "cash_from_operations"), cfi = n(v, "cash_from_investing"), cff = n(v, "cash_from_financing");
  const days = (num: N, den: N) => scale(365, ratio(num, den));
  const ocl = sub(cl, bankBorrowings);
  const wcg = sub(ca, ocl);
  return {
    ebitdaMargin: ratio(ebitda, rev),
    patMargin: ratio(pat, rev),
    nonCurrentAssets: sub(ta, ca),
    nonCurrentLiabilities: sub(tl, cl),
    balanceDifference: sub(ta, add(tl, te)),
    otherCurrentAssets: sub(ca, inv, rec, cash),
    otherCurrentLiabilities: sub(cl, tp),
    inventoryDays: days(inv, cogs ?? rev),
    receivableDays: days(rec, rev),
    payableDays: days(tp, cogs ?? rev),
    daysBase: cogs != null ? "cost of goods sold" : "revenue",
    netWorkingCapital: sub(ca, cl),
    currentRatio: ratio(ca, cl),
    debtEquity: ratio(debt, te),
    tolTnw: ratio(tl, te),
    interestCover: ratio(ebitda, fin),
    ocl,
    workingCapitalGap: wcg,
    minNwcMethod2: scale(0.25, ca),
    mpbfMethod1: scale(0.75, wcg),
    mpbfMethod2: sub(wcg, scale(0.25, ca)),
    netCashFlow: add(cfo, cfi, cff),
  };
}

const INK = "FF1D1B16";
const INK_SOFT = "FF585245";
const OXFORD = "FF002147";
const PAPER = "FFF5F0E4";
const INPUT_FILL = "FFFFF2B3";
const NUM = "#,##0.00;[Red]-#,##0.00";
const PCT = "0.0%";
const X = '0.00"x"';
const DAYS = '0" days"';

function col(i: number): string {
  let s = "";
  let k = i;
  while (k > 0) { const r = (k - 1) % 26; s = String.fromCharCode(65 + r) + s; k = Math.floor((k - 1) / 26); }
  return s;
}

type Line =
  | { kind: "raw"; label: string; key: string; bold?: boolean }
  | { kind: "calc"; label: string; id: string; formula: (c: string, row: (id: string) => number) => string; result: (p: CmaPeriod, idx: number) => number | null; fmt?: string; bold?: boolean; needs: string[] }
  | { kind: "input"; label: string; id: string }
  | { kind: "note"; label: string };

/** One form as a sheet: a title, the unit, a column per period, then each line. Returns the sheet and the row of each raw key and line id. */
type Proj = { labels: string[]; ref: (key: string, j: number) => string };

function addForm(wb: ExcelJS.Workbook, name: string, title: string, data: CmaExportData, lines: Line[], inputs: Record<string, number[]>, proj: Proj, inputNotes: Record<string, (string | null)[]> = {}) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", xSplit: 1, ySplit: 4 }] });
  // Wide enough for the longest line label and the period headings ("FY26 (consolidated)"), so nothing is cut off on screen or in print.
  ws.getColumn(1).width = Math.min(90, Math.max(46, ...lines.filter((l) => l.kind !== "note").map((l) => l.label.length + 4)));
  data.periods.forEach((p, i) => { ws.getColumn(i + 2).width = Math.max(16, `${p.label} (${p.basis})`.length + 4); });
  proj.labels.forEach((l, j) => { ws.getColumn(data.periods.length + 2 + j).width = Math.max(16, l.length + 4); });
  ws.getCell("A1").value = `${data.companyName}: ${title}`;
  ws.getCell("A1").font = { bold: true, size: 13, color: { argb: OXFORD } };
  ws.getCell("A2").value = `Amounts in ${data.currencyUnit}. Plain figures are as filed; shaded figures are formulas Sentinel worked out.`;
  ws.getCell("A2").font = { italic: true, size: 9, color: { argb: INK_SOFT } };
  const head = ws.getRow(4);
  head.getCell(1).value = "Line";
  data.periods.forEach((p, i) => { head.getCell(i + 2).value = `${p.label} (${p.basis})`; });
  proj.labels.forEach((l, j) => { head.getCell(data.periods.length + 2 + j).value = l; });
  head.font = { bold: true, color: { argb: PAPER } };
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: OXFORD } }; c.alignment = { horizontal: "center" }; });
  head.getCell(1).alignment = { horizontal: "left" };

  // Every raw and input line gets a row number first, so a calc line can refer to rows written below it too.
  const rowOf: Record<string, number> = {};
  lines.forEach((l, i) => {
    if (l.kind === "raw") rowOf[l.key] = 5 + i;
    else if (l.kind === "calc" || l.kind === "input") rowOf[l.id] = 5 + i;
  });
  const row = (id: string) => {
    const r = rowOf[id];
    if (r == null) throw new Error(`CMA form "${name}" refers to an unknown line "${id}".`);
    return r;
  };

  lines.forEach((l, i) => {
    const r = ws.getRow(5 + i);
    r.getCell(1).value = l.label;
    r.getCell(1).font = { bold: "bold" in l && !!l.bold, italic: l.kind === "note", color: { argb: l.kind === "note" ? INK_SOFT : INK }, size: l.kind === "note" ? 9 : 11 };
    if (l.kind === "note") return;
    data.periods.forEach((p, pi) => {
      const c = r.getCell(pi + 2);
      const letter = col(pi + 2);
      if (l.kind === "raw") {
        const v = n(p.values, l.key);
        c.value = v == null ? "n/a" : v;
        c.numFmt = NUM;
        if (l.bold) c.font = { bold: true };
      } else if (l.kind === "input") {
        c.value = inputs[l.id]?.[pi] ?? 0;
        c.numFmt = NUM;
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT_FILL } };
        c.note = inputNotes[l.id]?.[pi] ?? "Type the figure here; every line below that uses it recalculates.";
      } else {
        const result = l.result(p, pi);
        const missing = l.needs.some((k) => n(p.values, k) == null);
        if (result == null || missing) {
          c.value = "n/a";
          c.font = { color: { argb: INK_SOFT } };
        } else {
          c.value = { formula: l.formula(letter, row), result };
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PAPER } };
          if (l.bold) c.font = { bold: true };
        }
        c.numFmt = l.fmt ?? NUM;
      }
      c.alignment = { horizontal: "right" };
    });
    // Estimate and projected years: a filed line reads the figure typed on the Projections sheet ("n/a" while it is blank), an input line
    // is yellow as for a filed year, and a worked-out line is a formula that gives "n/a" until every figure it needs is typed.
    proj.labels.forEach((_, j) => {
      const ci = data.periods.length + 2 + j;
      const c = r.getCell(ci);
      const letter = col(ci);
      if (l.kind === "raw") {
        const ref = proj.ref(l.key, j);
        c.value = { formula: `IF(ISBLANK(${ref}),"n/a",${ref})` };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PAPER } };
        if (l.bold) c.font = { bold: true };
      } else if (l.kind === "input") {
        c.value = inputs[l.id]?.[data.periods.length + j] ?? 0;
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT_FILL } };
        c.note = "Type the figure here; every line below that uses it recalculates.";
      } else {
        const cells = l.needs.map((k) => `${letter}${row(k)}`).join(",");
        c.value = { formula: `IF(COUNT(${cells})<${l.needs.length},"n/a",${l.formula(letter, row)})` };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PAPER } };
        if (l.bold) c.font = { bold: true };
      }
      c.numFmt = l.kind === "calc" ? l.fmt ?? NUM : NUM;
      c.alignment = { horizontal: "right" };
    });
  });
  return { ws, row };
}

/** Every statement field, with the label the forms give it, in the order of the Projections sheet. */
const FIELD_LABEL: Record<(typeof CMA_FIELDS)[number], string> = {
  revenue_from_operations: "Revenue from operations", other_income: "Other income", total_income: "Total income", cost_of_goods_sold: "Cost of goods sold",
  total_expenses: "Total expenses", ebitda: "Operating profit (EBITDA)", depreciation_amortisation: "Depreciation and amortisation", finance_costs: "Interest and finance costs",
  exceptional_items: "Exceptional items", profit_before_tax: "Profit before tax", tax_expense: "Tax", profit_after_tax: "Net profit after tax",
  total_assets: "Total assets", current_assets: "Current assets", cash_and_equivalents: "Cash and bank balances", trade_receivables: "Trade receivables", inventory: "Inventory",
  fixed_assets: "Net fixed assets", total_liabilities: "Total outside liabilities (excluding equity)", current_liabilities: "Current liabilities",
  trade_payables: "Trade payables (sundry creditors)", total_debt: "Total borrowings (short and long term)", total_equity: "Net worth (total equity)",
  cash_from_operations: "Net cash from operating activities", cash_from_investing: "Net cash from investing activities", cash_from_financing: "Net cash from financing activities",
  capex: "Capital expenditure",
};

/** The sheet where the estimate and projected years are typed: one row per field, the last filed year beside them for reference. */
function addProjectionSheet(wb: ExcelJS.Workbook, data: CmaExportData, labels: string[]): Proj {
  const ws = wb.addWorksheet("Projections", { views: [{ state: "frozen", xSplit: 1, ySplit: 4 }] });
  const last = data.periods[data.periods.length - 1];
  ws.getColumn(1).width = 50;
  ws.getColumn(2).width = Math.max(16, `${last.label} (${last.basis})`.length + 4);
  labels.forEach((l, j) => { ws.getColumn(3 + j).width = Math.max(18, l.length + 4); });
  ws.getCell("A1").value = `${data.companyName}: estimate and projected years`;
  ws.getCell("A1").font = { bold: true, size: 13, color: { argb: OXFORD } };
  ws.getCell("A2").value = `Type the borrower's estimates and projections in the yellow cells, in ${data.currencyUnit}. Every form and the Ratios sheet pick them up; a line stays n/a until the figures it needs are typed. The last filed year is beside them for reference.`;
  ws.getCell("A2").font = { italic: true, size: 9, color: { argb: INK_SOFT } };
  ws.getCell("A2").alignment = { wrapText: true, vertical: "top" };
  ws.getRow(2).height = 36;
  ws.mergeCells(2, 1, 2, labels.length + 2);
  const head = ws.getRow(4);
  head.getCell(1).value = "Line";
  head.getCell(2).value = `${last.label} (${last.basis}), filed`;
  labels.forEach((l, j) => { head.getCell(3 + j).value = l; });
  head.font = { bold: true, color: { argb: PAPER } };
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: OXFORD } }; c.alignment = { horizontal: "center" }; });
  CMA_FIELDS.forEach((k, i) => {
    const r = ws.getRow(5 + i);
    r.getCell(1).value = FIELD_LABEL[k];
    const v = n(last.values, k);
    r.getCell(2).value = v == null ? "n/a" : v;
    r.getCell(2).numFmt = NUM;
    r.getCell(2).font = { color: { argb: INK_SOFT } };
    labels.forEach((_, j) => {
      const c = r.getCell(3 + j);
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT_FILL } };
      c.numFmt = NUM;
    });
  });
  const rowOf = Object.fromEntries(CMA_FIELDS.map((k, i) => [k, 5 + i]));
  return { labels, ref: (key, j) => `Projections!${col(3 + j)}${rowOf[key]}` };
}

/** Form I: the limits from the facility terms entered in Sentinel, with a yellow proposed limit that starts at the existing one. */
function addLimitsSheet(wb: ExcelJS.Workbook, data: CmaExportData, limits: CmaLimit[]) {
  const ws = wb.addWorksheet("Form I Limits", { views: [{ state: "frozen", ySplit: 4 }] });
  const heads = ["Facility", "Lender", "Type", "Existing limit", "Proposed limit", "Margin on stock", "Margin on receivables", "Creditors deducted", "Review due", "Terms from"];
  [34, 24, 28, 16, 16, 14, 18, 16, 14, 14].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.getCell("A1").value = `${data.companyName}: Form I, particulars of existing and proposed limits`;
  ws.getCell("A1").font = { bold: true, size: 13, color: { argb: OXFORD } };
  ws.getCell("A2").value = `Amounts in ${data.currencyUnit}. The existing terms are the ones entered in Sentinel and in force today; type the proposed limit in the yellow column.`;
  ws.getCell("A2").font = { italic: true, size: 9, color: { argb: INK_SOFT } };
  const head = ws.getRow(4);
  heads.forEach((h, i) => { head.getCell(i + 1).value = h; });
  head.font = { bold: true, color: { argb: PAPER } };
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: OXFORD } }; });
  limits.forEach((l, i) => {
    const r = ws.getRow(5 + i);
    r.values = [l.facility, l.lender ?? "", l.kind, l.existing, l.existing, l.margin_stock ?? "n/a", l.margin_receivables ?? "n/a", l.deduct_creditors ? "Yes" : "No", l.review_due_date ?? "n/a", l.effective_from];
    r.getCell(4).numFmt = NUM;
    r.getCell(5).numFmt = NUM;
    r.getCell(5).fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT_FILL } };
    for (const c of [6, 7]) r.getCell(c).numFmt = "0%";
  });
  const t = ws.getRow(5 + limits.length);
  const last = 4 + limits.length;
  t.getCell(1).value = "Total";
  t.getCell(4).value = { formula: `SUM(D5:D${last})`, result: limits.reduce((a, l) => a + l.existing, 0) };
  t.getCell(5).value = { formula: `SUM(E5:E${last})`, result: limits.reduce((a, l) => a + l.existing, 0) };
  for (const c of [4, 5]) { t.getCell(c).numFmt = NUM; t.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: PAPER } }; }
  t.font = { bold: true };
  return ws;
}

type FormRefs = { sheet: string; row: (id: string) => number; keys: string[] };

/** The covenant figure as an Excel formula over the forms, in one period's column. The guards give "n/a" exactly where Sentinel's own test
 * (covenants.ts) gives no figure, so the cell and the tracker agree. */
function covenantFormula(metric: CovenantRow["metric"], r: (key: string) => string): string {
  switch (metric) {
    case "net_debt_ebitda": return `IF(${r("ebitda")}>0,(${r("total_debt")}-${r("cash_and_equivalents")})/${r("ebitda")},"n/a")`;
    case "debt_equity": return `IF(${r("total_equity")}>0,${r("total_debt")}/${r("total_equity")},"n/a")`;
    case "interest_cover": return `IF(${r("finance_costs")}>0,(${r("profit_before_tax")}+${r("finance_costs")})/${r("finance_costs")},"n/a")`;
    case "current_ratio": return `IF(${r("current_liabilities")}>0,${r("current_assets")}/${r("current_liabilities")},"n/a")`;
    case "tol_tnw": return `IF(${r("total_equity")}>0,${r("total_liabilities")}/${r("total_equity")},"n/a")`;
    case "min_net_worth": return r("total_equity");
  }
}

const STATUS_TEXT = { ok: "Within limit", tight: "Tight", breach: "Breach", unknown: "n/a" } as const;

/** Each covenant on three rows (the figure, the room left, the status), one column per year, with the limit as a yellow input. */
function addCovenantSheet(wb: ExcelJS.Workbook, data: CmaExportData, covenants: CovenantRow[], forms: FormRefs[]) {
  const ws = wb.addWorksheet("Covenants", { views: [{ state: "frozen", xSplit: 2, ySplit: 4 }] });
  ws.getColumn(1).width = 52;
  ws.getColumn(2).width = 14;
  data.periods.forEach((p, i) => { ws.getColumn(i + 3).width = Math.max(16, `${p.label} (${p.basis})`.length + 4); });
  ws.getCell("A1").value = `${data.companyName}: covenants tested on each year`;
  ws.getCell("A1").font = { bold: true, size: 13, color: { argb: OXFORD } };
  ws.getCell("A2").value = `The yellow limit is the one entered in Sentinel; change it and each year's status moves. Figures are worked from the forms on the other sheets, which hold the filed figures, so an agreement that defines its terms differently will read differently. Less than ${Math.round(TIGHT_HEADROOM * 100)}% of room reads as tight (a starting assumption). Net worth is total equity; intangibles are not deducted.`;
  ws.getCell("A2").font = { italic: true, size: 9, color: { argb: INK_SOFT } };
  ws.getCell("A2").alignment = { wrapText: true, vertical: "top" };
  ws.getRow(2).height = 48;
  ws.mergeCells(2, 1, 2, Math.max(4, data.periods.length + 2));
  const head = ws.getRow(4);
  head.getCell(1).value = "Covenant";
  head.getCell(2).value = "Limit";
  data.periods.forEach((p, i) => { head.getCell(i + 3).value = `${p.label} (${p.basis})`; });
  head.font = { bold: true, color: { argb: PAPER } };
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: OXFORD } }; });

  const refFor = (key: string, letter: string) => {
    const f = forms.find((x) => x.keys.includes(key));
    if (!f) throw new Error(`No CMA form carries "${key}".`);
    return `'${f.sheet}'!${letter}${f.row(key)}`;
  };
  const shade = (c: ExcelJS.Cell) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PAPER } }; };
  let r = 5;
  for (const cov of covenants) {
    const info = METRIC_INFO[cov.metric];
    const fmt = isAmountMetric(cov.metric) ? NUM : X;
    const vRow = r, hRow = r + 1, sRow = r + 2;
    ws.getCell(`A${vRow}`).value = `${cov.name}: ${info.label} (${cov.comparator === "max" ? "at most" : "at least"})`;
    ws.getCell(`A${vRow}`).font = { bold: true };
    ws.getCell(`A${hRow}`).value = cov.comparator === "max" ? "   Room left, as a share of the limit" : "   Room left, as a share of the figure";
    ws.getCell(`A${sRow}`).value = "   Status";
    const lim = ws.getCell(`B${vRow}`);
    lim.value = cov.limit_value;
    lim.numFmt = fmt;
    lim.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT_FILL } };
    lim.note = `${info.label} = ${info.formula}.`;
    const L = `$B$${vRow}`;
    data.periods.forEach((p, pi) => {
      const letter = col(pi + 3);
      const stmt = { ...p.values, period_label: p.label, basis: p.basis, period_type: "FY" } as unknown as FinancialStatement;
      const res = evaluateOn(cov, stmt, "2000-01-01");
      const v = ws.getCell(`${letter}${vRow}`), h = ws.getCell(`${letter}${hRow}`), st = ws.getCell(`${letter}${sRow}`);
      for (const c of [v, h, st]) c.alignment = { horizontal: "right" };
      if (res.value == null) {
        v.value = "n/a";
        h.value = "n/a";
        st.value = res.status === "breach" ? "Breach" : "n/a";
        st.note = res.reason;
        for (const c of [v, h]) c.font = { color: { argb: INK_SOFT } };
        return;
      }
      const cell = `${letter}${vRow}`;
      v.value = { formula: covenantFormula(cov.metric, (k) => refFor(k, col(pi + 2))), result: res.value };
      v.numFmt = fmt;
      shade(v);
      const room = cov.comparator === "max" ? `IF(${L}>0,(${L}-${cell})/${L},"n/a")` : `IF(${cell}>0,(${cell}-${L})/${cell},-1)`;
      h.value = { formula: `IF(ISNUMBER(${cell}),${room},"n/a")`, result: res.headroom ?? 0 };
      h.numFmt = PCT;
      shade(h);
      const breach = cov.comparator === "max" ? `${cell}>${L}` : `${cell}<${L}`;
      st.value = { formula: `IF(ISNUMBER(${cell}),IF(${breach},"Breach",IF(${letter}${hRow}<${TIGHT_HEADROOM},"Tight","Within limit")),"n/a")`, result: STATUS_TEXT[res.status] };
      shade(st);
    });
    r += 4;
  }
  return ws;
}


/** The ratios a credit officer reads, gathered from the forms for every filed and projected year, each a live link to the form line. */
function addRatioSheet(wb: ExcelJS.Workbook, data: CmaExportData, forms: FormRefs[], proj: Proj, F: (p: CmaPeriod, i: number) => ReturnType<typeof cmaFigures>) {
  type R = { label: string; sheet: string; id: string; fmt: string; value: (f: ReturnType<typeof cmaFigures>) => number | null };
  const lines: (R | { note: string })[] = [
    { note: "Profitability" },
    { label: "EBITDA margin", sheet: "Form II Operating", id: "ebitda_margin", fmt: PCT, value: (f) => f.ebitdaMargin },
    { label: "Net profit margin", sheet: "Form II Operating", id: "pat_margin", fmt: PCT, value: (f) => f.patMargin },
    { label: "Interest cover (EBITDA / finance costs)", sheet: "Form II Operating", id: "interest_cover", fmt: X, value: (f) => f.interestCover },
    { note: "Leverage" },
    { label: "Debt to equity", sheet: "Form III Balance sheet", id: "de", fmt: X, value: (f) => f.debtEquity },
    { label: "Total outside liabilities to net worth (TOL/TNW)", sheet: "Form III Balance sheet", id: "toltnw", fmt: X, value: (f) => f.tolTnw },
    { note: "Liquidity and working capital" },
    { label: "Current ratio", sheet: "Form V MPBF", id: "cr", fmt: X, value: (f) => f.currentRatio },
    { label: "Net working capital", sheet: "Form V MPBF", id: "nwc", fmt: NUM, value: (f) => f.netWorkingCapital },
    { label: "MPBF, method II", sheet: "Form V MPBF", id: "mpbf2", fmt: NUM, value: (f) => f.mpbfMethod2 },
    { label: "Inventory holding", sheet: "Form IV Current items", id: "inv_days", fmt: DAYS, value: (f) => f.inventoryDays },
    { label: "Receivables collection", sheet: "Form IV Current items", id: "rec_days", fmt: DAYS, value: (f) => f.receivableDays },
    { label: "Creditors payment", sheet: "Form IV Current items", id: "pay_days", fmt: DAYS, value: (f) => f.payableDays },
  ];
  const ws = wb.addWorksheet("Ratios", { views: [{ state: "frozen", xSplit: 1, ySplit: 4 }] });
  const heads = [...data.periods.map((p) => `${p.label} (${p.basis})`), ...proj.labels];
  ws.getColumn(1).width = 52;
  heads.forEach((h, i) => { ws.getColumn(i + 2).width = Math.max(16, h.length + 4); });
  ws.getCell("A1").value = `${data.companyName}: ratio analysis`;
  ws.getCell("A1").font = { bold: true, size: 13, color: { argb: OXFORD } };
  ws.getCell("A2").value = "Each figure links to its line on the forms, so it moves with any change there. Debt service cover needs the term loan instalments, which the filed data does not split out, so it is not here.";
  ws.getCell("A2").font = { italic: true, size: 9, color: { argb: INK_SOFT } };
  const head = ws.getRow(4);
  head.getCell(1).value = "Ratio";
  heads.forEach((h, i) => { head.getCell(i + 2).value = h; });
  head.font = { bold: true, color: { argb: PAPER } };
  head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: OXFORD } }; c.alignment = { horizontal: "center" }; });
  const shade = (c: ExcelJS.Cell) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PAPER } }; c.alignment = { horizontal: "right" }; };

  // Revenue growth first: worked here from Form II's revenue line, year on year.
  const two = forms.find((f) => f.sheet === "Form II Operating")!;
  const growth = ws.getRow(5);
  growth.getCell(1).value = "Revenue growth on the year before";
  heads.forEach((_, i) => {
    const c = growth.getCell(i + 2);
    shade(c);
    c.numFmt = PCT;
    if (i === 0) { c.value = "n/a"; return; }
    const cur = `'${two.sheet}'!${col(i + 2)}${two.row("revenue_from_operations")}`, prev = `'${two.sheet}'!${col(i + 1)}${two.row("revenue_from_operations")}`;
    const formula = `IF(AND(ISNUMBER(${cur}),ISNUMBER(${prev})),IF(${prev}=0,"n/a",${cur}/${prev}-1),"n/a")`;
    if (i < data.periods.length) {
      const a = n(data.periods[i].values, "revenue_from_operations"), b = n(data.periods[i - 1].values, "revenue_from_operations");
      const v = a == null || b == null || b === 0 ? null : a / b - 1;
      c.value = v == null ? "n/a" : { formula, result: v };
    } else c.value = { formula };
  });

  lines.forEach((l, k) => {
    const r = ws.getRow(6 + k);
    if ("note" in l) { r.getCell(1).value = l.note; r.getCell(1).font = { bold: true, color: { argb: OXFORD } }; return; }
    r.getCell(1).value = l.label;
    const form = forms.find((f) => f.sheet === l.sheet)!;
    heads.forEach((_, i) => {
      const c = r.getCell(i + 2);
      shade(c);
      c.numFmt = l.fmt;
      const formula = `'${form.sheet}'!${col(i + 2)}${form.row(l.id)}`;
      if (i < data.periods.length) {
        const v = l.value(F(data.periods[i], i));
        c.value = { formula, result: v == null ? "n/a" : v };
      } else c.value = { formula };
    });
  });
  return ws;
}

export async function buildCmaWorkbook(data: CmaExportData, bankBorrowings: number[] = []): Promise<Buffer> {
  if (data.periods.length === 0) throw new Error("There are no annual periods to put in a CMA workbook.");
  const bb = data.periods.map((_, i) => bankBorrowings[i] ?? 0);
  const F = (p: CmaPeriod, i: number) => cmaFigures(p.values, bb[i]);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sentinel";
  wb.created = new Date(0); // fixed, so the same data always gives the same file
  wb.calcProperties.fullCalcOnLoad = true; // Excel and LibreOffice recompute every formula when the file opens

  const readme = wb.addWorksheet("Read me");
  readme.getColumn(1).width = 110;
  [
    `${data.companyName}: CMA data from the filed statements`,
    "",
    "What this is: the lines of the RBI CMA forms that the company's filed annual statements give, one column per year, in the order a bank's credit officer reads them.",
    "Form II: operating statement. Form III: analysis of the balance sheet. Form IV: current assets and current liabilities, with holding periods.",
    "Form V: working capital gap and maximum permissible bank finance (Tandon committee methods I and II). Form VI: funds flow from the cash flow statement.",
    "",
    "Plain figures are exactly as filed. Shaded figures are live Excel formulas over them, so the arithmetic can be checked or changed.",
    '"n/a" means the filing data Sentinel holds does not have an input that line needs; no blank is ever treated as zero.',
    "",
    "Not in the filed data, so not in this workbook: projections, the split of reserves and surplus, term-loan instalments due within a year,",
    "and short-term bank borrowings as a separate line. Form V has a yellow input row for the bank borrowings: it starts at the borrower's year-end outstanding where a stock statement for that month is on file (the cell's note says so), otherwise at 0, and MPBF recalculates when you type the figure.",
    ...(data.limits?.length ? ["", "Form I: the limits from the facility terms entered in Sentinel and in force today. Type the proposed limits in the yellow column."] : []),
    ...(data.projections?.length ? ["", "Projections: type the estimate and projected years in the yellow cells there. Every form and the Ratios sheet carry them in columns of their own after the filed years; a line stays n/a until the figures it needs are typed. These are the borrower's figures, not Sentinel's."] : []),
    "",
    "Ratios: the ratios a credit officer reads, for every filed and projected year, each linked to its form line.",
    ...(data.covenants?.length ? ["", "Covenants: each covenant entered in Sentinel, tested on every year with live formulas over the forms; the yellow limit can be changed. Interest cover there is EBIT / finance costs, as Sentinel's covenant tracker tests it, not Form II's EBITDA / finance costs."] : []),
    "",
    `Amounts in ${data.currencyUnit}. Periods: ${data.periods.map((p) => `${p.label} (${p.basis})`).join(", ")}.`,
  ].forEach((t, i) => {
    const c = readme.getCell(`A${i + 1}`);
    c.value = t;
    c.alignment = { wrapText: true };
    if (i === 0) c.font = { bold: true, size: 13, color: { argb: OXFORD } };
  });

  if (data.limits?.length) addLimitsSheet(wb, data, data.limits);
  const proj: Proj = data.projections?.length ? addProjectionSheet(wb, data, data.projections) : { labels: [], ref: () => "" };
  const notes = { bank: data.periods.map((_, i) => data.bankBorrowingsFrom?.[i] ?? null) };

  const forms: FormRefs[] = [];
  const form = (sheet: string, title: string, lines: Line[], inputs: Record<string, number[]>) => {
    const made = addForm(wb, sheet, title, data, lines, inputs, proj, notes);
    forms.push({ sheet, row: made.row, keys: lines.flatMap((l) => (l.kind === "raw" ? [l.key] : [])) });
  };

  form("Form II Operating", "Form II, operating statement", [
    { kind: "raw", label: "Revenue from operations", key: "revenue_from_operations", bold: true },
    { kind: "raw", label: "Other income", key: "other_income" },
    { kind: "raw", label: "Total income", key: "total_income" },
    { kind: "raw", label: "Cost of goods sold", key: "cost_of_goods_sold" },
    { kind: "raw", label: "Total expenses", key: "total_expenses" },
    { kind: "raw", label: "Operating profit (EBITDA)", key: "ebitda", bold: true },
    { kind: "raw", label: "Depreciation and amortisation", key: "depreciation_amortisation" },
    { kind: "raw", label: "Interest and finance costs", key: "finance_costs" },
    { kind: "raw", label: "Exceptional items", key: "exceptional_items" },
    { kind: "raw", label: "Profit before tax", key: "profit_before_tax", bold: true },
    { kind: "raw", label: "Tax", key: "tax_expense" },
    { kind: "raw", label: "Net profit after tax", key: "profit_after_tax", bold: true },
    { kind: "calc", label: "EBITDA margin", id: "ebitda_margin", fmt: PCT, needs: ["ebitda", "revenue_from_operations"], formula: (c, r) => `IF(${c}${r("revenue_from_operations")}=0,"n/a",${c}${r("ebitda")}/${c}${r("revenue_from_operations")})`, result: (p, i) => F(p, i).ebitdaMargin },
    { kind: "calc", label: "Net profit margin", id: "pat_margin", fmt: PCT, needs: ["profit_after_tax", "revenue_from_operations"], formula: (c, r) => `IF(${c}${r("revenue_from_operations")}=0,"n/a",${c}${r("profit_after_tax")}/${c}${r("revenue_from_operations")})`, result: (p, i) => F(p, i).patMargin },
    { kind: "calc", label: "Interest cover (EBITDA / finance costs)", id: "interest_cover", fmt: X, needs: ["ebitda", "finance_costs"], formula: (c, r) => `IF(${c}${r("finance_costs")}=0,"n/a",${c}${r("ebitda")}/${c}${r("finance_costs")})`, result: (p, i) => F(p, i).interestCover },
  ], {});

  form("Form III Balance sheet", "Form III, analysis of the balance sheet", [
    { kind: "note", label: "Liabilities" },
    { kind: "raw", label: "Net worth (total equity)", key: "total_equity", bold: true },
    { kind: "raw", label: "Total borrowings (short and long term)", key: "total_debt" },
    { kind: "raw", label: "Current liabilities", key: "current_liabilities" },
    { kind: "raw", label: "Total outside liabilities (excluding equity)", key: "total_liabilities" },
    { kind: "calc", label: "Non-current liabilities", id: "ncl", needs: ["total_liabilities", "current_liabilities"], formula: (c, r) => `${c}${r("total_liabilities")}-${c}${r("current_liabilities")}`, result: (p, i) => F(p, i).nonCurrentLiabilities },
    { kind: "note", label: "Assets" },
    { kind: "raw", label: "Net fixed assets", key: "fixed_assets" },
    { kind: "raw", label: "Current assets", key: "current_assets" },
    { kind: "raw", label: "Total assets", key: "total_assets", bold: true },
    { kind: "calc", label: "Non-current assets", id: "nca", needs: ["total_assets", "current_assets"], formula: (c, r) => `${c}${r("total_assets")}-${c}${r("current_assets")}`, result: (p, i) => F(p, i).nonCurrentAssets },
    { kind: "note", label: "Checks and ratios" },
    { kind: "calc", label: "Balance check: assets less (liabilities + equity), should be 0", id: "balance", needs: ["total_assets", "total_liabilities", "total_equity"], formula: (c, r) => `${c}${r("total_assets")}-(${c}${r("total_liabilities")}+${c}${r("total_equity")})`, result: (p, i) => F(p, i).balanceDifference },
    { kind: "calc", label: "Debt to equity", id: "de", fmt: X, needs: ["total_debt", "total_equity"], formula: (c, r) => `IF(${c}${r("total_equity")}=0,"n/a",${c}${r("total_debt")}/${c}${r("total_equity")})`, result: (p, i) => F(p, i).debtEquity },
    { kind: "calc", label: "Total outside liabilities to net worth (TOL/TNW)", id: "toltnw", fmt: X, needs: ["total_liabilities", "total_equity"], formula: (c, r) => `IF(${c}${r("total_equity")}=0,"n/a",${c}${r("total_liabilities")}/${c}${r("total_equity")})`, result: (p, i) => F(p, i).tolTnw },
  ], {});

  form("Form IV Current items", "Form IV, current assets and current liabilities", [
    { kind: "note", label: "Current assets" },
    { kind: "raw", label: "Inventory", key: "inventory" },
    { kind: "raw", label: "Trade receivables", key: "trade_receivables" },
    { kind: "raw", label: "Cash and bank balances", key: "cash_and_equivalents" },
    { kind: "calc", label: "Other current assets (the rest)", id: "oca", needs: ["current_assets", "inventory", "trade_receivables", "cash_and_equivalents"], formula: (c, r) => `${c}${r("current_assets")}-${c}${r("inventory")}-${c}${r("trade_receivables")}-${c}${r("cash_and_equivalents")}`, result: (p, i) => F(p, i).otherCurrentAssets },
    { kind: "raw", label: "Total current assets", key: "current_assets", bold: true },
    { kind: "note", label: "Current liabilities" },
    { kind: "raw", label: "Trade payables (sundry creditors)", key: "trade_payables" },
    { kind: "calc", label: "Other current liabilities, including short-term borrowings", id: "ocl_all", needs: ["current_liabilities", "trade_payables"], formula: (c, r) => `${c}${r("current_liabilities")}-${c}${r("trade_payables")}`, result: (p, i) => F(p, i).otherCurrentLiabilities },
    { kind: "raw", label: "Total current liabilities", key: "current_liabilities", bold: true },
    { kind: "note", label: "Holding periods (365-day year; on cost of goods sold where filed, otherwise on revenue)" },
    { kind: "raw", label: "Revenue from operations", key: "revenue_from_operations" },
    { kind: "raw", label: "Cost of goods sold", key: "cost_of_goods_sold" },
    { kind: "calc", label: "Inventory holding", id: "inv_days", fmt: DAYS, needs: ["inventory", "revenue_from_operations"], formula: (c, r) => `${c}${r("inventory")}/IF(ISNUMBER(${c}${r("cost_of_goods_sold")}),${c}${r("cost_of_goods_sold")},${c}${r("revenue_from_operations")})*365`, result: (p, i) => F(p, i).inventoryDays },
    { kind: "calc", label: "Receivables collection", id: "rec_days", fmt: DAYS, needs: ["trade_receivables", "revenue_from_operations"], formula: (c, r) => `${c}${r("trade_receivables")}/${c}${r("revenue_from_operations")}*365`, result: (p, i) => F(p, i).receivableDays },
    { kind: "calc", label: "Creditors payment", id: "pay_days", fmt: DAYS, needs: ["trade_payables", "revenue_from_operations"], formula: (c, r) => `${c}${r("trade_payables")}/IF(ISNUMBER(${c}${r("cost_of_goods_sold")}),${c}${r("cost_of_goods_sold")},${c}${r("revenue_from_operations")})*365`, result: (p, i) => F(p, i).payableDays },
  ], {});

  form("Form V MPBF", "Form V, working capital gap and maximum permissible bank finance", [
    { kind: "raw", label: "1. Total current assets", key: "current_assets", bold: true },
    { kind: "raw", label: "2. Total current liabilities, as filed", key: "current_liabilities" },
    { kind: "input", label: "3. Less: short-term bank borrowings (type the figure)", id: "bank" },
    { kind: "calc", label: "4. Other current liabilities, excluding bank borrowings (2 - 3)", id: "ocl", needs: ["current_liabilities"], formula: (c, r) => `${c}${r("current_liabilities")}-${c}${r("bank")}`, result: (p, i) => F(p, i).ocl },
    { kind: "calc", label: "5. Working capital gap (1 - 4)", id: "wcg", bold: true, needs: ["current_assets", "current_liabilities"], formula: (c, r) => `${c}${r("current_assets")}-${c}${r("ocl")}`, result: (p, i) => F(p, i).workingCapitalGap },
    { kind: "calc", label: "6. Minimum stipulated net working capital, 25% of current assets (method II)", id: "min_nwc", needs: ["current_assets"], formula: (c, r) => `0.25*${c}${r("current_assets")}`, result: (p, i) => F(p, i).minNwcMethod2 },
    { kind: "calc", label: "7. Actual net working capital (1 - 2)", id: "nwc", needs: ["current_assets", "current_liabilities"], formula: (c, r) => `${c}${r("current_assets")}-${c}${r("current_liabilities")}`, result: (p, i) => F(p, i).netWorkingCapital },
    { kind: "calc", label: "8. MPBF, method I: 75% of the working capital gap", id: "mpbf1", needs: ["current_assets", "current_liabilities"], formula: (c, r) => `0.75*${c}${r("wcg")}`, result: (p, i) => F(p, i).mpbfMethod1 },
    { kind: "calc", label: "9. MPBF, method II: gap less 25% of current assets (5 - 6)", id: "mpbf2", bold: true, needs: ["current_assets", "current_liabilities"], formula: (c, r) => `${c}${r("wcg")}-${c}${r("min_nwc")}`, result: (p, i) => F(p, i).mpbfMethod2 },
    { kind: "calc", label: "10. Current ratio (1 / 2)", id: "cr", fmt: X, needs: ["current_assets", "current_liabilities"], formula: (c, r) => `IF(${c}${r("current_liabilities")}=0,"n/a",${c}${r("current_assets")}/${c}${r("current_liabilities")})`, result: (p, i) => F(p, i).currentRatio },
    { kind: "note", label: "A negative MPBF means the company's own long-term funds cover the gap: on these figures it needs no working-capital limit." },
  ], { bank: bb });

  form("Form VI Funds flow", "Form VI, funds flow from the cash flow statement", [
    { kind: "raw", label: "Net cash from operating activities", key: "cash_from_operations", bold: true },
    { kind: "raw", label: "Net cash from investing activities", key: "cash_from_investing" },
    { kind: "raw", label: "of which: capital expenditure", key: "capex" },
    { kind: "raw", label: "Net cash from financing activities", key: "cash_from_financing" },
    { kind: "calc", label: "Net change in cash", id: "net", bold: true, needs: ["cash_from_operations", "cash_from_investing", "cash_from_financing"], formula: (c, r) => `${c}${r("cash_from_operations")}+${c}${r("cash_from_investing")}+${c}${r("cash_from_financing")}`, result: (p, i) => F(p, i).netCashFlow },
  ], {});

  addRatioSheet(wb, data, forms, proj, F);
  if (data.covenants?.length) addCovenantSheet(wb, data, data.covenants, forms);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Every statement field the workbook reads; the route converts these to the display unit. */
export const CMA_FIELDS = [
  "revenue_from_operations", "other_income", "total_income", "cost_of_goods_sold", "total_expenses", "ebitda", "depreciation_amortisation",
  "finance_costs", "exceptional_items", "profit_before_tax", "tax_expense", "profit_after_tax",
  "total_assets", "current_assets", "cash_and_equivalents", "trade_receivables", "inventory", "fixed_assets",
  "total_liabilities", "current_liabilities", "trade_payables", "total_debt", "total_equity",
  "cash_from_operations", "cash_from_investing", "cash_from_financing", "capex",
] as const;
