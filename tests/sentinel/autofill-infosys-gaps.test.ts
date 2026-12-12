// Gaps found in the start-to-end run on the Infosys Integrated Annual Report 2025-26: the rupee sign extracted as a backtick, a note column that
// lists several notes, a standalone ratio table on a page whose prose names the consolidated statements, unbilled revenue printed only as a total
// in the notes, and a debt-free balance sheet. Figures follow that report; the page text is cut down to what each reader needs.

import test from "node:test";
import assert from "node:assert/strict";
import { detectUnitInText } from "../../app/sentinel/lib/units";
import { splitRow } from "../../app/sentinel/lib/autofill/pdf";
import { autofillFromPdfPages } from "../../app/sentinel/lib/autofill/pdf";
import { readReportedRatios } from "../../app/sentinel/lib/autofill/notes/ratios";
import { readUnbilledTotals } from "../../app/sentinel/lib/autofill/unbilled";

test("the rupee sign extracted as a backtick still gives the unit", () => {
  assert.equal(detectUnitInText("(In ` crore, except equity share and per equity share data)")?.unit, "INR_CRORE");
  assert.equal(detectUnitInText("(In ₹ crore)")?.unit, "INR_CRORE");
});

const PL = (dep: string) => `Infosys Integrated Annual Report 2025-26\t318
Consolidated Statement of Profit and Loss
(In \` crore, except equity share and per equity share data)
Particulars \tNote \tYear ended March 31,
2026 \t2025
Revenue from operations \t2.18 \t1,78,650 \t1,62,990
Other income, net \t2.19 \t4,322 \t3,600
Total income \t1,82,972 \t1,66,590
Expenses
Employee benefit expenses \t2.22 \t95,094 \t85,950
${dep}
Finance cost \t416 \t416
Total expenses \t1,41,688 \t1,28,982
Profit before tax \t39,995 \t37,608
Profit for the year \t29,474 \t26,750`;

test("a note column listing several notes does not hide the line", () => {
  assert.equal(splitRow("Depreciation and amortization expenses \t2.2, 2.4.2 and 2.21 \t4,902 \t4,812")!.tokens.length, 3);
  const r = autofillFromPdfPages([{ num: 287, text: PL("Depreciation and amortization expenses \t2.2, 2.4.2 and 2.21 \t4,902 \t4,812") }], { preferredBasis: "consolidated" });
  const fy26 = r.periods.find((p) => p.period_end_date === "2026-03-31")!;
  assert.equal(fy26.fields.depreciation_amortisation?.value, 4902);
  assert.equal(r.periods.find((p) => p.period_end_date === "2025-03-31")!.fields.depreciation_amortisation?.value, 4812);
  assert.equal(r.unit.unit, "INR_CRORE");
});

const RATIOS = `Infosys Integrated Annual Report 2025-26\t305
2.26 Segment reporting
The Company publishes this financial statement along with the consolidated financial statements. In accordance with Ind AS 108,
2.27 Ratios
Particulars \tNumerator \tDenominator \tMarch 31, \tVariance (in %)
2026 \t2025
Current ratio \tCurrent assets \tCurrent liabilities \t2.0 \t2.4 \t(16.5)
Return on Equity (RoE) Net profits after taxes \tAverage shareholder’s
equity \t34.7% \t30.3% \t4.4
Net profit ratio \tNet Profit \tRevenue \t19.6% \t18.7% \t0.9`;

test("a ratio table takes its basis from the section it sits in, not from prose that names the other set", () => {
  const pages = [
    { num: 209, text: "Infosys Integrated Annual Report 2025-26\nStandalone Statement of Profit and Loss\n(In ` crore)" },
    { num: 274, text: RATIOS },
    { num: 287, text: "Infosys Integrated Annual Report 2025-26\nConsolidated Statement of Profit and Loss" },
  ];
  const r = readReportedRatios(pages);
  assert.ok(r.length >= 2);
  for (const x of r) assert.equal(x.basis, "standalone");
  // With no section titles at all, the page's own words still decide.
  assert.equal(readReportedRatios([{ num: 274, text: RATIOS }])[0].basis, "consolidated");
});

const CREDIT = (n: number, a: string, b: string) => ({ num: n, text: `The maximum exposure to the credit risk at the reporting date is primarily from trade receivables amounting to \`30,337 crore and \`26,413 crore as at March 31, 2026 and March 31, 2025, respectively and unbilled revenue amounting to \`${a} crore and \`${b} crore as at March 31, 2026 and\nMarch 31, 2025, respectively.` });

