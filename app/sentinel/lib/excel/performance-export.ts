// Sentinel - the retail performance workbook. A Dashboard with headline figures and native Excel charts, then the sheets they
// draw from: Annual, Quarterly, Monthly GST and Books vs GST, with live formulas wherever a figure is arithmetic on figures
// beside it (margins, rent of sales, cover, growth, trailing twelve months), so an analyst can audit each one in the cell.
// Stock and DP, Bank, GSTR-1, Buyers and states, Stores and Store ranking follow when those documents are on file. Findings and
// a Read me close it. Amounts follow the display unit; a blank is a blank, never a zero.

import ExcelJS from "exceljs";
import type { DocFinding } from "../docs/types";
import { OFFICE_FONTS, OOXML } from "../exportBrand";
import type { GstYear } from "../performance/gstBridge";
import type { GstMonthly } from "../performance/monthly";
import type { BankMonthly } from "../performance/bank";
import type { Gstr1Monthly, Ranked } from "../performance/gstr1";
import type { RetailPerformance } from "../performance/retail";
import type { StockMonthly } from "../performance/stock";
import type { StoreMis } from "../performance/stores";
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
  /** Document-based views; each is left out (no sheet, no chart) when null or missing. */
  stock?: StockMonthly | null;
  bank?: BankMonthly | null;
  gstr1?: Gstr1Monthly | null;
  stores?: StoreMis | null;
};

