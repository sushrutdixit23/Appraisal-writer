// A balance-sheet heading followed by its numbered items: "a) Financial Liabilities" over "(i) Borrowings 18 41,712.79 40,912.08" (KPI Green FY24, Sintex FY20,
// Gammon FY18). The item line is its own row; joining it to the heading above hid the borrowings, so total debt was not read at all.

import { test } from "node:test";
import assert from "node:assert/strict";
import { joinWrappedLines } from "../../app/sentinel/lib/autofill/pdf";

test("wrapped lines: an item that opens with its own marker is not joined to the heading above it", () => {
  const out = joinWrappedLines(["a) Financial Liabilities", "(i) Borrowings \t18 \t41,712.79 \t40,912.08", "(ii) Lease liabilities \t19 \t20,461.62 \t15,434.53"]);
  assert.deepEqual(out, ["a) Financial Liabilities", "(i) Borrowings \t18 \t41,712.79 \t40,912.08", "(ii) Lease liabilities \t19 \t20,461.62 \t15,434.53"]);
});

test("wrapped lines: a label that really runs on to the next line is still joined", () => {
  const out = joinWrappedLines(["Total outstanding dues of creditors other", "than micro and small enterprises \t12,785.34 \t14,225.61"]);
  assert.equal(out.length, 1);
  assert.match(out[0], /^Total outstanding dues of creditors other than micro/);
});
