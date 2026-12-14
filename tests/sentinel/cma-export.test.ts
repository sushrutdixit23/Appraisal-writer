// CMA data workbook: the forms are there in order, filed figures are plain values, worked-out lines are live
// formulas whose cached results match a hand calculation, a missing input gives "n/a" (never a formula over a
// blank), and the MPBF lines follow the bank-borrowings input. Then the route: who may download it.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { buildCmaWorkbook, cmaFigures, type CmaPeriod } from "../../app/sentinel/lib/excel/cma-export";
import { POST } from "../../app/api/sentinel/export/cma/route";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import { FakeBackend, useBackend } from "./fake-backend";
import { st } from "./helpers";

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

// A small, round company so every figure can be checked by hand.
const full: CmaPeriod = {
  label: "FY26",
  basis: "consolidated",
  values: {
    revenue_from_operations: 1000, other_income: 20, total_income: 1020, cost_of_goods_sold: 600, total_expenses: 880, ebitda: 180,
    depreciation_amortisation: 30, finance_costs: 20, exceptional_items: null, profit_before_tax: 130, tax_expense: 30, profit_after_tax: 100,
    total_assets: 1200, current_assets: 500, cash_and_equivalents: 50, trade_receivables: 150, inventory: 200, fixed_assets: 600,
    total_liabilities: 700, current_liabilities: 300, trade_payables: 120, total_debt: 400, total_equity: 500,
    cash_from_operations: 140, cash_from_investing: -90, cash_from_financing: -30, capex: -80,
  },
};
const sparse: CmaPeriod = { label: "FY25", basis: "consolidated", values: { revenue_from_operations: 900, profit_before_tax: 90, profit_after_tax: 70 } };

test("cmaFigures: the working-capital arithmetic, by hand", () => {
  const f = cmaFigures(full.values);
  assert.equal(f.netWorkingCapital, 200); // 500 - 300
  assert.equal(f.workingCapitalGap, 200); // no bank borrowings given: other current liabilities are all 300
  assert.equal(f.minNwcMethod2, 125); // 25% of 500
  assert.equal(f.mpbfMethod2, 75); // 200 - 125
  assert.equal(f.mpbfMethod1, 150); // 75% of 200
  assert.equal(f.balanceDifference, 0); // 1200 - (700 + 500)
  assert.equal(f.otherCurrentAssets, 100); // 500 - 200 - 150 - 50
  assert.equal(f.otherCurrentLiabilities, 180); // 300 - 120
  assert.ok(near(f.inventoryDays!, (200 / 600) * 365)); // on cost of goods sold, which is filed
  assert.ok(near(f.receivableDays!, (150 / 1000) * 365));
  assert.equal(f.daysBase, "cost of goods sold");
  assert.equal(f.netCashFlow, 20);
  assert.ok(near(f.currentRatio!, 500 / 300));
  assert.ok(near(f.interestCover!, 9));
  // With 100 of the current liabilities being bank borrowings, the gap and MPBF grow by 100.
  const b = cmaFigures(full.values, 100);
  assert.equal(b.ocl, 200);
  assert.equal(b.workingCapitalGap, 300);
  assert.equal(b.mpbfMethod2, 175);
});

test("cmaFigures: missing inputs give null, never a figure built on a zero", () => {
  const f = cmaFigures(sparse.values);
  for (const k of ["netWorkingCapital", "workingCapitalGap", "mpbfMethod2", "balanceDifference", "inventoryDays", "netCashFlow", "debtEquity"] as const) {
    assert.equal(f[k], null, k);
  }
  assert.equal(f.daysBase, "revenue");
});

async function open(periods: CmaPeriod[], bank: number[] = []) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildCmaWorkbook({ companyName: "Acme Systems", currencyUnit: "Rs crore", periods }, bank)) as never);
  return wb;
}
const rowWith = (ws: ExcelJS.Worksheet, label: string) => {
  let found: ExcelJS.Row | null = null;
  ws.eachRow((r) => { if (String(r.getCell(1).value ?? "").startsWith(label)) found = r; });
  assert.ok(found, `no row "${label}" on ${ws.name}`);
  return found as ExcelJS.Row;
};

