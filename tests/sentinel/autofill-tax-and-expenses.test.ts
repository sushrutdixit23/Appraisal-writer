// Two statement layouts that gave wrong figures on real reports in the back-test (December 2026 accuracy check). The layouts and labels are the
// printed ones; the figures in the first two tests are JSW Steel FY2015-16 standalone and Lanco Infratech FY2015-16 standalone, page 125 and page 81.
//
// 1. A tax block with MAT credit lines and no labelled total: current tax + deferred tax alone is not the tax charged.
// 2. A statement in the EBITDA layout, whose "Total expenses" is printed before finance costs and depreciation.

import test from "node:test";
import assert from "node:assert/strict";
import { autofillFromPdfPages } from "../../app/sentinel/lib/autofill/pdf";
import type { PdfPage } from "../../app/sentinel/lib/extraction";

const pg = (num: number, lines: string[]): PdfPage => ({ num, text: lines.join("\n") });
const val = (p: { fields: Record<string, { value: number } | undefined> }, k: string) => p.fields[k]?.value;

const BS = pg(120, [
  "Balance Sheet as at March 31, 2016",
  "(Rs in crores)",
  "Particulars \tNote \tAs at March 31, 2016 \tAs at March 31, 2015",
  "Total assets \t80,000.00 \t78,000.00",
  "Total equity \t20,000.00 \t21,000.00",
  "Total equity and liabilities \t80,000.00 \t78,000.00",
]);

const MAT_PL = pg(125, [
  "Statement of Profit and Loss for the year ended March 31, 2016",
  "(Rs in crores)",
  "Particulars \tNote \tYear ended March 31, 2016 \tYear ended March 31, 2015",
  "Revenue from operations \t40,000.00 \t49,500.00",
  "Other income \t500.00 \t500.00",
  "Total income \t40,500.00 \t50,000.00",
  "Total expenses \t39,706.08 \t46,354.78",
  "V PROFIT/ (LOSS) BEFORE EXCEPTIONAL ITEMS AND TAX (III-IV) \t793.92 \t3,645.22",
  "VI \tEXCEPTIONAL ITEMS \t25(4) \t5,860.45 \t396.30",
  "VII PROFIT/ (LOSS) BEFORE TAX (V-VI) \t(5,066.53) \t3,248.92",
  "VIII TAX EXPENSES:",
  "Current tax \t6.71 \t718.88",
  "MAT credit entitlement \t(6.71) \t(718.88)",
  "Reversal of MAT credit entitlement \t115.44 \t-",
  "Deferred tax \t(1,683.69) \t1,082.44",
  "(1,568.25) \t1,082.44",
  "IX \tPROFIT / (LOSS) FOR THE YEAR (VII-VIII) \t(3,498.28) \t2,166.48",
]);

test("tax with MAT credit lines and no labelled total: every line of the block is added, so tax ties to the printed profit", () => {
  const r = autofillFromPdfPages([BS, MAT_PL], { preferredBasis: "standalone" });
  const [cur, prior] = r.periods;
  assert.equal(val(cur, "tax_expense"), -1568.25); // not 6.71 + (1,683.69) = (1,676.98)
  assert.equal(val(prior, "tax_expense"), 1082.44); // not 718.88 + 1,082.44 = 1,801.32
  for (const p of [cur, prior]) {
    assert.ok(Math.abs(val(p, "profit_before_tax")! - val(p, "tax_expense")! - val(p, "profit_after_tax")!) < 0.01, "profit before tax - tax = profit for the year");
  }
  assert.match((cur.fields as Record<string, { derived?: string }>).tax_expense!.derived!, /MAT credit/);
});

