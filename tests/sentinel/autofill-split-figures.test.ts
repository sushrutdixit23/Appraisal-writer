import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSplitFigures, readColumns } from "../../app/sentinel/lib/autofill/pdf";

test("last year's figure on its own tab-led line joins the row above (L&T FY16)", () => {
  const out = mergeSplitFigures(["Share capital \tA \t186.30", "\t185.91", "Reserves and surplus \tB \t43805.43", "\t40723.16"]);
  assert.deepEqual(out, ["Share capital \tA \t186.30 \t185.91", "Reserves and surplus \tB \t43805.43 \t40723.16"]);
});

test("a heading line is not joined to a figure under it", () => {
  const out = mergeSplitFigures(["Current assets", "\t105454.92"]);
  assert.deepEqual(out, ["Current assets", "\t105454.92"]);
});

test("two bare figure lines in a row are left as they are", () => {
  const out = mergeSplitFigures(["\t58599.85", "\t47515.84"]);
  assert.deepEqual(out, ["\t58599.85", "\t47515.84"]);
});

test("the column heads give two columns when the title repeats the first date", () => {
  const cols = readColumns(["As at 31-3-2016", "As at 31-3-2015"]);
  assert.equal(cols.length, 2);
});

test("two joined note references are taken off the label", async () => {
  const { autofillFromPdfPages } = await import("../../app/sentinel/lib/autofill/pdf");
  const page = { num: 1, text: ["Statement of Profit and Loss for the year ended 31.03.2016", "Note No. For the year ended 31.03.2016 For the year ended 31.03.2015", "Revenue from operations \t19 \t40,858.96 \t50,393.31", "Finance costs \t23 \t2,687.34 \t2,908.69", "Depreciation and amortisation expenses \t12 & 25(6) \t2,551.45 \t2,784.50", "Profit before tax \t(5,066.53) \t3,248.92"].join("\n") };
  const r = autofillFromPdfPages([page]);
  const fy16 = r.periods.find((p) => p.period_end_date === "2016-03-31");
  assert.equal(fy16?.fields.depreciation_amortisation?.value, 2551.45);
});

test("a balance sheet with no labelled totals: sub-lines of a wrapped label are skipped, and the total printed on both sides is total assets (Tata Steel FY16)", async () => {
  const { autofillFromPdfPages } = await import("../../app/sentinel/lib/autofill/pdf");
  const text = [
    "CONSOLIDATED BALANCE SHEET as at 31st March, 2016",
    "As at 31st March, 2016 As at 31st March, 2015",
    "Equity and Liabilities",
    "(1) SHAREHOLDERS' FUNDS",
    "(a) Share capital \t970.24 \t971.41",
    "(b) Reserves and surplus \t27,508.61 \t30,378.00",
    "28,478.85 \t31,349.41",
    "(4) MINORITY INTEREST \t1,654.24 \t1,703.85",
    "(5) NON-CURRENT LIABILITIES",
    "(a) Long-term borrowings \t68,354.09 \t65,675.20",
    "80,265.36 \t77,812.27",
    "(6) CURRENT LIABILITIES",
    "(a) Short-term borrowings \t15,449.88 \t9,598.55",
    "(b) Trade payables",
    "(i) Total outstanding dues of micro enterprises and",
    "small enterprises; and",
    "20.68 \t22.87",
    "(ii) Total outstanding dues of creditors other than",
    "micro enterprises and small enterprises",
    "20,367.57 \t19,166.99",
    "20,388.25 \t19,189.86",
    "(c) Other current liabilities \t14,718.43 \t17,183.11",
    "50,556.56 \t45,971.52",
    "1,60,954.61 \t1,56,836.05",
    "Assets",
    "(8) CURRENT ASSETS",
    "(a) Inventories \t20,355.98 \t25,149.91",
    "47,490.08 \t53,740.14",
    "1,60,954.61 \t1,56,836.05",
  ].join("\n");
  const r = autofillFromPdfPages([{ num: 222, text }]);
  const fy16 = r.periods.find((p) => p.period_end_date === "2016-03-31");
  assert.equal(fy16?.fields.current_liabilities?.value, 50556.56);
  assert.equal(fy16?.fields.total_assets?.value, 160954.61);
  assert.equal(fy16?.fields.total_equity?.value, 28478.85);
});

test("cash flow totals with a step marker, a run-on label and a stray space in the date are read (Alok, Bhushan Steel FY16)", async () => {
  const { autofillFromPdfPages } = await import("../../app/sentinel/lib/autofill/pdf");
  const text = [
    "(` in Lacs)",
    "Year Ended 31.03. 2016 \tYear Ended 31.03.2015",
    "(A) \tCASH FLOW FROM OPERATING ACTIVITIES",
    "Net Profit / (Loss) before tax as per statement of profit and loss \t(357347.32) \t(125821.81)",
    "Cash Flow from Operating Activities \t(19320.11) \t217323.19",
    "Direct Tax Paid (Net of Refund) \t(493.51) \t(124.12)",
    "Net Cash (Used) / Flow in / from Operating",
    "Activities (A)",
    "(19813.62) \t217199.07",
    "(B) \tCASH FLOW FROM INVESTING ACTIVITIES :",
    "Purchase of Fixed Assets \t(75590.39) \t(172043.58)",
  ].join("\n");
  const r = autofillFromPdfPages([{ num: 72, text }]);
  const fy16 = r.periods.find((p) => p.period_end_date === "2016-03-31");
  const fy15 = r.periods.find((p) => p.period_end_date === "2015-03-31");
  assert.equal(fy16?.fields.cash_from_operations?.value, -19813.62);
  assert.equal(fy15?.fields.cash_from_operations?.value, 217199.07);
  assert.equal(fy16?.fields.capex?.value, 75590.39);
});