test("unbilled revenue printed only as a total is read for the right basis", () => {
  const pages = [
    { num: 209, text: "Standalone Statement of Profit and Loss" }, CREDIT(240, "13,706", "11,988"),
    { num: 287, text: "Consolidated Statement of Profit and Loss" }, CREDIT(318, "17,221", "15,083"),
  ];
  assert.deepEqual(readUnbilledTotals(pages, "standalone").map((u) => [u.end_date, u.value, u.page]), [["2026-03-31", 13706, 240], ["2025-03-31", 11988, 240]]);
  assert.deepEqual(readUnbilledTotals(pages, "consolidated").map((u) => [u.end_date, u.value]), [["2026-03-31", 17221], ["2025-03-31", 15083]]);
});

const BS = (extra: string) => `Infosys Integrated Annual Report 2025-26\t239
Consolidated Balance Sheet
(In \` crore)
Particulars \tNote \tAs at March 31,
2026 \t2025
Assets
Trade receivables \t2.8 \t35,234 \t31,158
Total current assets \t1,03,489 \t97,099
Total assets \t1,55,967 \t1,48,903
Equity and liabilities
Total equity \t93,297 \t96,203
Non-current liabilities
Lease liabilities \t2.3 \t3,800 \t3,600
${extra}Total non-current liabilities \t10,345 \t9,850
Current liabilities
Lease liabilities \t2.3 \t1,100 \t1,000
Total current liabilities \t52,322 \t42,850
Total equity and liabilities \t1,55,967 \t1,48,903`;

test("unbilled revenue is added to billed receivables, and a debt-free balance sheet reads as nil debt", () => {
  const r = autofillFromPdfPages([{ num: 286, text: BS("") }, { num: 287, text: "Consolidated Statement of Profit and Loss" }, CREDIT(318, "17,221", "15,083")], { preferredBasis: "consolidated" });
  const fy26 = r.periods.find((p) => p.period_end_date === "2026-03-31")!;
  assert.equal(fy26.fields.unbilled_revenue?.value, 17221);
  assert.equal(fy26.fields.trade_receivables?.value, 35234 + 17221);
  assert.ok(fy26.fields.trade_receivables?.derived);
  assert.equal(fy26.fields.total_debt?.value, 0);
  assert.ok(fy26.fields.total_debt?.derived);
});

test("a balance sheet that names a borrowing is never read as debt-free", () => {
  const r = autofillFromPdfPages([{ num: 286, text: BS("Borrowings \t2.9 \t- \t-\n") }], { preferredBasis: "consolidated" });
  const fy26 = r.periods.find((p) => p.period_end_date === "2026-03-31")!;
  assert.notEqual(fy26.fields.total_debt?.derived?.startsWith("nil"), true);
});

test("health: Infosys's own FY26 standalone figures read as watch at most, never concern, on the lines the checks flag at", async () => {
  const { computeHealthScore } = await import("../../app/sentinel/lib/health");
  const base = { workspace_id: "w", review_cycle_id: null, period_type: "FY", basis: "standalone", other_income: 6491, total_income: 155310, total_expenses: 115407, ebitda: 36013, depreciation_amortisation: 2394, finance_costs: 207, exceptional_items: 1146, tax_expense: 9546, fixed_assets: 10774, total_liabilities: 45817, trade_payables: 3539, capex: 2170 };
  const fy26 = { ...base, period_label: "FY26", period_end_date: "2026-03-31", revenue_from_operations: 148819, profit_before_tax: 38757, profit_after_tax: 29211, total_assets: 126691, current_assets: 80431, cash_and_equivalents: 8727, trade_receivables: 44043, current_liabilities: 39637, total_equity: 80874, total_debt: 0, cash_from_operations: 28164, unbilled_revenue: 13706 };
  const fy25 = { ...base, period_label: "FY25", period_end_date: "2025-03-31", revenue_from_operations: 136592, profit_before_tax: 35441, profit_after_tax: 25568, total_assets: 124936, current_assets: 77168, cash_and_equivalents: 14265, trade_receivables: 38401, current_liabilities: 31762, total_equity: 87332, total_debt: 0, cash_from_operations: 29409, unbilled_revenue: 11988 };
  const h = computeHealthScore(fy26 as any, fy25 as any, "technology", "INR_CRORE");
  const by = Object.fromEntries(h.categories.map((c) => [c.key, c.status]));
  assert.equal(by.liquidity, "healthy"); // 2.03x against a 1.5x floor
  assert.equal(by.cash_flow, "healthy"); // operating cash 96% of profit
  assert.equal(by.leverage, "healthy"); // no borrowings
  assert.equal(by.working_capital, "watch"); // 108 days: under the 105-day ceiling's 3% margin, which the check itself does not flag
  assert.equal(h.overall, "healthy");
});