test("a MAT credit printed as a positive figure after \"Less\" is taken off, not added", () => {
  const lines = MAT_PL.text.split("\n").filter((l) => !/^MAT credit|^Reversal|^\(1,568/.test(l)).map((l) =>
    l.startsWith("Current tax") ? "Current tax \t60.00 \t718.88" : l.startsWith("Deferred tax") ? "Deferred tax \t(1,580.00) \t1,082.44" : l,
  );
  lines.splice(lines.findIndex((l) => l.startsWith("Deferred")), 0, "Less: MAT credit entitlement \t48.25 \t718.88");
  const r = autofillFromPdfPages([BS, pg(125, lines.map((l) => (l.startsWith("IX") ? "IX \tPROFIT / (LOSS) FOR THE YEAR (VII-VIII) \t(3,498.28) \t2,166.48" : l)))], { preferredBasis: "standalone" });
  assert.equal(val(r.periods[0], "tax_expense"), -1568.25); // 60.00 - 48.25 - 1,580.00
});

const EBITDA_PL = pg(81, [
  "Statement of Profit and Loss for the year ended on March 31, 2016",
  "(` Crores)",
  "Notes \tFor the year ended March 31, 2016 \tFor the year ended March 31, 2015",
  "I. \tINCOME",
  "Revenue from Operations \t21 \t2,671.34 \t1,395.52",
  "Other Income \t22 \t73.60 \t135.19",
  "Total Revenue (I) \t2,744.94 \t1,530.71",
  "II. \tEXPENSES",
  "Cost of Materials Consumed \t23 \t1,318.06 \t764.67",
  "Employee Benefits Expenses \t27 \t205.70 \t181.51",
  "Other Expenses \t28 \t714.79 \t508.32",
  "Total Expenses (II) \t2,238.55 \t1,454.50",
  "III. \tEarnings before Interest, Tax, Depreciation and Amortisation (EBITDA) (I-II) \t506.39 \t76.21",
  "Finance Cost \t29 \t925.21 \t772.31",
  "Depreciation and Amortization Expense \t30 \t110.71 \t121.28",
  "IV. \tProfit / (Loss) before Exceptional Items and Tax \t(529.53) \t(817.38)",
  "V. \tExceptional Items \t31 \t84.62 \t99.75",
  "VI. \tProfit / (Loss) before Tax ( IV + V) \t(444.91) \t(717.63)",
  "VII. \tTax Expense",
  "Total Tax Expense \t0.09 \t(45.40)",
  "VIII. Profit / (Loss) after Tax for the Period (VI - VII) \t(445.00) \t(672.23)",
]);

test("EBITDA layout: total expenses printed before finance costs and depreciation has both added, because the printed profit proves it", () => {
  const r = autofillFromPdfPages([pg(80, BS.text.split("\n")), EBITDA_PL], { preferredBasis: "standalone" });
  const [cur, prior] = r.periods;
  assert.equal(val(cur, "total_expenses"), 3274.47); // 2,238.55 + 925.21 + 110.71
  assert.equal(val(prior, "total_expenses"), 2348.09); // 1,454.50 + 772.31 + 121.28
  for (const p of [cur, prior]) {
    const gap = val(p, "total_income")! - val(p, "total_expenses")! - (val(p, "exceptional_items") ?? 0) - val(p, "profit_before_tax")!;
    assert.ok(Math.abs(gap) < 0.01, `income - expenses - exceptional = profit before tax (gap ${gap})`);
  }
});

test("a total expenses that already ties to profit before tax is left as printed", () => {
  const lines = EBITDA_PL.text.split("\n").map((l) => (l.startsWith("Total Expenses") ? "Total Expenses (II) \t3,274.47 \t2,348.09" : l)).filter((l) => !l.startsWith("III."));
  const r = autofillFromPdfPages([pg(80, BS.text.split("\n")), pg(81, lines)], { preferredBasis: "standalone" });
  assert.equal(val(r.periods[0], "total_expenses"), 3274.47);
  assert.equal((r.periods[0].fields as Record<string, { derived?: string }>).total_expenses!.derived, undefined);
});

test("a tax total found only on a note page gives way to the statement's own current and deferred tax lines", () => {
  const PL = pg(137, [
    "Consolidated Statement of Profit and Loss for the year ended 31 March 2019",
    "(Rs in crores)",
    "Particulars \tNote \tYear ended 31 March 2019 \tYear ended 31 March 2018",
    "Revenue from operations \t4,000.00 \t3,700.00",
    "Other income \t100.00 \t90.00",
    "Total income \t4,100.00 \t3,790.00",
    "Total expenses \t3,887.01 \t3,564.91",
    "Profit before tax \t212.99 \t225.09",
    "Tax expense: \t43A",
    "- Current tax \t81.05 \t81.60",
    "- Deferred tax (including MAT credit entitlement) \t(15.29) \t(4.78)",
    "Profit for the year \t147.23 \t148.27",
  ]);
  const NOTE = pg(247, ["Notes to the consolidated financial statements", "Particulars \t31 March 2019 \t31 March 2018", "Income tax expense \t32 \t24.37 \t27.59"]);
  const r = autofillFromPdfPages([pg(136, BS.text.split("\n")), PL, NOTE], { preferredBasis: "consolidated" });
  assert.equal(val(r.periods[0], "tax_expense"), 65.76); // 81.05 - 15.29, not 24.37 from the note
  assert.equal(val(r.periods[1], "tax_expense"), 76.82);
});

test("exceptional items: the sign is settled against the line straight after them when the associates' share comes before profit before tax", () => {
  const PL = pg(143, [
    "Consolidated Statement of Profit and Loss for the year ended March 31, 2018",
    "(Rs in crore)",
    "Particulars \tNote \tYear ended March 31, 2018 \tYear ended March 31, 2017",
    "Revenue from operations \t10,000.00 \t9,800.00",
    "Other income \t188.54 \t147.85",
    "Total income \t10,188.54 \t9,947.85",
    "Total expenses \t11,089.66 \t10,854.13",
    "Loss before exceptional items and tax \t(901.12) \t(906.28)",
    "Exceptional items \t30 \t(160.19) \t(21.22)",
    "Loss before share of (profit)/loss of associates and joint ventures and tax \t(1,061.31) \t(927.50)",
    "Share of loss of associates and joint ventures \t(38.90) \t(94.66)",
    "Loss before tax \t(1,100.21) \t(1,022.16)",
    "Total tax expense \t(50.00) \t(40.00)",
    "Loss for the year \t(1,050.21) \t(982.16)",
  ]);
  const r = autofillFromPdfPages([pg(142, BS.text.split("\n")), PL], { preferredBasis: "consolidated" });
  assert.equal(val(r.periods[0], "exceptional_items"), 160.19); // a charge: the loss grows from (901.12) to (1,061.31)
  assert.equal(val(r.periods[1], "exceptional_items"), 21.22);
});

test("exceptional items after \"Profit before tax and exceptional item\": a gain is stored as negative", () => {
  const PL = pg(158, [
    "Statement of Profit and Loss for the year ended March 31, 2018",
    "(Rs in lakh)",
    "Particulars \tNote \tYear ended March 31, 2018 \tYear ended March 31, 2017",
    "Revenue from operations \t1,040,000 \t880,000",
    "Other income \t6,445 \t5,723",
    "Total income \t1,046,445 \t885,723",
    "ToTAL eXpenSeS \t870,783 \t745,484",
    "pRoFIT beFoRe TAX AnD eXCepTIonAL ITeM \t31 \t175,662 \t140,239",
    "EXCEPTIONAL ITEMS \t- \t196,943",
    "pRoFIT beFoRe TAX \t175,662 \t337,182",
    "Total tax expense \t58,449 \t47,537",
    "pRoFIT FoR THe yeAR \t117,213 \t289,645",
  ]);
  const r = autofillFromPdfPages([pg(157, BS.text.split("\n")), PL], { preferredBasis: "standalone" });
  assert.equal(val(r.periods[1], "exceptional_items"), -196943); // profit rises from 140,239 to 337,182
});

test("the journey report, rendered as a real PDF and read back, gives the printed tax and profit", async () => {
  const { makePdf, JOURNEY_REPORT_PAGES } = await import("./pdf-fixtures");
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: await makePdf(JOURNEY_REPORT_PAGES) });
  const pages = (await parser.getText()).pages.map((p: { num: number; text: string }) => ({ num: p.num, text: p.text }));
  await parser.destroy();
  const r = autofillFromPdfPages(pages, {});
  const [cur, prior] = r.periods;
  assert.equal(cur.period_label, "FY16");
  assert.equal(val(cur, "tax_expense"), -1568.25);
  assert.equal(val(cur, "profit_before_tax"), -5066.53);
  assert.equal(val(cur, "profit_after_tax"), -3498.28);
  assert.equal(val(cur, "exceptional_items"), 5860.45);
  assert.equal(val(prior, "tax_expense"), 1082.44);
  assert.equal(val(cur, "total_expenses"), 39706.08);
});
