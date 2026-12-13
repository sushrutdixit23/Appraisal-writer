// Sentinel - the retail performance workbook. A Dashboard with headline figures and native Excel charts, then the sheets they
// draw from: Annual, Quarterly, Monthly GST and Books vs GST, with live formulas wherever a figure is arithmetic on figures
// beside it (margins, rent of sales, cover, growth, trailing twelve months), so an analyst can audit each one in the cell.
// Findings and a Read me close it. Amounts follow the display unit; a blank is a blank, never a zero.

import ExcelJS from "exceljs";
import type { DocFinding } from "../docs/types";
import { OFFICE_FONTS, OOXML } from "../exportBrand";
import type { GstYear } from "../performance/gstBridge";
import type { GstMonthly } from "../performance/monthly";
import type { RetailPerformance } from "../performance/retail";
import { addCharts, rangeRef, type ChartSpec } from "./charts";

export type PerformanceWorkbookInput = {
  company: string;
  unitLabel: string;
  /** Crore to the display unit. */
  fromCrore: (v: number) => number;
  retail: RetailPerformance;
  gst: GstMonthly | null;
  bridge: { years: GstYear[]; findings: DocFinding[] } | null;
  generatedOn: string; // ISO date
};

const OXFORD = `FF${OOXML.oxford}`;
const INK_SOFT = `FF${OOXML.inkSoft}`;
const FONT = OFFICE_FONTS.text;
const AMT = "#,##0.00";
const PCT = "0.0%";
const TIMES = '0.00"x"';

type Cell = ExcelJS.CellValue;
const blankIfNull = (v: number | null | undefined): Cell => (v == null || !Number.isFinite(v) ? null : v);
/** A formula with its cached result. When an input is missing there is nothing to work out, so the cell stays blank: a formula
 * that returned "" would chart as a zero. */
const f = (formula: string, result: number | null | undefined): Cell => (result == null || !Number.isFinite(result) ? null : ({ formula, result } as Cell));

function header(sheet: ExcelJS.Worksheet, names: string[], widths: number[]) {
  const row = sheet.getRow(1);
  names.forEach((n, i) => { row.getCell(i + 1).value = n; });
  row.height = 30;
  row.eachCell((c) => {
    c.font = { name: FONT, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: OXFORD } };
    c.alignment = { vertical: "middle", wrapText: true };
  });
  widths.forEach((w, i) => { sheet.getColumn(i + 1).width = w; });
  sheet.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: names.length } };
  sheet.properties.tabColor = { argb: OXFORD };
}

/** Months between two ISO dates' months, to check that neighbouring rows are the periods a formula assumes. */
const monthGap = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

const fmtCols = (sheet: ExcelJS.Worksheet, formats: Record<number, string>) => {
  for (const [col, fmt] of Object.entries(formats)) sheet.getColumn(Number(col)).numFmt = fmt;
};