test("workbook: the forms in order, filed figures as values, worked-out lines as formulas with the right results", async () => {
  const wb = await open([sparse, full]);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Read me", "Form II Operating", "Form III Balance sheet", "Form IV Current items", "Form V MPBF", "Form VI Funds flow", "Ratios"]);

  const v = wb.getWorksheet("Form V MPBF")!;
  assert.equal(v.getRow(4).getCell(3).value, "FY26 (consolidated)");
  assert.equal(rowWith(v, "1. Total current assets").getCell(3).value, 500); // a plain value
  const mpbf = rowWith(v, "9. MPBF, method II").getCell(3).value as ExcelJS.CellFormulaValue;
  assert.equal(typeof mpbf, "object");
  assert.match(mpbf.formula, /^C\d+-C\d+$/);
  assert.equal(mpbf.result, 75);
  // The formula points at the gap and the 25% rows, not at fixed numbers.
  const gapRow = rowWith(v, "5. Working capital gap").number, minRow = rowWith(v, "6. Minimum stipulated").number;
  assert.equal(mpbf.formula, `C${gapRow}-C${minRow}`);
  // The bank-borrowings row is an input that starts at 0, and the other current liabilities subtract it.
  const bankRow = rowWith(v, "3. Less: short-term bank borrowings");
  assert.equal(bankRow.getCell(3).value, 0);
  const ocl = rowWith(v, "4. Other current liabilities").getCell(3).value as ExcelJS.CellFormulaValue;
  assert.ok(ocl.formula.includes(`C${bankRow.number}`));

  // The sparse year has no balance sheet: "n/a", not a formula.
  assert.equal(rowWith(v, "9. MPBF, method II").getCell(2).value, "n/a");
  assert.equal(rowWith(v, "1. Total current assets").getCell(2).value, "n/a");

  const iii = wb.getWorksheet("Form III Balance sheet")!;
  // ExcelJS writes no cached value for a zero result, so check the formula itself; Excel recalculates on open.
  const balance = rowWith(iii, "Balance check").getCell(3).value as ExcelJS.CellFormulaValue;
  assert.match(balance.formula, /^C\d+-\(C\d+\+C\d+\)$/);
  assert.equal(balance.result ?? 0, 0);
  const ii = wb.getWorksheet("Form II Operating")!;
  assert.equal((rowWith(ii, "EBITDA margin").getCell(3).value as ExcelJS.CellFormulaValue).result, 0.18);
  assert.equal(rowWith(ii, "Revenue from operations").getCell(2).value, 900);
  const vi = wb.getWorksheet("Form VI Funds flow")!;
  assert.equal((rowWith(vi, "Net change in cash").getCell(3).value as ExcelJS.CellFormulaValue).result, 20);
});

test("workbook: a bank-borrowings figure flows into the cached MPBF", async () => {
  const wb = await open([full], [100]);
  const v = wb.getWorksheet("Form V MPBF")!;
  assert.equal(rowWith(v, "3. Less: short-term bank borrowings").getCell(2).value, 100);
  assert.equal((rowWith(v, "9. MPBF, method II").getCell(2).value as ExcelJS.CellFormulaValue).result, 175);
});

test("workbook: no periods is a clear error", async () => {
  await assert.rejects(buildCmaWorkbook({ companyName: "X", currencyUnit: "Rs crore", periods: [] }), /no annual periods/);
});

// ---- the route ----------------------------------------------------------------------------------------------
const A = randomUUID(), B = randomUUID();
const backend = new FakeBackend();
let mine = "", theirs = "", bare = "";
before(async () => { await backend.start(); useBackend(backend); backend.addUser("tok-a", A); backend.addUser("tok-b", B); });
after(() => backend.stop());
beforeEach(() => {
  resetRateLimits();
  backend.tables = {};
  mine = randomUUID(); theirs = randomUUID(); bare = randomUUID();
  const base = { sector: "technology", industry: null, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated", is_public_reference: false };
  backend.tables.sentinel_workspaces = [
    { id: mine, owner_id: A, company_name: "Acme Systems", ...base },
    { id: theirs, owner_id: B, company_name: "Theirs", ...base },
    { id: bare, owner_id: A, company_name: "No Years", ...base },
  ];
  backend.tables.sentinel_statements = [
    { id: randomUUID(), ...st(mine, { current_assets: 500, current_liabilities: 300 }) },
    { id: randomUUID(), ...st(theirs, { current_assets: 7777, current_liabilities: 1 }) },
  ];
});
const call = (token: string | null, body: unknown) => POST(new Request("http://localhost/api/sentinel/export/cma", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));

test("route: the owner gets a CMA workbook named for the company, built from their own figures", async () => {
  const res = await call("tok-a", { workspace_id: mine, unit: "as_reported" });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition") ?? "", /filename="Acme_Systems_CMA_data\.xlsx"/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as never);
  const v = wb.getWorksheet("Form V MPBF")!;
  assert.equal(rowWith(v, "1. Total current assets").getCell(2).value, 500);
  assert.equal((rowWith(v, "9. MPBF, method II").getCell(2).value as ExcelJS.CellFormulaValue).result, 75);
});

test("route: another person's company is not found; no token is 401; no annual statement is 404", async () => {
  assert.equal((await call("tok-a", { workspace_id: theirs })).status, 404);
  assert.equal((await call(null, { workspace_id: mine })).status, 401);
  assert.equal((await call("tok-a", { workspace_id: bare })).status, 404);
});

test("columns are wide enough for the longest line label and the period headings, so nothing is cut off", async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildCmaWorkbook({ companyName: "Alpha Tyres", currencyUnit: "Rs crore", periods: [{ ...full, basis: "standalone" }, sparse] })) as never);
  for (const ws of wb.worksheets.filter((s) => s.name.startsWith("Form"))) {
    let longest = 0;
    ws.eachRow((row, n) => { if (n >= 5 && row.getCell(2).value != null) longest = Math.max(longest, String(row.getCell(1).value ?? "").length); });
    assert.ok((ws.getColumn(1).width ?? 0) >= longest, `${ws.name}: column A is ${ws.getColumn(1).width} wide, longest label is ${longest}`);
    const head = ws.getRow(4);
    for (let c = 2; c <= 3; c++) assert.ok((ws.getColumn(c).width ?? 0) >= String(head.getCell(c).value).length, `${ws.name}: period heading ${head.getCell(c).value} is cut off`);
  }
});

