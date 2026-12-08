// Sentinel - the data workbook: the tidy tables as real Excel Tables (named, filterable, pivot-ready), so a pivot table, a Power Query or Power BI's
// "Get data from Excel" finds SentinelFacts and SentinelFindings by name. A "Read me" sheet says what each column means and how to load them.

import ExcelJS from "exceljs";
import { FACT_COLUMNS, FINDING_COLUMNS, type TidyFact, type TidyFinding } from "../tidy";

const INK_SOFT = "FF5C5850";
const BACKGROUND = "FFF7F3EB";

const GUIDE: [string, string][] = [
  ["Cross-check", "Recomputes ten ratios from the reported lines with Excel formulas of their own and sets the result beside Sentinel's. Every row should say agrees; a row that says DIFFERS is a reason to look at the filing line, not to trust either number."],
  ["SentinelFacts", "One row per period and line. kind = reported for statement lines as filed, computed for ratios Sentinel worked out; the note column gives the formula."],
  ["SentinelFindings", "One row per finding from the auditor's report and the notes to the accounts: the page, the printed words, and the severity the reader gave. A finding is a reason to read the page, not a conclusion about the company."],
  ["value", "Amounts are in the unit in the unit column (as reported, not the screen's Display unit). Ratios that are shares are fractions: 0.15 is 15%. A blank means the filing did not give it or the ratio could not be worked out; it is never a zero."],
  ["Excel", "Insert > PivotTable, choose the table SentinelFacts. Put item in rows, period_label in columns, value in values."],
  ["Power BI", "Get data > Excel workbook > tick SentinelFacts and SentinelFindings > Load. Set period_end_date as a date; format value by unit."],
  ["SQL", "Use the .sql export for CREATE TABLE and INSERT statements that run on any engine, or load the .csv export."],
];

function addTable(workbook: ExcelJS.Workbook, sheetName: string, tableName: string, columns: readonly string[], rows: (string | number | null)[][], widths: number[]) {
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] });
  // A table needs at least one data row; an empty one is written as a single blank row so the table still exists and Power BI can load it.
  const body = rows.length ? rows : [columns.map(() => null)];
  sheet.addTable({ name: tableName, ref: "A1", headerRow: true, totalsRow: false, style: { theme: "TableStyleLight1", showRowStripes: true }, columns: columns.map((name) => ({ name, filterButton: true })), rows: body });
  sheet.columns.forEach((c, i) => { c.width = widths[i] ?? 14; });
  sheet.getRow(1).eachCell((cell) => { cell.font = { bold: true, color: { argb: INK_SOFT } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BACKGROUND } }; });
  return sheet;
}

// ---- Cross-check ------------------------------------------------------------------------------------------------------
// Ten ratios recomputed by Excel from the reported lines on the Facts sheet, beside the value Sentinel stored. The point is independent evidence: the formulas
// here are written separately from the code that made the number, so agreement means two routes reached the same figure, and a difference is findable.

type Term = { key: string; sign: 1 | -1 };
type Check = { key: string; label: string; num: Term[]; den: string; rule: "nonzero" | "positive" };
const T = (key: string, sign: 1 | -1 = 1): Term => ({ key, sign });
export const CROSS_CHECKS: Check[] = [
  { key: "ebitda_margin", label: "EBITDA margin", num: [T("ebitda")], den: "revenue_from_operations", rule: "nonzero" },
  { key: "pat_margin", label: "PAT margin", num: [T("profit_after_tax")], den: "revenue_from_operations", rule: "nonzero" },
  { key: "ebit_margin", label: "EBIT margin", num: [T("profit_before_tax"), T("finance_costs")], den: "revenue_from_operations", rule: "positive" },
  { key: "current_ratio", label: "Current ratio", num: [T("current_assets")], den: "current_liabilities", rule: "nonzero" },
  { key: "quick_ratio", label: "Quick ratio", num: [T("current_assets"), T("inventory", -1)], den: "current_liabilities", rule: "positive" },
  { key: "cash_ratio", label: "Cash ratio", num: [T("cash_and_equivalents")], den: "current_liabilities", rule: "positive" },
  { key: "debt_to_equity", label: "Debt to equity", num: [T("total_debt")], den: "total_equity", rule: "positive" },
  { key: "net_debt_to_equity", label: "Net debt to equity", num: [T("total_debt"), T("cash_and_equivalents", -1)], den: "total_equity", rule: "positive" },
  { key: "debt_to_assets", label: "Debt to assets", num: [T("total_debt")], den: "total_assets", rule: "positive" },
  { key: "interest_cover", label: "Interest cover", num: [T("profit_before_tax"), T("finance_costs")], den: "finance_costs", rule: "positive" },
];

/** The same calculation in TypeScript, so the file shows a result even where the spreadsheet program does not recalculate on opening. */
function recompute(c: Check, get: (key: string) => number | null): number | null {
  const parts = [...c.num.map((t) => t.key), c.den].map(get);
  if (parts.some((p) => p == null)) return null;
  const num = c.num.reduce((sum, t, i) => sum + t.sign * (parts[i] as number), 0);
  const den = parts[parts.length - 1] as number;
  if (c.rule === "positive" ? den <= 0 : den === 0) return null;
  return num / den;
}

