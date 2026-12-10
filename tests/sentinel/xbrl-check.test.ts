// Comparing a PDF reading with the same company's XBRL reading: matching by end date, converting units, tolerating rounding, and being plain about what is not compared.

import test from "node:test";
import assert from "node:assert/strict";
import { compareReadings, formatReport } from "../../app/sentinel/lib/evaluation/xbrlCheck";
import type { AutofillPeriod, AutofillResult, FieldHit } from "../../app/sentinel/lib/autofill/types";

const hit = (value: number, derived?: string): FieldHit => ({ value, source: "t", confidence: "high", ...(derived ? { derived } : {}) });
const period = (end: string, fields: Record<string, FieldHit>, basis: "consolidated" | "standalone" | null = "consolidated"): AutofillPeriod =>
  ({ key: end, period_type: "FY", period_label: null, period_end_date: end, basis, fields, notes: [], issues: [] }) as AutofillPeriod;
const result = (kind: "pdf" | "xbrl", unit: "INR_CRORE" | "INR_LAKH" | null, periods: AutofillPeriod[]): AutofillResult =>
  ({ kind, unit: { unit, source: "page", evidence: null, ambiguous: false }, periods, notes: [], pages_used: [], layout: null, source_file: "f", key_audit_matters_text: null, annual_report_checks: null, annual_report_notes: null }) as AutofillResult;

test("figures that agree, after converting lakh to crore, are counted as agreeing", () => {
  const x = result("xbrl", "INR_CRORE", [period("2026-03-31", { revenue_from_operations: hit(1200), profit_after_tax: hit(130) })]);
  const p = result("pdf", "INR_LAKH", [period("2026-03-31", { revenue_from_operations: hit(120000), profit_after_tax: hit(13000) })]);
  const r = compareReadings(x, p);
  assert.equal(r.compared, 2);
  assert.equal(r.agree, 2);
  assert.equal(r.differ, 0);
});

test("rounding to the printed unit is tolerated; a real difference is flagged", () => {
  const x = result("xbrl", "INR_CRORE", [period("2026-03-31", { revenue_from_operations: hit(1200.4), total_assets: hit(5000), profit_after_tax: hit(130) })]);
  const p = result("pdf", "INR_CRORE", [period("2026-03-31", { revenue_from_operations: hit(1200), total_assets: hit(5400), profit_after_tax: hit(130) })]);
  const r = compareReadings(x, p);
  assert.equal(r.agree, 2);
  assert.equal(r.differ, 1);
  const bad = r.rows.find((row) => row.verdict === "differ")!;
  assert.equal(bad.field, "total_assets");
  assert.match(formatReport(r), /Differ: 1/);
  assert.match(formatReport(r), /does not say which side is wrong/);
});

test("a line only one file has is counted but is not an error", () => {
  const x = result("xbrl", "INR_CRORE", [period("2026-03-31", { revenue_from_operations: hit(1200), cash_and_equivalents: hit(80) })]);
  const p = result("pdf", "INR_CRORE", [period("2026-03-31", { revenue_from_operations: hit(1200), inventory: hit(300) })]);
  const r = compareReadings(x, p);
  assert.equal(r.compared, 1);
  assert.equal(r.onlyInXbrl, 1);
  assert.equal(r.onlyInPdf, 1);
  assert.equal(r.differ, 0);
});

test("periods are matched by end date; a different basis is not matched; no overlap says so", () => {
  const x = result("xbrl", "INR_CRORE", [period("2026-03-31", { revenue_from_operations: hit(1200) }, "standalone"), period("2025-03-31", { revenue_from_operations: hit(1000) }, "standalone")]);
  const p = result("pdf", "INR_CRORE", [period("2026-03-31", { revenue_from_operations: hit(1500) }, "consolidated"), period("2025-03-31", { revenue_from_operations: hit(1000) }, "standalone")]);
  const r = compareReadings(x, p);
  assert.deepEqual(r.periodsMatched, ["2025-03-31"]);
  assert.deepEqual(r.periodsOnlyInXbrl, ["2026-03-31"]);
  assert.deepEqual(r.periodsOnlyInPdf, ["2026-03-31"]);
  const none = compareReadings(result("xbrl", "INR_CRORE", [period("2026-09-30", { revenue_from_operations: hit(1) })]), result("pdf", "INR_CRORE", [period("2026-03-31", { revenue_from_operations: hit(1) })]));
  assert.equal(none.compared, 0);
  assert.match(none.warnings.join(" "), /No period end date appears in both files/);
});

test("an unreadable unit is said, not hidden, and a derived figure on either side is marked", () => {
  const x = result("xbrl", null, [period("2026-03-31", { ebitda: hit(100, "PBT + finance costs + D&A") })]);
  const p = result("pdf", "INR_CRORE", [period("2026-03-31", { ebitda: hit(100) })]);
  const r = compareReadings(x, p);
  assert.match(r.warnings.join(" "), /XBRL file's unit could not be read/);
  assert.equal(r.rows[0].derived, true);
});
