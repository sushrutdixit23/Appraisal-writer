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
  // The block's own unlabelled total under "TAX EXPENSES:" is read where every line above it adds up to it (since 30 December 2026); otherwise the lines are added.
  const tax = (cur.fields as Record<string, { derived?: string; source: string }>).tax_expense!;
  assert.match(tax.derived ?? tax.source, /MAT credit|total printed with no label/);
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

// ---- Layouts before Ind AS, from JSW Steel FY2015-16 (p.124 and p.181) and L&T FY2015-16 (p.231) -------------------------------------------
const OLD_BS = pg(124, [
  "BALANCE SHEET",
  "(` in crores)",
  "Note No. As at 31.03.2016 As at 31.03.2015",
  "I. \tEQUITY AND LIABILITIES",
  "(1) \tSHAREHOLDERS\u2019 FUNDS",
  "Share capital \t2 \t1,067.19 \t1,067.19",
  "Reserves and surplus \t3 \t20,685.77 \t24,657.41",
  "21,752.96 \t25,724.60",
  "(2) \tNON-CURRENT LIABILITIES",
  "Long-term borrowings \t4 \t25,871.16 \t25,496.89",
  "Other long-term liabilities \t6 \t2,408.56 \t3,259.47",
  "28,279.72 \t28,756.36",
  "(3) \tCURRENT LIABILITIES",
  "Short-term borrowings \t8 \t2,069.90 \t264.34",
  "Other current liabilities \t10 \t19,663.86 \t20,147.10",
  "21,733.76 \t20,411.44",
  "TOTAL \t71,766.44 \t74,892.40",
  "II \tASSETS",
  "(1) \tNON-CURRENT ASSETS",
  "Tangible assets \t58,067.64 \t55,868.44",
  "58,067.64 \t55,868.44",
  "(2) \tCURRENT ASSETS",
  "Inventories \t16 \t6,775.50 \t8,584.74",
  "Cash and bank balances \t18 \t596.31 \t1,795.06",
  "Other current assets \t18A \t6,326.99 \t8,644.16",
  "13,698.80 \t19,023.96",
  "TOTAL \t71,766.44 \t74,892.40",
]);

test("a balance sheet before Ind AS, its section totals printed with no label: equity, current assets and liabilities, total assets", () => {
  const r = autofillFromPdfPages([OLD_BS, MAT_PL], { preferredBasis: "standalone" });
  const [cur, prior] = r.periods;
  assert.equal(val(cur, "total_assets"), 71766.44);
  assert.equal(val(cur, "total_equity"), 21752.96);
  assert.equal(val(cur, "current_assets"), 13698.8);
  assert.equal(val(cur, "current_liabilities"), 21733.76);
  assert.equal(val(cur, "total_liabilities"), 50013.48); // 28,279.72 + 21,733.76
  assert.equal(val(prior, "total_equity"), 25724.6);
});

test("a group balance sheet with a minority interest section counts it with the liabilities, so the sheet balances", () => {
  const lines = OLD_BS.text.split("\n");
  lines.splice(lines.indexOf("(2) \tNON-CURRENT LIABILITIES"), 0, "MINORITY INTEREST \t6.78 \t97.64");
  const tot = (l: string) => (l.startsWith("TOTAL") ? "TOTAL \t71,773.22 \t74,990.04" : l);
  const assets = lines.map(tot).map((l) => (l.startsWith("Tangible assets") || l === "58,067.64 \t55,868.44" ? l.replace("58,067.64", "58,074.42").replace("55,868.44", "55,966.08") : l));
  const r = autofillFromPdfPages([pg(124, assets), MAT_PL], { preferredBasis: "consolidated" });
  const cur = r.periods[0];
  assert.equal(val(cur, "total_assets"), 71773.22);
  assert.equal(val(cur, "total_liabilities"), 50020.26); // 71,773.22 - 21,752.96, with the 6.78 of minority interest in it
});