// ---- Form I, projections and ratios -----------------------------------------------------------------------------------
import { projectionLabels, type CmaLimit } from "../../app/sentinel/lib/excel/cma-export";
import { readStockRows } from "../../app/sentinel/lib/docs/stockStatement";
import { oneMonthRows } from "./fixtures/stock/make";

const CC: CmaLimit = { facility: "Cash credit", lender: "Made-up Bank", kind: "Working capital (fund based)", existing: 3, margin_stock: 0.25, margin_receivables: 0.4, deduct_creditors: true, review_due_date: "2027-03-31", effective_from: "2026-04-01" };
const LC: CmaLimit = { ...CC, facility: "Letter of credit", kind: "Non-fund based (LC, BG)", existing: 1.5, margin_stock: null, margin_receivables: null };
const formula = (c: ExcelJS.Cell) => (c.value as ExcelJS.CellFormulaValue).formula;
const result = (c: ExcelJS.Cell) => (c.value as ExcelJS.CellFormulaValue).result;

test("projectionLabels: the next three years after the last filed one, the first an estimate", () => {
  assert.deepEqual(projectionLabels("FY26"), ["FY27 (estimate)", "FY28 (projected)", "FY29 (projected)"]);
  assert.deepEqual(projectionLabels("FY99", 2), ["FY00 (estimate)", "FY01 (projected)"]);
  assert.deepEqual(projectionLabels("FY2026", 1), ["FY2027 (estimate)"]);
  assert.deepEqual(projectionLabels("CY2025", 2), ["Year 1 (estimate)", "Year 2 (projected)"]);
});

async function openFull(bank: number[] = [], from: (string | null)[] = []) {
  const wb = new ExcelJS.Workbook();
  const data = { companyName: "Acme Systems", currencyUnit: "Rs crore", periods: [sparse, full], limits: [CC, LC], projections: projectionLabels("FY26", 2), bankBorrowingsFrom: from };
  await wb.xlsx.load((await buildCmaWorkbook(data, bank)) as never);
  return wb;
}

test("workbook: Form I lists the limits with a yellow proposed column and totals; Projections sits before the forms; Ratios after them", async () => {
  const wb = await openFull();
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Read me", "Form I Limits", "Projections", "Form II Operating", "Form III Balance sheet", "Form IV Current items", "Form V MPBF", "Form VI Funds flow", "Ratios"]);
  const f1 = wb.getWorksheet("Form I Limits")!;
  assert.deepEqual([f1.getCell("A5").value, f1.getCell("D5").value, f1.getCell("E5").value, f1.getCell("F5").value], ["Cash credit", 3, 3, 0.25]);
  assert.equal(f1.getCell("F6").value, "n/a");
  assert.equal(formula(f1.getCell("D7")), "SUM(D5:D6)");
  assert.equal(result(f1.getCell("E7")), 4.5);
});

