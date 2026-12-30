// The layouts that left 24 of the seed's sums off on 30 December 2026, each a rule now, with the printed figures of the report it came from, and a
// seed-wide check so a later change cannot quietly bring one back.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { deriveFields, type Raw } from "../../app/sentinel/lib/autofill/derive";
import { matchLabel } from "../../app/sentinel/lib/autofill/labels";
import { autofillFromPdfPages } from "../../app/sentinel/lib/autofill/pdf";
import { sumBridges, sumChecks } from "../../app/sentinel/lib/sumChecks";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

const hit = (value: number, page = 100, label = "x") => ({ value, source: `p.${page} | ${label} | ${value}`, confidence: "high" as const });

test("income printed between other income and total income is added only when the printed total proves it", () => {
  // Cigniti FY2021-22 consolidated: revenue 1,24,180.00, other income 8.18, finance income 1,335.83, total income 1,25,524.01 (lakh).
  assert.equal(matchLabel("Finance income", "pl")?.target, "income_extra_other");
  const { fields } = deriveFields({ revenue_from_operations: hit(124180), other_income: hit(8.18), income_extra_other: hit(1335.83), total_income: hit(125524.01) } as Raw);
  assert.equal(fields.other_income?.value, 1344.01);
  // DHFL FY2016-17 consolidated: insurance premium and other operating income from insurance are operating revenue.
  assert.equal(matchLabel("Premium from Insurance Business", "pl")?.target, "income_extra_revenue");
  assert.equal(matchLabel("Other Operating Income from Insurance Business", "pl")?.target, "income_extra_revenue");
  const d = deriveFields({ revenue_from_operations: hit(890672), other_income: hit(574), income_extra_revenue: hit(70318), total_income: hit(961564) } as Raw);
  assert.equal(d.fields.revenue_from_operations?.value, 960990);
  // Where revenue and other income already make the total, a line that happens to match is not added (Shriram: "Other operating income" is a sub-line).
  const s = deriveFields({ revenue_from_operations: hit(17420.45), other_income: hit(15.95), income_extra_revenue: hit(95.59), total_income: hit(17436.4) } as Raw);
  assert.equal(s.fields.revenue_from_operations?.value, 17420.45);
});

test("a joint ventures' share on its own line is added to the associates' share, but not a note page's", () => {
  // IL&FS Transportation FY2017-18 consolidated, p.195: associates (1.94), joint ventures 67.83.
  assert.equal(matchLabel("Share of profit/ (loss) of Joint Ventures (net)", "pl")?.target, "share_of_jv");
  assert.equal(matchLabel("Share of Profit/(Loss) of Joint Venture Companies", "pl")?.target, "share_of_jv"); // Aditya Birla Capital
  assert.equal(matchLabel("Share of profit/(loss) of Associates (net)", "pl")?.target, "share_of_associates");
  const same = deriveFields({ share_of_associates: hit(-1.94, 195, "assoc"), share_of_jv: hit(67.83, 195, "jv"), profit_before_tax: hit(227.57, 195) } as Raw);
  assert.equal(same.fields.share_of_associates?.value, 65.89);
  // Coffee Day FY2017-18: "Share of loss of joint venture (0.17)" is on a note page (p.247); it is already inside the statement's 99.32.
  const note = deriveFields({ share_of_associates: hit(99.32, 137, "assoc"), share_of_jv: hit(-0.17, 247, "jv"), profit_before_tax: hit(225.09, 137) } as Raw);
  assert.equal(note.fields.share_of_associates?.value, 99.32);
});

test("an exceptional item with no line before it takes the sign that income less expenses less profit before tax gives", () => {
  // Sasken FY2020-21 standalone (lakh): income 42,579.78, expenses 27,965.76, a provision printed (2,002.31), profit before tax 12,611.71.
  const { fields } = deriveFields({ total_income: hit(42579.78), total_expenses: hit(27965.76), exceptional_items: hit(-2002.31), profit_before_tax: hit(12611.71) } as Raw);
  assert.equal(fields.exceptional_items?.value, 2002.31);
});

