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