const NOT_COMPUTED = "not computed (an input is missing)";

function addCrossCheck(workbook: ExcelJS.Workbook, facts: TidyFact[]) {
  const sheet = workbook.addWorksheet("Cross-check", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.addRow(["period_label", "basis", "ratio", "Sentinel value", "Recomputed in Excel", "difference", "result"]);
  sheet.getRow(1).eachCell((cell) => { cell.font = { bold: true, color: { argb: INK_SOFT } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BACKGROUND } }; });
  [14, 14, 24, 16, 20, 14, 36].forEach((w, i) => { sheet.getColumn(i + 1).width = w; });
  const last = Math.max(2, facts.length + 1);
  // Facts sheet columns: B basis, C period_label, G item_key, I value.
  const rng = (col: string) => `Facts!$${col}$2:$${col}$${last}`;
  const stored = new Map(facts.map((f) => [`${f.basis}|${f.period_label}|${f.item_key}`, f.value]));
  const periods = [...new Map(facts.map((f) => [`${f.basis}|${f.period_label}`, { basis: f.basis, period: f.period_label }])).values()];
  let r = 2;
  for (const p of periods) {
    const get = (key: string) => stored.get(`${p.basis}|${p.period}|${key}`) ?? null;
    for (const c of CROSS_CHECKS) {
      const sentinel = get(c.key);
      const ref = (key: string) => `SUMIFS(${rng("I")},${rng("B")},$B${r},${rng("C")},$A${r},${rng("G")},"${key}")`;
      const has = (key: string) => `COUNTIFS(${rng("B")},$B${r},${rng("C")},$A${r},${rng("G")},"${key}",${rng("I")},"<>")>0`;
      const inputs = [...c.num.map((t) => t.key), c.den];
      const numExpr = c.num.map((t, i) => `${i === 0 ? (t.sign === 1 ? "" : "-") : t.sign === 1 ? "+" : "-"}${ref(t.key)}`).join("");
      const cond = `AND(${inputs.map(has).join(",")},${ref(c.den)}${c.rule === "positive" ? ">0" : "<>0"})`;
      const mine = recompute(c, get);
      const row = sheet.getRow(r);
      row.getCell(1).value = p.period;
      row.getCell(2).value = p.basis;
      row.getCell(3).value = c.label;
      row.getCell(4).value = sentinel;
      row.getCell(5).value = { formula: `IF(${cond},(${numExpr})/${ref(c.den)},"")`, result: mine == null ? "" : mine };
      row.getCell(6).value = { formula: `IF(AND(ISNUMBER(D${r}),ISNUMBER(E${r})),D${r}-E${r},"")`, result: sentinel != null && mine != null ? sentinel - mine : "" };
      const verdict = sentinel == null && mine == null ? NOT_COMPUTED : sentinel == null || mine == null ? "DIFFERS: one side is blank" : Math.abs(sentinel - mine) < 1e-6 ? "agrees" : "DIFFERS";
      row.getCell(7).value = { formula: `IF(AND(D${r}="",E${r}=""),"${NOT_COMPUTED}",IF(OR(D${r}="",E${r}=""),"DIFFERS: one side is blank",IF(ABS(D${r}-E${r})<0.000001,"agrees","DIFFERS")))`, result: verdict };
      for (const col of [4, 5]) row.getCell(col).numFmt = "0.0000";
      r++;
    }
  }
  if (r === 2) sheet.addRow(["No statement rows to check."]);
}

export async function buildDataWorkbook(opts: { company: string; unitLabel: string; facts: TidyFact[]; findings: TidyFinding[] }): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Sentinel";
  workbook.created = new Date();

  const read = workbook.addWorksheet("Read me");
  read.getColumn(1).width = 20;
  read.getColumn(2).width = 110;
  read.addRow([`${opts.company}: Sentinel data`]).font = { bold: true, size: 14 };
  read.addRow([`Amounts in ${opts.unitLabel || "the unit named in each row"}. Built from the same stored statements as the screens.`]);
  read.addRow([]);
  for (const [k, v] of GUIDE) { const row = read.addRow([k, v]); row.getCell(1).font = { bold: true }; row.getCell(2).alignment = { wrapText: true, vertical: "top" }; }

  const factSheet = addTable(workbook, "Facts", "SentinelFacts", FACT_COLUMNS, opts.facts.map((f) => FACT_COLUMNS.map((c) => f[c])), [22, 14, 14, 16, 12, 18, 28, 36, 16, 12, 10, 60]);
  const valueCol = FACT_COLUMNS.indexOf("value") + 1;
  factSheet.getColumn(valueCol).numFmt = "#,##0.00##;[Red]-#,##0.00##";
  addCrossCheck(workbook, opts.facts);
  addTable(workbook, "Findings", "SentinelFindings", FINDING_COLUMNS, opts.findings.map((f) => FINDING_COLUMNS.map((c) => f[c])), [22, 14, 14, 22, 28, 10, 70, 90, 8]);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