test("schedule letters in place of note numbers, and each year's figure on a line of its own (L&T)", () => {
  // The page as pdf-parse reads it from the filed report (p.231), from the statement title down to the profit.
  const PL = pg(231, ["Statement of Profit and Loss for the year ended March 31, 2016", "2015-16", "\t2014-15", "Note \tcrore \tcrore", "\tcrore \tcrore", "REVENUE:", "Revenue from operations (gross) \tK \t60415.00", "\t57558.07", "Less: Excise duty \t635.39", "\t540.66", "Revenue from operations (net) \t59779.61", "\t57017.41", "Other income \tL \t2405.97", "\t2283.37", "Total revenue \t62185.58", "\t59300.78", "EXPENSES:", "Manufacturing, construction and operating expenses: \tM", "Cost of raw materials, components consumed \t7396.35", "\t5496.79", "Construction materials consumed \t17805.37", "\t18426.83", "Purchase of stock-in-trade \t1129.18", "\t1296.75", "Stores, spares and tools consumed \t1448.90", "\t1831.46", "Sub-contracting charges \t14066.80", "\t13240.77", "Changes in inventories of finished goods, work-in-progress and", "stock-in-trade \t114.98", "\t(215.61)", "Other manufacturing, construction and operating expenses \t4667.51", "\t4303.44", "46629.09", "\t44380.43", "Employee benefits expense \tN \t4480.20", "\t4162.46", "Sales, administration and other expenses \tO \t2505.07", "\t2000.99", "Finance costs \tP \t1449.04", "\t1419.65", "Depreciation, amortisation, impairment and obsolescence \t998.88", "\t1009.74", "Less: Transfer from revaluation reserve \t\u2013", "\t1.59", "998.88", "\t1008.15", "56062.28", "\t52971.68", "Less: Overheads charged to fixed assets \t5.53", "\t14.96", "Total expenses \t56056.75", "\t52956.72", "Profit before exceptional and extraordinary items and tax \t6128.83", "\t6344.06", "Exceptional items \tQ(3) \t560.28", "\t357.16", "Profit before extraordinary items and tax \t6689.11", "\t6701.22", "Extraordinary items \t\u2013", "\t\u2013", "Profit before tax \t6689.11", "\t6701.22", "Tax expenses", "Current tax \tQ(5) \t1551.19", "\t1628.74", "Deferred tax \tQ(13) \t(173.54)", "\t16.30", "1377.65", "\t1645.04", "Profit for the period carried to Balance Sheet \t5311.46", "\t5056.18"]);
  const r = autofillFromPdfPages([pg(230, BS.text.split("\n")), PL], { preferredBasis: "standalone" });
  const cur = r.periods[0];
  assert.equal(val(cur, "finance_costs"), 1449.04);
  assert.equal(val(cur, "depreciation_amortisation"), 998.88);
  assert.equal(val(cur, "tax_expense"), 1377.65); // 1,551.19 - 173.54
  assert.equal(val(cur, "exceptional_items"), -560.28); // a gain: profit rises from 6,128.83 to 6,689.11
});

test("a group statement before Ind AS: the associates' and minority shares are read, with the signs that make the profit for the year (JSW consolidated)", () => {
  const PL = pg(181, [
    "CONSOLIDATED STATEMENT OF PROFIT AND LOSS FOR THE YEAR ENDED 31 MARCH 2016",
    "(` in crores)",
    "Particulars \tNote \tYear ended 31.03.2016 \tYear ended 31.03.2015",
    "Revenue from operations \t41,878.94 \t52,971.52",
    "Other income \t168.15 \t111.35",
    "Total revenue \t42,047.09 \t53,082.87",
    "Total expenses \t42,296.49 \t50,496.74",
    "V. \tPROFIT/(LOSS) BEFORE EXCEPTIONAL ITEMS AND TAX (III-IV) \t(249.40) \t2,586.21",
    "VI \tEXCEPTIONAL ITEMS \t27(4) \t2,125.41 \t47.10",
    "VII PROFIT/(LOSS) BEFORE TAX (V-VI) \t(2,374.81) \t2,539.11",
    "VIII TAX EXPENSES:",
    "Current tax \t89.00 \t744.03",
    "MAT credit entitlement \t(45.88) \t(719.15)",
    "Reversal of MAT credit entitlement \t115.44 \t-",
    "Deferred tax \t(1,682.61) \t794.53",
    "(1,524.05) \t819.41",
    "IX \tPROFIT/(LOSS) AFTER TAXATION BUT BEFORE MINORITY INTERESTS",
    "AND SHARE OF PROFITS/(LOSS) OF ASSOCIATES (VII-VIII)",
    "(850.76) \t1,719.70",
    "X \tSHARE OF (LOSSES) / PROFIT FROM ASSOCIATES (NET) \t13.78 \t2.10",
    "XI \tSHARE OF (LOSSES) / PROFIT ATTRIBUTABLE TO MINORITY",
    "INTEREST, (NET)",
    "(95.03) \t(74.77)",
    "XII PROFIT/(LOSS) FOR THE YEAR (IX+X-XI) \t(741.95) \t1,796.57",
  ]);
  const r = autofillFromPdfPages([pg(180, BS.text.split("\n")), PL], { preferredBasis: "consolidated" });
  const [cur, prior] = r.periods;
  assert.equal(val(cur, "share_of_associates"), 13.78);
  assert.equal(val(cur, "minority_interest"), -95.03); // the minority's share of a loss
  for (const p of [cur, prior]) {
    const worked = val(p, "profit_before_tax")! - val(p, "tax_expense")! + val(p, "share_of_associates")! - val(p, "minority_interest")!;
    assert.ok(Math.abs(worked - val(p, "profit_after_tax")!) < 0.01, `${p.period_label}: profit before tax - tax + associates - minority = profit for the year`);
  }
});
