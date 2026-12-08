// Sentinel - the data workbook: the tidy tables as real Excel Tables (named, filterable, pivot-ready), so a pivot table, a Power Query or Power BI's
// "Get data from Excel" finds SentinelFacts and SentinelFindings by name. A "Read me" sheet says what each column means and how to load them.

import ExcelJS from "exceljs";
import { FACT_COLUMNS, FINDING_COLUMNS, type TidyFact, type TidyFinding } from "../tidy";

const INK_SOFT = "FF5C5850";
const BACKGROUND = "FFF7F3EB";

const GUIDE: [string, string][] = [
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
  addTable(workbook, "Findings", "SentinelFindings", FINDING_COLUMNS, opts.findings.map((f) => FINDING_COLUMNS.map((c) => f[c])), [22, 14, 14, 22, 28, 10, 70, 90, 8]);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
