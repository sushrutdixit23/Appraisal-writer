import test from "node:test";
import assert from "node:assert/strict";
import { NOTE_KINDS } from "../../app/sentinel/lib/autofill/notes";
import { nothingMeasured, OUTSIDE_PRECISION, precisionLine, type OutsidePrecision } from "../../app/sentinel/lib/evaluation/measuredAccuracy";

test("today no reader has an outside accuracy figure, and the product says so rather than showing one", () => {
  assert.equal(nothingMeasured(), true);
  for (const k of NOTE_KINDS) assert.equal(OUTSIDE_PRECISION[k], null);
  assert.match(precisionLine("caro"), /not yet measured by anyone outside the project/);
});

test("a measured reader shows its figure with the interval, the reviewer's role and the date", () => {
  const table = Object.fromEntries(NOTE_KINDS.map((k) => [k, null])) as Record<(typeof NOTE_KINDS)[number], OutsidePrecision | null>;
  table.caro = { right: 17, marked: 19, low: 0.69, high: 0.97, reviewer_role: "a chartered accountant", reviewed_on: "2027-01-10" };
  assert.equal(nothingMeasured(table), false);
  assert.equal(precisionLine("caro", table), "Accuracy: 89% right (17 of 19 marked; 95% interval 69% to 97%), marked by a chartered accountant on 2027-01-10.");
  assert.match(precisionLine("ageing", table), /not yet measured/);
});