const OXFORD = `FF${OOXML.oxford}`;
const INK_SOFT = `FF${OOXML.inkSoft}`;
const FONT = OFFICE_FONTS.text;
const AMT = "#,##0.00";
const PCT = "0.0%";
const TIMES = '0.00"x"';
const INPUT_FILL = "FFFFF2B3";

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
  const stock = input.stock?.rows.length ? input.stock : null;
  const bank = input.bank?.rows.length ? input.bank : null;
  const gstr1 = input.gstr1?.rows.length ? input.gstr1 : null;
  const stores = input.stores?.years.length ? input.stores : null;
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

  // ---- Documents: stock statements, bank statements, GSTR-1, store MIS ---------------------------------------------
  // Each block is added only when its documents are on file. Its tiles and charts sit on the Dashboard below the ones above,
  // one band after another, so a missing block leaves no gap.
  const docTiles: [string, Cell, string][] = [];
  const docCharts: ChartSpec[] = [];
  const docNotes: [string, string][] = [];
  const half = (i: number) => ({ col: i % 2 === 0 ? 0 : 7, cols: 7 });
  const recentRows = <T,>(list: T[]) => { const recent = list.slice(-24); return { recent, from: list.length - recent.length + 2, to: list.length + 1 }; };

  if (stock) {
    const sh = wb.addWorksheet("Stock and DP");
    // With facility terms entered, columns U to AD work drawing power out in the cell: the yellow margins are the terms in force that month,
    // and changing one recalculates the working. Appended after T so the borrower's own columns, and the charts on them, keep their letters.
    const terms = stock.rows.some((m) => m.sanctioned_limit != null);
    const u = input.unitLabel;
    header(sh, ["Month", "Month start", `Stock (${u})`, `Raw material (${u})`, `Work in progress (${u})`, `Finished goods (${u})`, `Stock in trade (${u})`, `Receivables (${u})`, `Over 90 days (${u})`, "Over-90 share", `Creditors (${u})`, `Sales (${u})`, `Purchases (${u})`, "Stock days of sales", `Drawing power (${u})`, `Limit (${u})`, `Outstanding (${u})`, "Drawing power used", `Headroom (${u})`, `GST turnover (${u})`,
      ...(terms ? [`Debtors up to 90 days (${u})`, "Stock margin (terms)", "Debtors margin (terms; blank = not counted)", "Deduct creditors (1 yes, 0 no)", `Paid stock (${u})`, `Drawing power worked out (${u})`, `Working capital limit (${u})`, `Drawing power to use (${u})`, "Borrower's DP over working", `Outstanding over DP to use (${u})`] : [])],
      [10, 12, 13, 13, 13, 13, 13, 13, 13, 10, 13, 13, 13, 10, 14, 13, 14, 11, 13, 14, ...(terms ? [14, 11, 14, 12, 13, 15, 14, 14, 12, 15] : [])]);
    stock.rows.forEach((m, i) => {
      const r = i + 2;
      const head = m.drawing_power != null && m.outstanding != null ? toUnit(m.drawing_power - m.outstanding) : null;
      sh.getRow(r).values = [
        m.label, new Date(`${m.month}-01T00:00:00Z`),
        blankIfNull(toUnit(m.stock_total)), blankIfNull(toUnit(m.raw_material)), blankIfNull(toUnit(m.wip)), blankIfNull(toUnit(m.finished_goods)), blankIfNull(toUnit(m.stock_in_trade)),
        blankIfNull(toUnit(m.receivables)), blankIfNull(toUnit(m.receivables_over_90)),
        f(`IF(AND(ISNUMBER(I${r}),ISNUMBER(H${r}),H${r}>0),I${r}/H${r},"")`, m.over_90_share),
        blankIfNull(toUnit(m.creditors)), blankIfNull(toUnit(m.sales)), blankIfNull(toUnit(m.purchases)), blankIfNull(m.stock_days_of_sales),
        blankIfNull(toUnit(m.drawing_power)), blankIfNull(toUnit(m.limit)), blankIfNull(toUnit(m.outstanding)),
        f(`IF(AND(ISNUMBER(Q${r}),ISNUMBER(O${r}),O${r}>0),Q${r}/O${r},"")`, m.dp_used),
        f(`IF(AND(ISNUMBER(O${r}),ISNUMBER(Q${r})),O${r}-Q${r},"")`, head),
        blankIfNull(toUnit(m.gst_turnover)),
        ...(terms ? [
          blankIfNull(toUnit(m.receivables_upto_90)), blankIfNull(m.margin_stock), blankIfNull(m.margin_receivables), m.deduct_creditors == null ? null : m.deduct_creditors ? 1 : 0,
          f(`IF(AND(ISNUMBER(C${r}),OR(X${r}=0,ISNUMBER(K${r}))),MAX(0,C${r}-IF(X${r}=1,K${r},0)),"")`, toUnit(m.paid_stock)),
          f(`IF(AND(ISNUMBER(Y${r}),ISNUMBER(V${r}),OR(NOT(ISNUMBER(W${r})),ISNUMBER(U${r}))),Y${r}*(1-V${r})+IF(ISNUMBER(W${r}),U${r}*(1-W${r}),0),"")`, toUnit(m.dp_worked)),
          blankIfNull(toUnit(m.sanctioned_limit)),
          f(`IF(AND(ISNUMBER(Z${r}),ISNUMBER(AA${r})),MIN(Z${r},AA${r}),"")`, toUnit(m.dp_to_use)),
          f(`IF(AND(ISNUMBER(O${r}),ISNUMBER(Z${r}),Z${r}>0),O${r}/Z${r}-1,"")`, m.dp_gap),
          f(`IF(AND(ISNUMBER(Q${r}),ISNUMBER(AB${r})),Q${r}-AB${r},"")`, toUnit(m.over_dp_to_use)),
        ] : []),
      ];
      if (terms) {
        for (const c of ["V", "W"]) {
          const cell = sh.getCell(`${c}${r}`);
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT_FILL } };
          cell.dataValidation = { type: "decimal", operator: "between", allowBlank: true, formulae: [0, 0.9999], showErrorMessage: true, errorTitle: "Margin", error: "A margin is a share from 0 to just under 1, such as 0.25 for 25%." };
        }
        const x = sh.getCell(`X${r}`);
        x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INPUT_FILL } };
        x.dataValidation = { type: "list", allowBlank: true, formulae: ['"1,0"'], showErrorMessage: true, errorTitle: "Deduct creditors", error: "1 if the terms deduct creditors from stock, 0 if not." };
      }
    });
    fmtCols(sh, { 2: "mmm-yyyy", 3: AMT, 4: AMT, 5: AMT, 6: AMT, 7: AMT, 8: AMT, 9: AMT, 10: PCT, 11: AMT, 12: AMT, 13: AMT, 14: "0.0", 15: AMT, 16: AMT, 17: AMT, 18: PCT, 19: AMT, 20: AMT,
      ...(terms ? { 21: AMT, 22: PCT, 23: PCT, 24: "0", 25: AMT, 26: AMT, 27: AMT, 28: AMT, 29: PCT, 30: AMT } as Record<number, string> : {}) });
    const { recent, from, to } = recentRows(stock.rows);
    const cats = { ref: rangeRef("Stock and DP", "A", from, to), labels: recent.map((m) => m.label) };
    docCharts.push({ type: "line", title: `Drawing power and outstanding (${input.unitLabel})`, categories: cats, numFmt: "#,##0.00", at: { row: 0, rows: 16, ...half(0) }, series: [
      { name: "Drawing power", ref: rangeRef("Stock and DP", "O", from, to), values: recent.map((m) => toUnit(m.drawing_power)) },
      { name: "Limit", ref: rangeRef("Stock and DP", "P", from, to), values: recent.map((m) => toUnit(m.limit)), color: "A67C1F" },
      { name: "Outstanding", ref: rangeRef("Stock and DP", "Q", from, to), values: recent.map((m) => toUnit(m.outstanding)), color: OOXML.oxblood },
    ] });
    docCharts.push({ type: "line", title: "Drawing power used, and debtors over 90 days", categories: cats, numFmt: "0%", at: { row: 0, rows: 16, ...half(1) }, series: [
      { name: "Drawing power used", ref: rangeRef("Stock and DP", "R", from, to), values: recent.map((m) => m.dp_used) },
      { name: "Over-90 share", ref: rangeRef("Stock and DP", "J", from, to), values: recent.map((m) => m.over_90_share), color: "A67C1F" },
    ] });
    const lastDp = [...stock.rows].reverse().find((m) => m.dp_used != null);
    if (lastDp) {
      const r = stock.rows.indexOf(lastDp) + 2;
      docTiles.push([`Drawing power used, ${lastDp.label}`, f(`'Stock and DP'!R${r}`, lastDp.dp_used), PCT]);
      docTiles.push([`Headroom, ${lastDp.label}`, f(`'Stock and DP'!S${r}`, toUnit(lastDp.drawing_power! - lastDp.outstanding!)), AMT]);
    }
    docNotes.push(["Stock and DP", "From the borrower's stock statements, which are unaudited. Drawing power used = outstanding / drawing power; above 100% means the account is drawn beyond what the stock supports. Headroom = drawing power - outstanding. Stock days of sales = stock / the month's sales x days in the month."]);
    if (terms) docNotes.push(["Stock and DP: the working", "Columns U to AD work drawing power out from the facility terms entered in Sentinel (paid-stock method): paid stock = stock - creditors when the terms deduct them; drawing power = paid stock x (1 - stock margin) + debtors up to 90 days x (1 - debtors margin); drawing power to use = the lower of that and the working capital limit. The yellow cells are the terms in force that month; change one to see the effect. The sanction letter's terms win over these, and the borrower's own figure stays in column O."]);
  }

  if (bank) {
    const sh = wb.addWorksheet("Bank");
    header(sh, ["Month", "Month start", "Accounts", `Credits (${input.unitLabel})`, `From customers (${input.unitLabel})`, `From lenders (${input.unitLabel})`, `Own transfers in (${input.unitLabel})`, `Cash deposits (${input.unitLabel})`, `Debits (${input.unitLabel})`, `Cash withdrawals (${input.unitLabel})`, "Cash share of debits", `Closing balance (${input.unitLabel})`, "Returned, own", "Returned, customers'", "Part month", `GST sales incl. tax (${input.unitLabel})`, "Sales routing",
      `Peak drawn (${input.unitLabel})`, `Limit or DP, lower (${input.unitLabel})`, "Days above it", "Longest run above it", `Interest charged (${input.unitLabel})`, "Conduct status"],
      [10, 12, 9, 13, 14, 13, 13, 13, 13, 14, 11, 14, 9, 11, 8, 14, 10, 13, 14, 9, 10, 13, 12]);
    bank.rows.forEach((m, i) => {
      const r = i + 2;
      sh.getRow(r).values = [
        m.label, new Date(`${m.month}-01T00:00:00Z`), m.accounts.length,
        blankIfNull(toUnit(m.credits)), blankIfNull(toUnit(m.customer_credits)), blankIfNull(toUnit(m.lender_credits)), blankIfNull(toUnit(m.own_credits)), blankIfNull(toUnit(m.cash_deposits)),
        blankIfNull(toUnit(m.debits)), blankIfNull(toUnit(m.cash_withdrawals)),
        f(`IF(AND(ISNUMBER(J${r}),ISNUMBER(I${r}),I${r}>0),J${r}/I${r},"")`, m.cash_pct),
        blankIfNull(toUnit(m.closing_balance)), m.bounces_own, m.bounces_customer, m.part_month ? "Yes" : null,
        blankIfNull(toUnit(m.gst_sales_incl_tax)),
        // A part month is left blank: routing on part of a month against a whole month of GST sales would read low.
        f(`IF(AND(ISNUMBER(E${r}),ISNUMBER(P${r}),P${r}>0),E${r}/P${r},"")`, m.routing),
        blankIfNull(toUnit(m.peak_drawn)), blankIfNull(toUnit(m.conduct_line)), m.days_over_line, m.longest_over_line, blankIfNull(toUnit(m.interest_charged)), m.conduct_status,
      ];
    });
    fmtCols(sh, { 2: "mmm-yyyy", 3: "0", 4: AMT, 5: AMT, 6: AMT, 7: AMT, 8: AMT, 9: AMT, 10: AMT, 11: PCT, 12: AMT, 13: "0", 14: "0", 16: AMT, 17: PCT, 18: AMT, 19: AMT, 20: "0", 21: "0", 22: AMT });
    const { recent, from, to } = recentRows(bank.rows);
    const cats = { ref: rangeRef("Bank", "A", from, to), labels: recent.map((m) => m.label) };
    const n = docCharts.length;
    docCharts.push({ type: "column", title: `Receipts from customers against GST sales (${input.unitLabel})`, categories: cats, numFmt: "#,##0.00", at: { row: 0, rows: 16, ...half(n) }, series: [
      { name: "From customers", ref: rangeRef("Bank", "E", from, to), values: recent.map((m) => toUnit(m.customer_credits)) },
      { name: "GST sales incl. tax", ref: rangeRef("Bank", "P", from, to), values: recent.map((m) => toUnit(m.gst_sales_incl_tax)), color: "A67C1F" },
    ] });
    docCharts.push({ type: "line", title: "Sales routing and cash share of debits", categories: cats, numFmt: "0%", at: { row: 0, rows: 16, ...half(n + 1) }, series: [
      { name: "Sales routing", ref: rangeRef("Bank", "Q", from, to), values: recent.map((m) => m.routing) },
      { name: "Cash share of debits", ref: rangeRef("Bank", "K", from, to), values: recent.map((m) => m.cash_pct), color: OOXML.oxblood },
    ] });
    const lastYear = bank.years.at(-1);
    const routed = bank.rows.filter((m) => m.routing != null && m.gst_sales_incl_tax != null && m.customer_credits != null);
    if (routed.length) {
      const cust = routed.reduce((a, m) => a + m.customer_credits!, 0), sales = routed.reduce((a, m) => a + m.gst_sales_incl_tax!, 0);
      docTiles.push([`Sales routing, ${routed.length} whole month${routed.length === 1 ? "" : "s"}`, sales > 0 ? cust / sales : null, PCT]);
    }
    if (lastYear?.cash_pct != null) docTiles.push([`Cash share of debits, ${lastYear.label}`, lastYear.cash_pct, PCT]);
    docNotes.push(["Bank", "From the bank statements on file, all accounts added together. Sales routing = receipts from customers / GST sales including tax, for whole months only; it sees only the accounts on file, so a low figure may mean another account rather than missing sales. Cash share = cash withdrawals / debits. Conduct columns: the accounts that run in debit, added together, day by day against the lower of the working capital limits and drawing power from the previous month's stock statement; days above it run as RBI's IRACP directions para 31 counts them, SMA-1 from 30 and SMA-2 from 60 (stressed assets directions para 15), out of order at 90, or after 90 days with no credits or with credits short of the interest charged (IRACP para 5(7)). Read from the statements on file, not the bank's own day-end run."]);
  }

  if (gstr1) {
    const sh = wb.addWorksheet("GSTR-1");
    header(sh, ["Month", "Month start", "GSTINs", `B2B (${input.unitLabel})`, `B2C (${input.unitLabel})`, `Exports (${input.unitLabel})`, `Credit notes (${input.unitLabel})`, `Debit notes (${input.unitLabel})`, `Domestic, net (${input.unitLabel})`, "B2C share", `GSTR-3B taxable (${input.unitLabel})`, "GSTR-1 against GSTR-3B", `Amended later, revised value (${input.unitLabel})`, "Invoices or notes amended later", "Amended share of sales"],
      [10, 12, 9, 13, 13, 13, 13, 13, 14, 10, 15, 12, 16, 12, 12]);
    gstr1.rows.forEach((m, i) => {
      const r = i + 2;
      sh.getRow(r).values = [
        m.label, new Date(`${m.month}-01T00:00:00Z`), m.gstins.length,
        toUnit(m.b2b), toUnit(m.b2c), toUnit(m.exports), toUnit(m.credit_notes), toUnit(m.debit_notes),
        f(`D${r}+E${r}-G${r}+H${r}`, toUnit(m.domestic_net)),
        f(`IF(D${r}+E${r}>0,E${r}/(D${r}+E${r}),"")`, m.b2c_share),
        blankIfNull(toUnit(m.gstr3b_taxable)),
        // Only GSTINs with both returns that month are compared, so this is not simply column I over column K.
        blankIfNull(m.vs_3b),
        blankIfNull(toUnit(m.amended_later)), m.amended_later == null ? "" : m.amended_count,
        // Each amendment counts positive in the share, so credit-note amendments do not cancel sales ones; not M over D+E+F.
        blankIfNull(m.amended_share),
      ];
    });
    fmtCols(sh, { 2: "mmm-yyyy", 3: "0", 4: AMT, 5: AMT, 6: AMT, 7: AMT, 8: AMT, 9: AMT, 10: PCT, 11: AMT, 12: PCT, 13: AMT, 14: "0", 15: PCT });
    const { recent, from, to } = recentRows(gstr1.rows);
    const cats = { ref: rangeRef("GSTR-1", "A", from, to), labels: recent.map((m) => m.label) };
    const n = docCharts.length;
    docCharts.push({ type: "column", title: `GSTR-1 sales by kind (${input.unitLabel})`, categories: cats, numFmt: "#,##0.00", at: { row: 0, rows: 16, ...half(n) }, series: [
      { name: "B2B", ref: rangeRef("GSTR-1", "D", from, to), values: recent.map((m) => toUnit(m.b2b)) },
      { name: "B2C", ref: rangeRef("GSTR-1", "E", from, to), values: recent.map((m) => toUnit(m.b2c)), color: "A67C1F" },
      { name: "Exports", ref: rangeRef("GSTR-1", "F", from, to), values: recent.map((m) => toUnit(m.exports)), color: OOXML.oxblood },
    ] });

    // Buyers and states: one row per year, kind and name, latest year first, so each year's top buyers are one block.
    const rk = wb.addWorksheet("Buyers and states");
    header(rk, ["Year", "Kind", "Rank", "Name", "Key", `Taxable value (${input.unitLabel})`, "Share of the year's sales"], [10, 9, 7, 40, 18, 15, 12]);
    const TOP = 20;
    let r = 2;
    let topBlock: { from: number; to: number; list: Ranked[]; label: string } | null = null;
    const yearsDesc = [...gstr1.years].reverse();
    for (const y of yearsDesc) {
      for (const [kind, list] of [["Buyer", y.buyers.slice(0, TOP)], ["State", y.states], ["HSN", y.hsn.slice(0, TOP)]] as [string, Ranked[]][]) {
        if (kind === "Buyer" && !topBlock && list.length) topBlock = { from: r, to: r + Math.min(list.length, 10) - 1, list: list.slice(0, 10), label: y.label };
        list.forEach((x, i) => { rk.getRow(r++).values = [y.label, kind, i + 1, x.label, x.key, toUnit(x.value), blankIfNull(x.share)]; });
      }
    }
    fmtCols(rk, { 3: "0", 6: AMT, 7: PCT });
    if (topBlock) {
      docCharts.push({ type: "column", title: `Top buyers, ${topBlock.label} (${input.unitLabel})`, categories: { ref: rangeRef("Buyers and states", "D", topBlock.from, topBlock.to), labels: topBlock.list.map((x) => x.label) }, numFmt: "#,##0.00", at: { row: 0, rows: 16, ...half(n + 1) }, series: [
        { name: "Taxable value", ref: rangeRef("Buyers and states", "F", topBlock.from, topBlock.to), values: topBlock.list.map((x) => toUnit(x.value)) },
      ] });
    }
    const ly = gstr1.years.at(-1);
    if (ly) {
      docTiles.push([`Top 10 buyers' share, ${ly.label}`, blankIfNull(ly.top10_share), PCT]);
      docTiles.push([`B2C share, ${ly.label}`, blankIfNull(ly.b2c_share), PCT]);
    }
    docNotes.push(["GSTR-1", "Sales the borrower declared by kind (B2B, B2C, exports), with credit and debit notes. Domestic, net = B2B + B2C - credit notes + debit notes. GSTR-1 against GSTR-3B compares only GSTINs and months with both returns on file. Amended later is the revised taxable value of the month's invoices and notes that later returns amended (credit notes negative); the return gives no original value, so the month itself is shown as first filed. Blank means no return on file was read for amendments. Buyers and states lists each year's top 20 buyers and HSN lines and every state, latest year first; a share is of that year's net sales including exports."]);
  }

  if (stores) {
    const sh = wb.addWorksheet("Stores");
    header(sh, ["Year", "Months on file", "Whole year", `Sales (${input.unitLabel})`, "Stores at year end", "Area at year end (sq ft)", "Sales per sq ft (Rs a year)", "Like-for-like stores", `Like-for-like sales (${input.unitLabel})`, `Same stores, year before (${input.unitLabel})`, "Same-store growth", `Growth (${input.unitLabel})`, "New stores' share of growth", `Audited revenue (${input.unitLabel})`, "MIS against audited", "Audited basis"],
      [10, 9, 8, 14, 9, 13, 13, 10, 15, 15, 11, 13, 12, 15, 11, 14]);
    stores.years.forEach((y, i) => {
      const r = i + 2;
      sh.getRow(r).values = [
        y.label, y.months, y.complete ? "Yes" : "No", toUnit(y.sales), y.stores_end, blankIfNull(y.area_end), blankIfNull(y.per_sqft), y.lfl_stores,
        blankIfNull(toUnit(y.lfl_sales)), blankIfNull(toUnit(y.lfl_prior)),
        f(`IF(AND(ISNUMBER(I${r}),ISNUMBER(J${r}),J${r}>0),I${r}/J${r}-1,"")`, y.sssg),
        blankIfNull(toUnit(y.growth)),
        f(`IF(AND(ISNUMBER(L${r}),L${r}>0,ISNUMBER(I${r}),ISNUMBER(J${r})),(L${r}-(I${r}-J${r}))/L${r},"")`, y.new_store_share_of_growth),
        blankIfNull(toUnit(y.audited_revenue)),
        f(`IF(AND(ISNUMBER(D${r}),ISNUMBER(N${r}),N${r}>0),D${r}/N${r}-1,"")`, y.vs_audited),
        y.basis,
      ];
    });
    fmtCols(sh, { 2: "0", 4: AMT, 5: "#,##0", 6: "#,##0", 7: "#,##0", 8: "0", 9: AMT, 10: AMT, 11: PCT, 12: AMT, 13: PCT, 14: AMT, 15: PCT });

    const rk = wb.addWorksheet("Store ranking");
    header(rk, ["Year", "Rank", "Store", `Sales (${input.unitLabel})`, `Year before (${input.unitLabel})`, "Growth (like-for-like only)", "Area (sq ft)", "Sales per sq ft (Rs a year)", "Like-for-like", "Share of the year's sales"], [10, 7, 30, 14, 14, 12, 11, 13, 9, 12]);
    let r = 2;
    for (const y of [...stores.years].reverse()) {
      y.ranking.forEach((x, i) => { rk.getRow(r++).values = [y.label, i + 1, x.store, toUnit(x.sales), blankIfNull(toUnit(x.prior)), blankIfNull(x.growth), blankIfNull(x.area), blankIfNull(x.per_sqft), x.lfl ? "Yes" : "No", x.share]; });
    }
    fmtCols(rk, { 2: "0", 4: AMT, 5: AMT, 6: PCT, 7: "#,##0", 8: "#,##0", 10: PCT });

    const nY = stores.years.length;
    const cats = { ref: rangeRef("Stores", "A", 2, nY + 1), labels: stores.years.map((y) => y.label) };
    const n = docCharts.length;
    docCharts.push({ type: "line", title: "Same-store growth", categories: cats, numFmt: "0%", at: { row: 0, rows: 16, ...half(n) }, series: [{ name: "Same-store growth", ref: rangeRef("Stores", "K", 2, nY + 1), values: stores.years.map((y) => y.sssg) }] });
    docCharts.push({ type: "column", title: "Sales per sq ft (Rs a year)", categories: cats, numFmt: "#,##0", at: { row: 0, rows: 16, ...half(n + 1) }, series: [{ name: "Sales per sq ft", ref: rangeRef("Stores", "G", 2, nY + 1), values: stores.years.map((y) => y.per_sqft), color: "A67C1F" }] });
    const lastS = [...stores.years].reverse().find((y) => y.sssg != null);
    if (lastS) docTiles.push([`Same-store growth, ${lastS.label}`, f(`Stores!K${stores.years.indexOf(lastS) + 2}`, lastS.sssg), PCT]);
    docNotes.push(["Stores", "From the borrower's store MIS, which is unaudited. Like-for-like stores traded all 24 months of the year and the one before and did not open or close in either. Same-store growth = like-for-like sales / the same stores a year before - 1. Sales per sq ft uses the average of opening and closing area and needs a whole year. MIS against audited = MIS sales / revenue from operations - 1."]);
  }

  // Dashboard band for the documents: a label row, the tiles, then the charts, two to a band.
  if (docTiles.length || docCharts.length) {
    const top = 80;
    dash.getCell(`A${top}`).value = "From the documents on file (the borrower's own documents; stock statements and store MIS are unaudited)";
    dash.getCell(`A${top}`).font = { name: FONT, bold: true, color: { argb: OXFORD } };
    docTiles.forEach(([label, value, fmt], i) => {
      const row = dash.getRow(top + 1 + Math.floor(i / 2));
      const c = i % 2 === 0 ? 1 : 8;
      row.getCell(c).value = label;
      row.getCell(c).font = { name: FONT, color: { argb: INK_SOFT } };
      row.getCell(c + 4).value = value;
      row.getCell(c + 4).numFmt = fmt;
      row.getCell(c + 4).font = { name: FONT, bold: true, size: 12 };
    });
    // Charts with nothing to draw are dropped before placing, so the bands close up.
    const live = docCharts.filter((c) => c.series.some((s) => s.values.some((v) => v != null && Number.isFinite(v))));
    const start = top + 2 + Math.ceil(docTiles.length / 2);
    live.forEach((c, i) => { charts.push({ ...c, at: { ...c.at, ...half(i), row: start + Math.floor(i / 2) * 17 } }); });
  }

  // ---- Findings ----------------------------------------------------------------------------------------------------
  const findings = [...retail.findings, ...(gst?.findings ?? []), ...(bridge?.findings ?? []), ...(stock?.findings ?? []), ...(bank?.findings ?? []), ...(gstr1?.findings ?? []), ...(stores?.findings ?? [])];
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
    ...docNotes,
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
