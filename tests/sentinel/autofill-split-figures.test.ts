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