test("workbook: a projected year reads the typed figure from Projections and stays n/a until every input a line needs is typed", async () => {
  const wb = await openFull();
  const pr = wb.getWorksheet("Projections")!;
  assert.equal(pr.getCell("A5").value, "Revenue from operations");
  assert.equal(pr.getCell("B5").value, 1000); // the last filed year, for reference
  assert.equal(pr.getRow(4).getCell(3).value, "FY27 (estimate)");
  const two = wb.getWorksheet("Form II Operating")!;
  assert.equal(two.getRow(4).getCell(4).value, "FY27 (estimate)"); // after FY25 and FY26
  assert.equal(formula(rowWith(two, "Revenue from operations").getCell(4)), 'IF(ISBLANK(Projections!C5),"n/a",Projections!C5)');
  const v = wb.getWorksheet("Form V MPBF")!;
  const gap = formula(rowWith(v, "5. Working capital gap").getCell(4));
  assert.match(gap, /^IF\(COUNT\(D\d+,D\d+\)<2,"n\/a",D\d+-D\d+\)$/);
  assert.equal(rowWith(v, "3. Less: short-term bank borrowings").getCell(4).value, 0); // yellow input, as for a filed year
});

test("workbook: Ratios links each ratio to its form line, with the cached result matching cmaFigures; revenue growth worked year on year", async () => {
  const wb = await openFull();
  const r = wb.getWorksheet("Ratios")!;
  const cr = rowWith(r, "Current ratio");
  assert.match(formula(cr.getCell(3)), /^'Form V MPBF'!C\d+$/);
  assert.ok(near(result(cr.getCell(3)) as number, 500 / 300));
  assert.equal(result(cr.getCell(2)), "n/a"); // FY25 has no current items
  assert.match(formula(cr.getCell(4)), /^'Form V MPBF'!D\d+$/); // the estimate year, no cached result
  const g = rowWith(r, "Revenue growth");
  assert.equal(g.getCell(2).value, "n/a");
  assert.ok(near(result(g.getCell(3)) as number, 1000 / 900 - 1));
});

test("workbook: a prefilled bank borrowings figure carries its note and moves MPBF", async () => {
  const wb = await openFull([0, 100], [null, "From the stock statement for Mar 2026."]);
  const v = wb.getWorksheet("Form V MPBF")!;
  const input = rowWith(v, "3. Less: short-term bank borrowings").getCell(3);
  assert.equal(input.value, 100);
  assert.match(String(input.note), /stock statement for Mar 2026/);
  assert.equal(result(rowWith(v, "9. MPBF, method II").getCell(3)), 175);
  assert.equal(result(rowWith(wb.getWorksheet("Ratios")!, "MPBF, method II").getCell(3)), 175);
});

test("route: Form I from the caller's own terms in force, and bank borrowings prefilled from the year-end stock statement", async () => {
  const C = randomUUID();
  backend.tables.sentinel_facilities = [
    { id: randomUUID(), workspace_id: mine, owner_id: A, name: "Cash credit", lender: "Made-up Bank", kind: "working_capital", sanctioned_limit: 30_000_000, effective_from: "2025-04-01", review_due_date: "2027-03-31", margin_stock: 0.25, margin_receivables: 0.4, deduct_creditors: true, notes: null },
    { id: randomUUID(), workspace_id: mine, owner_id: C, name: "Colleague's line", lender: null, kind: "term_loan", sanctioned_limit: 10_000_000, effective_from: "2025-04-01", review_due_date: null, margin_stock: null, margin_receivables: null, deduct_creditors: true, notes: null },
  ];
  const doc = randomUUID();
  backend.tables.sentinel_documents = [{ id: doc, workspace_id: mine, doc_type: "stock_statement", created_at: "2026-04-10T00:00:00Z" }];
  backend.tables.sentinel_period_facts = readStockRows(oneMonthRows({ asOn: "31.03.2026" }), "x.xlsx").facts.map((f) => ({ id: randomUUID(), ...f, workspace_id: mine, document_id: doc }));
  const res = await call("tok-a", { workspace_id: mine, unit: "as_reported" });
  assert.equal(res.status, 200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as never);
  const f1 = wb.getWorksheet("Form I Limits")!;
  assert.deepEqual([f1.getCell("A5").value, f1.getCell("D5").value], ["Cash credit", 3]); // Rs 3 crore
  assert.notEqual(f1.getCell("A6").value, "Colleague's line");
  const v = wb.getWorksheet("Form V MPBF")!;
  const input = rowWith(v, "3. Less: short-term bank borrowings").getCell(2);
  assert.equal(input.value, 2.5); // Rs 250 lakh outstanding on 31 Mar 2026
  assert.match(String(input.note), /stock statement/);
  assert.equal(result(rowWith(v, "9. MPBF, method II").getCell(2)), 77.5); // (500 - 297.5) - 125
  assert.ok(wb.getWorksheet("Projections"));
});