test("a heading with no figures takes the unlabelled total under it only when the lines between add up to it", () => {
  const page = [
    "Statement of Profit and Loss for the year ended March 31, 2021",
    "Particulars \tYear ended March 31, 2021 \tYear ended March 31, 2020",
    "Revenue from operations \t38,589.13 \t39,245.74",
    "Other income \t4,544.25 \t3,334.04",
    "Total income \t43,133.38 \t42,579.78",
    "Total expenses \t27,508.04 \t27,965.76",
    "Exceptional items",
    "Provision for impairment of investment in subsidiaries \t- \t(2,002.31)",
    "- \t(2,002.31)",
    "Profit before tax \t15,625.34 \t12,611.71",
    "Tax expense",
    "Current income taxes \t2,919.41 \t3,124.61",
    "Deferred taxes \t(124.17) \t226.51",
    "2,795.24 \t3,351.12",
    "Profit for the year \t12,830.10 \t9,260.59",
    "(All amounts in Rs. crore)",
  ].join("\n");
  const r = autofillFromPdfPages([{ num: 79, text: page }]);
  const fy21 = r.periods.find((p) => p.period_label === "FY21")!, fy20 = r.periods.find((p) => p.period_label === "FY20")!;
  assert.equal(fy21.fields.tax_expense?.value, 2795.24);
  assert.equal(fy20.fields.tax_expense?.value, 3351.12);
  assert.equal(fy20.fields.exceptional_items?.value, 2002.31);
});

test("a wrapped label is read whole, so its last words are not taken for another line", () => {
  // Wockhardt FY2013-14 consolidated: "PROFIT AFTER TAX BEFORE SHARE OF / PROFIT/(LOSS) OF ASSOCIATES AND / MINORITY INTEREST 842.79 ...".
  const page = [
    "Consolidated Statement of Profit and Loss for the year ended March 31, 2014",
    "Particulars \tYear ended March 31, 2014 \tYear ended March 31, 2013",
    "Revenue from operations (net) \t4,830.36 \t5,609.42",
    "Other income \t38.40 \t51.21",
    "TOTAL REVENUE \t4,868.76 \t5,660.63",
    "TOTAL EXPENSES \t4,027.92 \t3,884.46",
    "PROFIT BEFORE EXCEPTIONAL ITEMS",
    "AND TAX \t840.84 \t1,776.17",
    "Exceptional items \t(49.83) \t(61.52)",
    "PROFIT BEFORE TAX \t890.67 \t1,837.69",
    "Tax expense \t47.88 \t243.57",
    "PROFIT/(LOSS) OF ASSOCIATES AND",
    "MINORITY INTEREST \t842.79 \t1,594.12",
    "Minority Interest - Profit \t2.07 \t-",
    "NET PROFIT FOR THE YEAR \t840.72 \t1,594.12",
    "(Rs. in crore)",
  ].join("\n");
  const r = autofillFromPdfPages([{ num: 29, text: page }]);
  const fy14 = r.periods.find((p) => p.period_label === "FY14")!;
  assert.equal(fy14.fields.minority_interest?.value, 2.07);
  assert.equal(fy14.fields.exceptional_items?.value, -49.83);
});

test("a printed line no field holds, which closes a sum, is recorded and the sum shows as adding up with it", () => {
  // Srei FY2019-20 standalone (lakh): continuing operations' income 11,446 less expenses 13,222 is (1,776); total profit before tax 1,993 includes 3,769 from
  // discontinued operations.
  assert.equal(matchLabel("(X) Profit before Tax from discontinued operations", "pl")?.target, "pbt_discontinued");
  const { notes } = deriveFields({ total_income: hit(11446, 113), total_expenses: hit(13222, 113), profit_before_tax: hit(1993, 113), pbt_discontinued: hit(3769, 113, "(X) Profit before Tax from discontinued operations") } as Raw);
  const bridge = notes.find((n) => n.startsWith("Sum bridge (profit)"));
  assert.ok(bridge, notes.join("\n"));
  assert.deepEqual(sumBridges(bridge).map((b) => [b.id, b.value, b.where]), [["profit", 3769, "p.113"]]);
  // In crore, as the seed stores it: the bridge in lakh still matches.
  const checks = sumChecks({ total_income: 114.46, total_expenses: 132.22, exceptional_items: 0, profit_before_tax: 19.93, extraction_notes: bridge } as unknown as FinancialStatement);
  const profit = checks.find((c) => c.id === "profit")!;
  assert.equal(profit.status, "adds_up");
  assert.match(profit.how ?? "", /discontinued operations.*\(p\.113\)/);
  // A gap the recorded line does not explain stays off.
  const other = sumChecks({ total_income: 114.46, total_expenses: 132.22, exceptional_items: 0, profit_before_tax: 25, extraction_notes: bridge } as unknown as FinancialStatement);
  assert.equal(other.find((c) => c.id === "profit")!.status, "off");
});

