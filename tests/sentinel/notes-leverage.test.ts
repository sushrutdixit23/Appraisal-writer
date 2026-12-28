// The debt and interest-cover checks: the ratios a company prints about its own borrowing (SEBI's key-ratio list in the management discussion, the sentence that
// explains a change of 25% or more, the Schedule III table), and the same ratios worked out from the statements when it prints none. The wordings are the forms
// listed companies use, written fresh here; the figures are round so each verdict can be checked by hand.

import test from "node:test";
import assert from "node:assert/strict";
import { isLenderReport, leverageFindings, readKeyRatios, statementRatios } from "../../app/sentinel/lib/autofill/notes/leverage";
import { readAnnualNotes } from "../../app/sentinel/lib/autofill/notes";

const MDA = (body: string) => [{ num: 12, text: `Management Discussion and Analysis\nDetails of significant changes in key financial ratios\n${body}` }];

test("a key-ratio list: this year's figures, a bracketed figure read as negative", () => {
  const r = readKeyRatios(MDA("Key ratios Debtors Turnover 12 Inventory Turnover 3 Interest Coverage Ratio (0.40) Current Ratio 0.90 Debt Equity Ratio 4.10 Operating Profit Margin (%) 2.1"));
  const by = Object.fromEntries(r.map((x) => [x.id, x.current]));
  assert.equal(by.interest_cover, -0.4);
  assert.equal(by.current_ratio, 0.9);
  assert.equal(by.debt_equity, 4.1);
});

test("the sentence that explains a change gives last year's figure too", () => {
  const r = readKeyRatios([{ num: 7, text: "The Debt-Equity ratio of the Company has increased to 3.50 as at March 31, 2026 as compared to 1.20 as at March 31, 2025, due to higher borrowings." }]);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].id, r[0].current, r[0].previous, r[0].from], ["debt_equity", 3.5, 1.2, "sentence"]);
});

test("a list without a key-ratio heading is not read (a cash-flow page can name a ratio in passing)", () => {
  assert.equal(readKeyRatios([{ num: 3, text: "Our Current Ratio 0.8 target is part of the treasury policy." }]).length, 0);
});

test("weak figures make findings, interest cover under one is high", () => {
  const f = leverageFindings({ key: readKeyRatios(MDA("Interest Coverage Ratio 0.80 Current Ratio 0.90 Debt Equity Ratio 2.40")), table: [], statement: [], lender: false });
  const by = Object.fromEntries(f.map((x) => [x.id, x.severity]));
  assert.equal(by.leverage_interest_cover, "high");
  assert.equal(by.leverage_debt_equity, "medium");
  assert.equal(by.leverage_current_ratio, "medium");
  assert.ok(f.every((x) => x.page === 12));
});

test("a healthy company raises nothing", () => {
  const f = leverageFindings({ key: readKeyRatios(MDA("Interest Coverage Ratio 14.2 Current Ratio 2.30 Debt Equity Ratio 0.15 Return on Net Worth (%) 21")), table: [], statement: [], lender: false });
  assert.equal(f.length, 0);
});

test("debt-equity up a whole point in a year is medium even below two", () => {
  const f = leverageFindings({ key: readKeyRatios([{ num: 9, text: "Debt Equity ratio stood at 1.80 as compared to 0.60 in the previous year." }]), table: [], statement: [], lender: false });
  assert.equal(f.length, 1);
  assert.equal(f[0].severity, "medium");
  assert.match(f[0].title, /up from 0.6 to 1.8/);
});

test("computed from the statements only when the company prints nothing, and said so", () => {
  const stmt = statementRatios({ finance_costs: 100, profit_before_tax: -50, total_debt: 900, total_equity: 300, revenue: 1000 });
  const f = leverageFindings({ key: [], table: [], statement: stmt, lender: false });
  const cover = f.find((x) => x.id === "leverage_interest_cover_computed")!;
  assert.equal(cover.severity, "high");
  assert.match(cover.title, /0\.5/);
  assert.match(cover.detail, /Worked out by Sentinel/);
  assert.equal(f.find((x) => x.id === "leverage_debt_equity_computed")!.severity, "high");
  // The company's own figure wins over Sentinel's arithmetic.
  const own = leverageFindings({ key: readKeyRatios(MDA("Interest Coverage Ratio 6.0")), table: [], statement: stmt, lender: false });
  assert.ok(!own.some((x) => x.id === "leverage_interest_cover_computed" || x.id === "leverage_interest_cover"));
});

test("statement figures that look mis-read are not used: finance costs above revenue", () => {
  assert.equal(statementRatios({ finance_costs: 5000, profit_before_tax: 10, revenue: 34 }).length, 0);
  assert.equal(statementRatios({ finance_costs: null, profit_before_tax: 10, revenue: 100 }).length, 0);
});

