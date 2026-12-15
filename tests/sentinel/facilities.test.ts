// Facility terms and the drawing power working, covenants tested on every year, and both carried into the exports: the Stock and DP
// sheet's working columns, the CMA workbook's Covenants sheet and the Power BI kit's tables. Every figure is made up and checked by hand.
import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { covenantHistory, evaluateCovenant, validateCovenant, type CovenantRow } from "../../app/sentinel/lib/covenants";
import { readStockRows } from "../../app/sentinel/lib/docs/stockStatement";
import { buildCmaWorkbook, type CmaPeriod } from "../../app/sentinel/lib/excel/cma-export";
import { buildPerformanceWorkbook } from "../../app/sentinel/lib/excel/performance-export";
import { termsFor, validateFacility, workDrawingPower, type FacilityRow } from "../../app/sentinel/lib/facilities";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { buildRetailPerformance } from "../../app/sentinel/lib/performance/retail";
import { buildStockMonthly } from "../../app/sentinel/lib/performance/stock";
import { buildStarSchema } from "../../app/sentinel/lib/powerbi/starSchema";
import type { FinancialStatement, Workspace } from "../../app/sentinel/lib/types";
import { acrossRows, oneMonthRows } from "./fixtures/stock/make";
import { st, ws as wsOf } from "./helpers";