test("a non-controlling interest inside the equity section is counted with the liabilities when the balance sheet only adds up with it", () => {
  // Unitech FY2016-17 consolidated (crore): liabilities 18,944.22 and owners' equity 9,212.07 against assets 28,189.35; the interest is 33.06.
  assert.equal(matchLabel("c) Non Controlling Interest", "bs")?.target, "bs_non_controlling");
  const { fields } = deriveFields({ total_assets: hit(28189.35), total_liabilities: hit(18944.22), total_equity: hit(9212.07), bs_non_controlling: hit(33.06) } as Raw);
  assert.equal(fields.total_liabilities?.value, 18977.28);
  const balanced = deriveFields({ total_assets: hit(28156.29), total_liabilities: hit(18944.22), total_equity: hit(9212.07), bs_non_controlling: hit(33.06) } as Raw);
  assert.equal(balanced.fields.total_liabilities?.value, 18944.22);
});

test("on a PDF whose brackets were lost, the tax built from its lines takes the sign that closes the profit lines", () => {
  // Wockhardt FY2013-14 consolidated: current (55.50), MAT credit 45.23, earlier years 8.08, deferred (45.69) as decoded add to (47.88); 890.67 - 47.88 - 2.07 = 840.72.
  const raw = { profit_before_tax: hit(890.67, 29), tax_current: hit(-55.5, 29), tax_deferred: hit(-45.69, 29), tax_mat_credit: hit(45.23, 29), tax_earlier_years: hit(8.08, 29), minority_interest: hit(2.07, 29), profit_after_tax: hit(840.72, 29) } as Raw;
  assert.equal(deriveFields(raw, { bracketsUnreliable: true }).fields.tax_expense?.value, 47.88);
  assert.equal(deriveFields(raw).fields.tax_expense?.value, -47.88, "a PDF with its brackets intact keeps the printed signs");
});

test("seed: every period's four sums add up, but for the one listed with its reason", () => {
  const seed = JSON.parse(fs.readFileSync(join(process.cwd(), "tests", "sentinel", "e2e", "report-seed.json"), "utf8")).tables as {
    sentinel_workspaces: { id: string; company_name: string }[];
    sentinel_statements: FinancialStatement[];
  };
  const name = new Map(seed.sentinel_workspaces.map((w) => [w.id, w.company_name]));
  // Wockhardt's FY2014 report prints its text with a shifted font and its brackets cannot be recovered; for FY2012-13 the deferred tax credit and the
  // discontinued operation's profit after tax both depend on brackets, so the tax sum cannot be closed from the page's text.
  const KNOWN = new Set(["Wockhardt consolidated FY13 tax"]);
  const off: string[] = [];
  let checked = 0;
  for (const s of seed.sentinel_statements) for (const c of sumChecks(s)) {
    if (c.status === "not_on_file") continue;
    checked++;
    if (c.status === "off") off.push(`${name.get(s.workspace_id)} ${s.basis} ${s.period_label} ${c.id}`);
  }
  assert.ok(checked >= 450, `only ${checked} sums were on file`);
  assert.deepEqual(off.filter((x) => !KNOWN.has(x)), [], `sums off: ${off.join("; ")}`);
});