export async function buildPerformanceWorkbook(input: PerformanceWorkbookInput): Promise<Buffer> {
  const { retail, gst, bridge, fromCrore: cr } = input;
  const amt = (v: number | null) => (v == null ? null : cr(v));
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sentinel";
  wb.created = new Date(`${input.generatedOn}T00:00:00Z`);
  const dash = wb.addWorksheet("Dashboard", { views: [{ showGridLines: false }] });
  const charts: ChartSpec[] = [];

  // ---- Annual ------------------------------------------------------------------------------------------------------
  const annual = wb.addWorksheet("Annual");
  header(annual, ["Year", "Period end", `Sales (${input.unitLabel})`, "Growth", `Cost of goods sold (${input.unitLabel})`, "Gross margin", `EBITDA (${input.unitLabel})`, "EBITDA margin", `Lease payments (${input.unitLabel})`, `EBITDA after rent (${input.unitLabel})`, "After-rent margin", "Rent of sales", `Finance costs (${input.unitLabel})`, "Fixed-charge cover", "Inventory days", "Payables days", "Stores", "Area (sq ft)", "Sales per sq ft (Rs a year)", "Same-store growth (printed)", "Lease payments from"],
    [10, 12, 14, 9, 14, 10, 13, 10, 14, 14, 10, 10, 13, 11, 10, 10, 8, 13, 13, 12, 40]);
  retail.annual.forEach((a, i) => {
    const r = i + 2;
    const p = r - 1;
    annual.getRow(r).values = [
      a.label,
      new Date(`${a.period_end}T00:00:00Z`),
      blankIfNull(amt(a.sales)),
      a.sales_yoy == null ? null : i === 0 || monthGap(retail.annual[i - 1].period_end, a.period_end) !== 12 ? a.sales_yoy : f(`IF(AND(ISNUMBER(C${r}),ISNUMBER(C${p}),C${p}>0),C${r}/C${p}-1,"")`, a.sales_yoy),
      blankIfNull(amt(a.cogs)),
      f(`IF(AND(ISNUMBER(C${r}),ISNUMBER(E${r}),C${r}<>0),(C${r}-E${r})/C${r},"")`, a.gross_margin),
      blankIfNull(amt(a.ebitda)),
      f(`IF(AND(ISNUMBER(G${r}),ISNUMBER(C${r}),C${r}<>0),G${r}/C${r},"")`, a.ebitda_margin),
      blankIfNull(amt(a.lease_payments)),
      f(`IF(AND(ISNUMBER(G${r}),ISNUMBER(I${r})),G${r}-I${r},"")`, amt(a.ebitda_after_rent)),
      f(`IF(AND(ISNUMBER(J${r}),ISNUMBER(C${r}),C${r}<>0),J${r}/C${r},"")`, a.ebitda_after_rent_margin),
      f(`IF(AND(ISNUMBER(I${r}),ISNUMBER(C${r}),C${r}<>0),I${r}/C${r},"")`, a.rent_pct_sales),
      blankIfNull(amt(a.finance_costs)),
      f(`IF(AND(ISNUMBER(G${r}),ISNUMBER(M${r}),ISNUMBER(I${r}),(M${r}+I${r})<>0),G${r}/(M${r}+I${r}),"")`, a.fixed_charge_cover),
      blankIfNull(a.inventory_days),
      blankIfNull(a.payables_days),
      blankIfNull(a.stores),
      blankIfNull(a.area_sqft),
      blankIfNull(a.sales_per_sqft),
      blankIfNull(a.sssg_printed),
      a.sources.lease_payments ?? null,
    ];
  });
  fmtCols(annual, { 2: "dd-mmm-yyyy", 3: AMT, 4: PCT, 5: AMT, 6: PCT, 7: AMT, 8: PCT, 9: AMT, 10: AMT, 11: PCT, 12: PCT, 13: AMT, 14: TIMES, 15: "0", 16: "0", 17: "#,##0", 18: "#,##0", 19: "#,##0", 20: PCT });
  const nA = retail.annual.length;
  if (nA) {
    const cats = { ref: rangeRef("Annual", "A", 2, nA + 1), labels: retail.annual.map((a) => a.label) };
    charts.push({ type: "column", title: `Sales by year (${input.unitLabel})`, categories: cats, series: [{ name: "Sales", ref: rangeRef("Annual", "C", 2, nA + 1), values: retail.annual.map((a) => amt(a.sales)) }], at: { col: 0, row: 12, cols: 7, rows: 16 }, numFmt: "#,##0" });
    charts.push({ type: "line", title: "Margins", categories: cats, numFmt: "0%", at: { col: 7, row: 12, cols: 7, rows: 16 }, series: [
      { name: "Gross margin", ref: rangeRef("Annual", "F", 2, nA + 1), values: retail.annual.map((a) => a.gross_margin) },
      { name: "EBITDA margin", ref: rangeRef("Annual", "H", 2, nA + 1), values: retail.annual.map((a) => a.ebitda_margin) },
      { name: "After rent", ref: rangeRef("Annual", "K", 2, nA + 1), values: retail.annual.map((a) => a.ebitda_after_rent_margin) },
    ] });
    charts.push({ type: "column", title: "Fixed-charge cover", categories: cats, numFmt: '0.0"x"', at: { col: 0, row: 29, cols: 7, rows: 16 }, series: [{ name: "Fixed-charge cover", ref: rangeRef("Annual", "N", 2, nA + 1), values: retail.annual.map((a) => a.fixed_charge_cover) }] });
    charts.push({ type: "column", title: "Lease payments as a share of sales", categories: cats, numFmt: "0%", at: { col: 7, row: 29, cols: 7, rows: 16 }, series: [{ name: "Rent of sales", ref: rangeRef("Annual", "L", 2, nA + 1), values: retail.annual.map((a) => a.rent_pct_sales), color: "A67C1F" }] });
  }

  // ---- Quarterly ---------------------------------------------------------------------------------------------------
  const quarterly = wb.addWorksheet("Quarterly");
  header(quarterly, ["Quarter", "Period end", `Sales (${input.unitLabel})`, "Same quarter last year", "EBITDA margin", `Profit after tax (${input.unitLabel})`, `Trailing four quarters (${input.unitLabel})`], [12, 12, 14, 12, 11, 14, 16]);
  retail.quarterly.forEach((q, i) => {
    const r = i + 2;
    quarterly.getRow(r).values = [q.label, new Date(`${q.period_end}T00:00:00Z`), blankIfNull(amt(q.sales)), blankIfNull(q.sales_yoy), blankIfNull(q.ebitda_margin), blankIfNull(amt(q.pat)), q.ttm_sales == null ? null : i < 3 || monthGap(retail.quarterly[i - 3].period_end, q.period_end) !== 9 ? amt(q.ttm_sales) : f(`IF(COUNT(C${r - 3}:C${r})=4,SUM(C${r - 3}:C${r}),"")`, amt(q.ttm_sales))];
  });
  fmtCols(quarterly, { 2: "dd-mmm-yyyy", 3: AMT, 4: PCT, 5: PCT, 6: AMT, 7: AMT });

  // ---- Monthly GST -------------------------------------------------------------------------------------------------
  const monthly = wb.addWorksheet("Monthly GST");
  const gstins = gst?.gstins.map((g) => g.gstin) ?? [];
  const gCols = gstins.map((_, i) => String.fromCharCode(73 + i)); // I, J, ... (up to 18 GSTINs before Z)
  header(monthly, ["Month", "Month start", `GST turnover (${input.unitLabel})`, "Same month last year", `Trailing 12 months (${input.unitLabel})`, `Year to date (${input.unitLabel})`, "Interest or late fee (Rs)", `Sales incl. tax (${input.unitLabel})`, ...gstins.map((g) => `${g} (${input.unitLabel})`)], [10, 12, 14, 12, 15, 14, 12, 14, ...gstins.map(() => 18)]);
  const rows = gst?.rows ?? [];
  const toUnit = (rupees: number | null) => (rupees == null ? null : cr(rupees / 1e7));
  rows.forEach((m, i) => {
    const r = i + 2;
    monthly.getRow(r).values = [
      m.label,
      new Date(`${m.month}-01T00:00:00Z`),
      blankIfNull(toUnit(m.turnover)),
      r >= 14 ? f(`IF(AND(ISNUMBER(C${r}),ISNUMBER(C${r - 12}),C${r - 12}>0),C${r}/C${r - 12}-1,"")`, m.same_month_ly) : null,
      r >= 13 ? f(`IF(COUNT(C${r - 11}:C${r})=12,SUM(C${r - 11}:C${r}),"")`, toUnit(m.ttm)) : null,
      blankIfNull(toUnit(m.ytd)),
      blankIfNull(m.interest_or_fee),
      blankIfNull(toUnit(m.sales_incl_tax)),
      ...gstins.map((g) => blankIfNull(toUnit(m.by_gstin[g] ?? null))),
    ];
  });
  fmtCols(monthly, { 2: "mmm-yyyy", 3: AMT, 4: PCT, 5: AMT, 6: AMT, 7: "#,##0", 8: AMT, ...Object.fromEntries(gCols.map((_, i) => [9 + i, AMT])) });
  if (rows.length) {
    const recent = rows.slice(-24);
    const from = rows.length - recent.length + 2;
    const to = rows.length + 1;
    const cats = { ref: rangeRef("Monthly GST", "A", from, to), labels: recent.map((m) => m.label) };
    charts.push({ type: "column", title: `GST turnover by month (${input.unitLabel})`, categories: cats, numFmt: "#,##0.0", at: { col: 0, row: 46, cols: 14, rows: 16 }, series: [{ name: "GST turnover", ref: rangeRef("Monthly GST", "C", from, to), values: recent.map((m) => toUnit(m.turnover)) }] });
    charts.push({ type: "line", title: `Trailing twelve months (${input.unitLabel})`, categories: cats, numFmt: "#,##0", at: { col: 0, row: 63, cols: 14, rows: 16 }, series: [{ name: "Trailing 12 months", ref: rangeRef("Monthly GST", "E", from, to), values: recent.map((m) => toUnit(m.ttm)) }] });
  }

  // ---- Books vs GST ------------------------------------------------------------------------------------------------
  const books = wb.addWorksheet("Books vs GST");
  header(books, ["Year", `Revenue from operations (${input.unitLabel})`, "Basis", `GST turnover, 12 months (${input.unitLabel})`, "Months on file", `Gap (${input.unitLabel})`, "Gap of books", "Months missing"], [10, 18, 12, 18, 10, 14, 10, 40]);
  (bridge?.years ?? []).forEach((y, i) => {
    const r = i + 2;
    books.getRow(r).values = [y.label, blankIfNull(toUnit(y.books_revenue)), y.basis, blankIfNull(toUnit(y.gst_turnover)), y.months_on_file, f(`IF(AND(ISNUMBER(B${r}),ISNUMBER(D${r})),B${r}-D${r},"")`, toUnit(y.gap)), f(`IF(AND(ISNUMBER(F${r}),ISNUMBER(B${r}),B${r}<>0),F${r}/B${r},"")`, y.gap_pct), y.missing.join(", ") || null];
  });
  fmtCols(books, { 2: AMT, 4: AMT, 6: AMT, 7: PCT });

  // ---- Findings ----------------------------------------------------------------------------------------------------
  const findings = [...retail.findings, ...(gst?.findings ?? []), ...(bridge?.findings ?? [])];
  const fs = wb.addWorksheet("Findings");
  header(fs, ["State", "Severity", "Finding", "Detail", "Threshold", "Source"], [10, 9, 50, 80, 36, 40]);
  findings.forEach((x, i) => {
    const row = fs.getRow(i + 2);
    row.values = [x.state === "finding" ? "Finding" : x.state === "clean" ? "Clear" : x.state === "not_read" ? "Not read" : "Not applicable", x.state === "finding" ? x.severity : null, x.title, x.detail, x.threshold_note ?? null, x.source_ref];
    row.alignment = { wrapText: true, vertical: "top" };
  });

  // ---- Read me -----------------------------------------------------------------------------------------------------
  const readme = wb.addWorksheet("Read me");
  readme.getColumn(1).width = 22;
  readme.getColumn(2).width = 110;
  const notes: [string, string][] = [
    ["Amounts", `In ${input.unitLabel}, except sales per sq ft and interest or late fee (rupees). Shares are fractions shown as percentages.`],
    ["Blanks", "A blank cell means the figure was not read or could not be worked out. It is never a zero. A trailing or year-to-date total is blank when any month in it is missing."],
    ["Formulas", "Growth, margins, rent of sales, after-rent figures, fixed-charge cover, trailing totals and the books-against-GST gap are live formulas on the cells beside them. Change an input and they follow. Where an input was not read, the worked-out cell is left blank rather than holding a formula."],
    ["Fixed-charge cover", "EBITDA / (finance costs + lease payments from the cash flow). Lease interest sits in both, so this reads slightly low on purpose."],
    ["Thresholds", "Every finding's threshold is a starting assumption, set before any real borrower file was read."],
    ["GST turnover", "GSTR-3B table 3.1 (a) + (b) + (c) + (e), taxable values, all GSTINs on file. The gap against books is shown whole until bridge items are named."],
    ["Charts", "The Dashboard charts read the ranges on the other sheets. Column charts start at zero."],
    ["Made", `${input.generatedOn} by Sentinel for ${input.company}. Draft for analyst review.`],
  ];
  notes.forEach(([k, v], i) => {
    const row = readme.getRow(i + 1);
    row.values = [k, v];
    row.getCell(1).font = { name: FONT, bold: true };
    row.getCell(2).alignment = { wrapText: true, vertical: "top" };
  });

  // ---- Dashboard ---------------------------------------------------------------------------------------------------
  dash.getColumn(1).width = 26;
  for (let c = 2; c <= 14; c++) dash.getColumn(c).width = 12;
  dash.getCell("A1").value = `${input.company}: retail performance`;
  dash.getCell("A1").font = { name: OFFICE_FONTS.display, size: 18, bold: true, color: { argb: OXFORD } };
  dash.getCell("A2").value = `Amounts in ${input.unitLabel}. Made ${input.generatedOn}. Every figure below is on the sheet it names.`;
  dash.getCell("A2").font = { name: FONT, color: { argb: INK_SOFT } };
  const last = retail.annual[nA - 1];
  const lastM = [...rows].reverse().find((m) => m.turnover != null);
  const tiles: [string, Cell, string][] = [];
  if (last) {
    const r = nA + 1;
    tiles.push([`Sales, ${last.label}`, f(`Annual!C${r}`, amt(last.sales)), AMT]);
    tiles.push(["Growth", f(`Annual!D${r}`, last.sales_yoy), PCT]);
    tiles.push(["EBITDA margin", f(`Annual!H${r}`, last.ebitda_margin), PCT]);
    tiles.push(["After-rent margin", f(`Annual!K${r}`, last.ebitda_after_rent_margin), PCT]);
    tiles.push(["Fixed-charge cover", f(`Annual!N${r}`, last.fixed_charge_cover), TIMES]);
  }
  if (lastM) {
    const r = rows.indexOf(lastM) + 2;
    tiles.push([`GST turnover, ${lastM.label}`, f(`'Monthly GST'!C${r}`, toUnit(lastM.turnover)), AMT]);
    tiles.push(["Trailing 12 months (GST)", f(`'Monthly GST'!E${r}`, toUnit(lastM.ttm)), AMT]);
  }
  tiles.forEach(([label, value, fmt], i) => {
    const row = dash.getRow(4 + i);
    row.getCell(1).value = label;
    row.getCell(1).font = { name: FONT, color: { argb: INK_SOFT } };
    row.getCell(2).value = value;
    row.getCell(2).numFmt = fmt;
    row.getCell(2).font = { name: FONT, bold: true, size: 12 };
  });
  const openFindings = findings.filter((x) => x.state === "finding");
  dash.getCell("D4").value = `${openFindings.length} finding${openFindings.length === 1 ? "" : "s"} (see Findings)`;
  dash.getCell("D4").font = { name: FONT, bold: true, color: { argb: openFindings.some((x) => x.severity === "high") ? `FF${OOXML.oxblood}` : INK_SOFT } };
  openFindings.slice(0, 5).forEach((x, i) => { dash.getCell(`D${5 + i}`).value = `${x.severity === "high" ? "High" : x.severity === "medium" ? "Medium" : "Note"}: ${x.title}`; });
  if (!charts.some((c) => c.series.some((x) => x.values.some((v) => v != null)))) dash.getCell("A12").value = "No figures on file to chart yet.";

  for (const sheet of wb.worksheets) {
    sheet.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } };
    sheet.headerFooter = { oddFooter: `&L&8${input.company}: retail performance&R&8Page &P of &N` };
  }
  // A chart with nothing to draw is left out, and so is a series with no figures (an empty line reads as a zero).
  const drawn = charts
    .map((c) => ({ ...c, series: c.series.filter((s) => s.values.some((v) => v != null && Number.isFinite(v))) }))
    .filter((c) => c.series.length);
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return addCharts(buffer, "Dashboard", drawn);
}