const near = (a: number | null | undefined, b: number, msg = "") => assert.ok(a != null && Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${msg} ${a} vs ${b}`);
const ws = { id: "w1", currency_unit: "INR_CRORE", fiscal_year_start_month: 4, comparison_basis: "standalone" as const };
const store = (rows: string[][]): StoredFact[] => readStockRows(rows, "x.xlsx").facts.map((f) => ({ ...f, document_id: "d1", saved_at: "2026-12-01T00:00:00Z" })) as StoredFact[];
const cc = (over: Partial<FacilityRow> = {}): FacilityRow => ({
  name: "Cash credit", lender: "Made-up Bank", kind: "working_capital", sanctioned_limit: 30_000_000, effective_from: "2026-04-01", review_due_date: "2027-03-31",
  margin_stock: 0.25, margin_receivables: 0.4, deduct_creditors: true, notes: null, ...over,
});

// ---- the working -------------------------------------------------------------------------------------------------------

test("drawing power: (stock 350.50 - creditors 80) x 75% + debtors up to 90 days 150 x 60% = 292.875 lakh, as the borrower's sheet gives it", () => {
  const s = buildStockMonthly(store(oneMonthRows()), ws, [], null, [cc()]);
  const r = s.rows[0];
  near(r.paid_stock, 27_050_000);
  near(r.receivables_upto_90, 15_000_000);
  near(r.dp_worked, 29_287_500);
  near(r.dp_to_use, 29_287_500); // below the 300 lakh limit
  near(r.dp_gap, 29_288_000 / 29_287_500 - 1); // the borrower rounded to 292.88
  near(r.over_dp_to_use, 25_000_000 - 29_287_500);
  assert.equal(s.findings.find((f) => f.id === "stock.dp_worked")?.state, "clean");
  assert.equal(s.findings.find((f) => f.id === "stock.over_dp_worked")?.state, "clean");
});

test("drawing power to use is the lower of the working and the limit, and drawing beyond it is a high finding", () => {
  const s = buildStockMonthly(store(oneMonthRows({ outstanding: "280" })), ws, [], null, [cc({ sanctioned_limit: 27_000_000 })]);
  near(s.rows[0].dp_to_use, 27_000_000);
  near(s.rows[0].over_dp_to_use, 1_000_000);
  const f = s.findings.find((x) => x.id === "stock.over_dp_worked")!;
  assert.equal(f.state, "finding");
  assert.equal(f.severity, "high");
});

test("the borrower's figure well above the working is a finding naming the terms used; without debtors ageing a debtors margin gives no figure", () => {
  // Debtors do not count: Aug (300 - 80) x 75% = 165 lakh against the borrower's 280.
  const noDebtors = buildStockMonthly(store(acrossRows()), ws, [], null, [cc({ margin_receivables: null })]);
  const aug = noDebtors.rows.find((r) => r.month === "2026-08")!;
  near(aug.dp_worked, 16_500_000);
  near(aug.dp_gap, 28_000_000 / 16_500_000 - 1);
  const sep = noDebtors.rows.find((r) => r.month === "2026-09")!;
  assert.equal(sep.dp_worked, null); // the terms deduct creditors and September gives none
  assert.match(sep.dp_note ?? "", /deduct creditors/);
  const f = noDebtors.findings.find((x) => x.id === "stock.dp_worked")!;
  assert.equal(f.state, "finding");
  assert.equal(f.severity, "high");
  assert.match(f.detail, /stock margin 25\.0%, debtors not counted, creditors deducted/);
  assert.match(f.threshold_note ?? "", /starting assumption/);
  // With a debtors margin and no ageing on the statement, nothing is worked out and the finding says why.
  const aged = buildStockMonthly(store(acrossRows()), ws, [], null, [cc()]);
  assert.ok(aged.rows.every((r) => r.dp_worked == null));
  const nr = aged.findings.find((x) => x.id === "stock.dp_worked")!;
  assert.equal(nr.state, "not_read");
  assert.match(nr.detail, /no ageing|deduct creditors/);
});

test("no facility terms: the stock view is exactly as before, with no working and no new findings", () => {
  const s = buildStockMonthly(store(oneMonthRows()), ws, [], null);
  assert.equal(s.rows[0].dp_worked, null);
  assert.equal(s.rows[0].sanctioned_limit, null);
  assert.ok(!s.findings.some((f) => f.id.startsWith("stock.dp_worked") || f.id.startsWith("stock.over_dp_worked")));
});

test("terms are versioned: a month uses the latest version on or before its end; a later renewal does not reach back", () => {
  const v1 = cc({ effective_from: "2025-04-01", margin_stock: 0.25, margin_receivables: null });
  const v2 = cc({ effective_from: "2026-10-15", margin_stock: 0.3, margin_receivables: null });
  const tl = cc({ name: "Term loan", kind: "term_loan", effective_from: "2025-04-01", margin_stock: null, margin_receivables: null });
  assert.equal(termsFor("2026-09", [v1, v2, tl]).find((f) => f.name === "Cash credit")?.margin_stock, 0.25);
  assert.equal(termsFor("2026-10", [v1, v2, tl]).find((f) => f.name === "Cash credit")?.margin_stock, 0.3); // in force by 31 Oct
  assert.equal(termsFor("2025-03", [v1, v2, tl]).length, 0);
  const row = { stock_total: 1000, creditors: 0, receivables: null, receivables_over_90: null };
  near(workDrawingPower(row, "2026-09", [v1, v2, tl]).dp_worked, 750);
  near(workDrawingPower(row, "2026-10", [v1, v2, tl]).dp_worked, 700);
  // The term loan is not a working capital limit, so it does not raise the cap.
  near(workDrawingPower(row, "2026-10", [v1, v2, tl]).sanctioned_limit, 30_000_000);
});

test("two working capital facilities: limits add up; different margins give no working and say why", () => {
  const row = { stock_total: 1000, creditors: 0, receivables: null, receivables_over_90: null };
  const same = workDrawingPower(row, "2026-10", [cc({ margin_receivables: null }), cc({ name: "Cash credit, second bank", sanctioned_limit: 10_000_000, margin_receivables: null })]);
  near(same.sanctioned_limit, 40_000_000);
  near(same.dp_worked, 750);
  const differ = workDrawingPower(row, "2026-10", [cc(), cc({ name: "Cash credit, second bank", margin_stock: 0.3 })]);
  assert.equal(differ.dp_worked, null);
  assert.match(differ.note ?? "", /different margins/);
});

test("facility validation: names, kinds, limits, dates and margins", () => {
  const ok = validateFacility({ name: " Cash credit ", kind: "working_capital", sanctioned_limit: 5e7, effective_from: "2026-04-01", margin_stock: 0.25 });
  assert.ok(ok.ok && ok.row.name === "Cash credit" && ok.row.margin_receivables === null && ok.row.deduct_creditors === true);
  assert.equal(validateFacility({ name: "", kind: "working_capital", sanctioned_limit: 1, effective_from: "2026-04-01" }).ok, false);
  assert.equal(validateFacility({ name: "CC", kind: "overdraft", sanctioned_limit: 1, effective_from: "2026-04-01" }).ok, false);
  assert.equal(validateFacility({ name: "CC", kind: "working_capital", sanctioned_limit: 0, effective_from: "2026-04-01" }).ok, false);
  assert.equal(validateFacility({ name: "CC", kind: "working_capital", sanctioned_limit: 1, effective_from: "2026-02-30" }).ok, false);
  assert.equal(validateFacility({ name: "CC", kind: "working_capital", sanctioned_limit: 1, effective_from: "2026-04-01", margin_stock: 1 }).ok, false);
  assert.equal(validateFacility({ name: "CC", kind: "working_capital", sanctioned_limit: 1, effective_from: "2026-04-01", margin_receivables: 0.4 }).ok, false); // debtors alone
  assert.equal(validateFacility({ name: "TL", kind: "term_loan", sanctioned_limit: 1, effective_from: "2026-04-01", margin_stock: 0.25 }).ok, false);
});

// ---- covenants -----------------------------------------------------------------------------------------------------------

const W = wsOf("a", { owner_id: "me", is_public_reference: false }) as Workspace;
const yr = (label: string, end: string, over: Partial<FinancialStatement> = {}) => st("a", { period_label: label, period_end_date: end, total_liabilities: 700, total_equity: 500, ...over } as Partial<FinancialStatement>);
const cov = (over: Partial<CovenantRow> = {}): CovenantRow => ({ workspace_id: "a", name: "Cash credit", metric: "tol_tnw", comparator: "max", limit_value: 3, ...over });

test("TOL / net worth and minimum net worth: tested like the other covenants; negative net worth is a breach, never a safe-looking figure", () => {
  const r = evaluateCovenant(cov(), [yr("FY26", "2026-03-31")], W, "2026-12-13");
  near(r.value, 1.4);
  assert.equal(r.status, "ok");
  const nw = evaluateCovenant(cov({ metric: "min_net_worth", comparator: "min", limit_value: 450 }), [yr("FY26", "2026-03-31")], W, "2026-12-13");
  near(nw.value, 500);
  assert.equal(nw.status, "tight"); // (500 - 450) / 500 = 10% of room
  assert.match(nw.reason, /Net worth 500 against at least 450/);
  assert.equal(evaluateCovenant(cov(), [yr("FY26", "2026-03-31", { total_equity: -10 })], W, "2026-12-13").status, "breach");
  assert.ok(validateCovenant({ name: "CC", metric: "min_net_worth", limit_value: 25_000 }).ok); // an amount may exceed 1000
  assert.equal(validateCovenant({ name: "CC", metric: "tol_tnw", limit_value: 25_000 }).ok, false);
});

test("covenant history: every year on file, oldest first, each with its own status", () => {
  const h = covenantHistory(cov(), [yr("FY26", "2026-03-31", { total_liabilities: 1600 }), yr("FY25", "2025-03-31")], W, "2026-12-13");
  assert.deepEqual(h.map((r) => r.period_label), ["FY25", "FY26"]);
  assert.deepEqual(h.map((r) => r.status), ["ok", "breach"]); // 1.4x, then 3.2x against at most 3.0x
});

// ---- the exports ---------------------------------------------------------------------------------------------------------

const fv = (c: ExcelJS.Cell) => c.value as ExcelJS.CellFormulaValue;

test("Stock and DP sheet: the working as live formulas after column T, yellow terms with validation, and cached results that match", async () => {
  const stock = buildStockMonthly(store(oneMonthRows()), ws, [], null, [cc()]);
  const retail = buildRetailPerformance(ws, []);
  const buf = await buildPerformanceWorkbook({ company: "Made-up Retail", unitLabel: "Rs crore", fromCrore: (v) => v, retail, gst: null, bridge: null, stock, generatedOn: "2026-12-13" });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as never);
  const sh = wb.getWorksheet("Stock and DP")!;
  assert.equal(sh.getCell("O1").value, "Drawing power (Rs crore)"); // the borrower's columns keep their letters
  assert.equal(sh.getCell("Z1").value, "Drawing power worked out (Rs crore)");
  assert.equal(sh.getCell("AD1").value, "Outstanding over DP to use (Rs crore)");
  assert.equal(sh.getCell("V2").value, 0.25);
  assert.equal(sh.getCell("X2").value, 1);
  assert.equal((sh.getCell("V2").fill as ExcelJS.FillPattern).fgColor?.argb, "FFFFF2B3");
  assert.equal(sh.getCell("W2").dataValidation?.type, "decimal");
  assert.match(fv(sh.getCell("Y2")).formula, /MAX\(0,C2-IF\(X2=1,K2,0\)\)/);
  near(fv(sh.getCell("Y2")).result as number, 2.705);
  assert.match(fv(sh.getCell("Z2")).formula, /Y2\*\(1-V2\)\+IF\(ISNUMBER\(W2\),U2\*\(1-W2\),0\)/);
  near(fv(sh.getCell("Z2")).result as number, 2.92875);
  assert.match(fv(sh.getCell("AB2")).formula, /MIN\(Z2,AA2\)/);
  near(fv(sh.getCell("AD2")).result as number, 2.5 - 2.92875);
  // Without terms the sheet is as it was: twenty columns.
  const bare = await buildPerformanceWorkbook({ company: "Made-up Retail", unitLabel: "Rs crore", fromCrore: (v) => v, retail, gst: null, bridge: null, stock: buildStockMonthly(store(oneMonthRows()), ws, [], null), generatedOn: "2026-12-13" });
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(bare as never);
  assert.equal(wb2.getWorksheet("Stock and DP")!.getCell("U1").value, null);
});

const full: CmaPeriod = {
  label: "FY26", basis: "consolidated",
  values: { revenue_from_operations: 1000, ebitda: 180, finance_costs: 20, profit_before_tax: 130, total_assets: 1200, current_assets: 500, cash_and_equivalents: 50, total_liabilities: 700, current_liabilities: 300, total_debt: 400, total_equity: 500 },
};
const thin: CmaPeriod = { label: "FY25", basis: "consolidated", values: { revenue_from_operations: 900, profit_before_tax: 90 } };

test("CMA Covenants sheet: each covenant on each year, live formulas over the forms, the limit as a yellow input, n/a where a figure is missing", async () => {
  const covenants: CovenantRow[] = [
    { name: "Term loan", metric: "net_debt_ebitda", comparator: "max", limit_value: 2 },
    { name: "Cash credit", metric: "interest_cover", comparator: "min", limit_value: 2.5 },
    { name: "Cash credit", metric: "min_net_worth", comparator: "min", limit_value: 450 },
  ];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildCmaWorkbook({ companyName: "Acme", currencyUnit: "Rs crore", periods: [thin, full], covenants })) as never);
  const sh = wb.getWorksheet("Covenants")!;
  assert.equal(sh.getCell("A5").value, "Term loan: Net debt / EBITDA (at most)");
  assert.equal(sh.getCell("B5").value, 2);
  assert.equal((sh.getCell("B5").fill as ExcelJS.FillPattern).fgColor?.argb, "FFFFF2B3");
  // FY26 is column D (the sheet's B is the limit); its figures come from column C of the forms.
  const nd = fv(sh.getCell("D5"));
  assert.match(nd.formula, /'Form II Operating'!C\d+>0,\('Form III Balance sheet'!C\d+-'Form IV Current items'!C\d+\)\/'Form II Operating'!C\d+/);
  near(nd.result as number, (400 - 50) / 180);
  near(fv(sh.getCell("D6")).result as number, (2 - 350 / 180) / 2); // room left on the cap
  assert.equal(fv(sh.getCell("D7")).result, "Tight"); // 2.8% of room
  assert.equal(sh.getCell("C5").value, "n/a"); // FY25 has no debt or EBITDA
  near(fv(sh.getCell("D9")).result as number, 7.5); // EBIT 150 / 20
  assert.equal(fv(sh.getCell("D11")).result, "Within limit");
  near(fv(sh.getCell("D13")).result as number, 500);
  assert.equal(fv(sh.getCell("D15")).result, "Tight"); // (500 - 450) / 500 = 10%
  // No covenants, no sheet.
  const none = new ExcelJS.Workbook();
  await none.xlsx.load((await buildCmaWorkbook({ companyName: "Acme", currencyUnit: "Rs crore", periods: [full] })) as never);
  assert.equal(none.getWorksheet("Covenants"), undefined);
});

test("Power BI: covenant tests join to DimDate at the year end; a net worth amount is put in the kit's unit, a ratio is not", () => {
  const t = buildStarSchema({
    fromCrore: (v) => v * 100, fyStartMonth: 4, retail: buildRetailPerformance(ws, []), gst: null, bridge: null,
    covenantTests: [
      { period_end: "2026-03-31", period: "FY26", covenant: "CC", metric: "Net worth", comparator: "min", amount: true, limit: 4.5, value: 5, headroom: 0.1, status: "Tight" },
      { period_end: "2026-03-31", period: "FY26", covenant: "CC", metric: "TOL / net worth", comparator: "max", amount: false, limit: 3, value: 1.4, headroom: 0.533333, status: "Within limit" },
    ],
  });
  assert.equal(t.FactCovenantTest[0].MonthStart, "2026-03-01");
  assert.equal(t.FactCovenantTest[0].Value, 500);
  assert.equal(t.FactCovenantTest[1].Limit, 3);
  assert.ok(t.DimDate.some((d) => d.Date === "2026-03-01"));
});