test("negative net worth with borrowings is high", () => {
  const f = leverageFindings({ key: [], table: [], statement: statementRatios({ total_debt: 500, total_equity: -20 }), lender: false });
  assert.equal(f[0].severity, "high");
  assert.match(f[0].title, /net worth is nil or negative/);
});

test("lenders are left alone: an NBFC's debt-equity of six is its business", () => {
  const pages = [{ num: 2, text: "The Company is registered with the Reserve Bank of India as a Non-Banking Financial Company. Debt Equity Ratio 6.10" }, ...MDA("Debt Equity Ratio 6.10 Interest Coverage Ratio 1.10")];
  assert.ok(isLenderReport(pages));
  assert.equal(readAnnualNotes(pages).findings.filter((f) => f.id.startsWith("leverage_")).length, 0);
  assert.ok(!isLenderReport(MDA("We sell software to banks and Non-Banking Financial Companies.")));
});

test("through the notes reader: findings tagged as ratios and the ratios counted as read", () => {
  const n = readAnnualNotes(MDA("Interest Coverage Ratio 0.70"));
  const f = n.findings.find((x) => x.id === "leverage_interest_cover")!;
  assert.equal(f.note, "ratios");
  assert.equal(f.severity, "high");
  assert.ok(n.read.ratios >= 1);
});

test("a ratio table printed in percent is read as a percent: debt-equity 6.93% is 0.07 times, not a finding", () => {
  const f = leverageFindings({ key: [], table: [{ id: "debt_equity", label: "Debt-Equity Ratio (in %)", current: 6.93, previous: 4.38, printed_variance: null, variance_kind: null, computed_variance: null, page: 538, basis: "consolidated", source: "Debt-Equity Ratio (in %) 6.93% 4.38%" }], statement: [], lender: false });
  assert.equal(f.length, 0);
});

test("a ratio in times keeps its figure though the variance column is a percentage", () => {
  const f = leverageFindings({ key: [], table: [{ id: "dscr", label: "Debt Service Coverage Ratio (in times)", current: 11.52, previous: 9.99, printed_variance: 15.38, variance_kind: "relative", computed_variance: 15.3, page: 538, basis: "consolidated", source: "Debt Service Coverage Ratio (in times) 11.52 9.99 15.38%" }], statement: [], lender: false });
  assert.equal(f.length, 0);
});

test("a three-year table flattened into a list: footnote markers skipped, a row whose figures disagree with its printed change dropped", () => {
  const r = readKeyRatios(MDA("Current Ratio (times)3 2.05 2.72 2.58 -24.6% Debt-equity (times) 0.19 0.19 0.19 -3.0% Interest Coverage Ratio (times) 0.38 10.24 10.84 1.3% Debt Service Coverage Ratio (in times)(6) Earnings available"));
  const by = Object.fromEntries(r.map((x) => [x.id, [x.current, x.previous]]));
  assert.deepEqual(by.current_ratio, [2.05, 2.72]);
  assert.deepEqual(by.debt_equity, [0.19, 0.19]);
  assert.equal(by.interest_cover, undefined);
  assert.equal(by.dscr, undefined);
});

test("debt service cover under one is not raised when the company owes little: short-term loans rolled over count as repayments", () => {
  const row = (id: "dscr" | "debt_equity", current: number, previous: number) => ({ id, label: id, current, previous, printed_variance: null, variance_kind: null, computed_variance: null, page: 270, basis: "standalone" as const, source: `${id} times ${current} ${previous}` });
  assert.equal(leverageFindings({ key: [], table: [row("dscr", 0.66, 0.75), row("debt_equity", 0.13, 0.12)], statement: [], lender: false }).length, 0);
  const geared = leverageFindings({ key: [], table: [row("dscr", 0.66, 0.75), row("debt_equity", 1.4, 1.2)], statement: [], lender: false });
  assert.equal(geared.find((f) => f.id === "leverage_dscr")?.severity, "high");
});

test("a bank and a housing finance company are lenders by their law or regulator and a capital ratio; a borrower that names them is not", () => {
  const say = (s: string, n: number) => Array(n).fill(s).join(" ");
  const page = (text: string) => [{ num: 1, text }];
  assert.ok(isLenderReport(page(`${say("as required by the Banking Regulation Act, 1949.", 9)} ${say("CRAR 14.2%.", 3)}`)));
  assert.ok(isLenderReport(page(`${say("the National Housing Bank directions.", 9)} ${say("Capital Adequacy Ratio 15.3%.", 3)}`)));
  assert.ok(!isLenderReport(page(say("as required by the Banking Regulation Act, 1949.", 9)))); // no capital ratio
  assert.ok(!isLenderReport(page(`${say("a scheduled bank under the Banking Regulation Act, 1949.", 4)} ${say("CRAR 14.2%.", 3)}`)));
});
