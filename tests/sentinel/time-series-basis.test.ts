// The trend series: one point per period, on the company's own comparison basis.
import test from "node:test";
import assert from "node:assert/strict";
import { st, ws } from "./helpers";


test("a time series plots one point per period, on the company's own comparison basis, when both bases are on file", async () => {
  const { buildTimeSeries } = await import("../../app/sentinel/lib/engine");
  const w = ws("t", { comparison_basis: "standalone" });
  const stmts = [
    st("t", { period_label: "FY26", period_end_date: "2026-03-31", basis: "consolidated", revenue_from_operations: 267 }),
    st("t", { period_label: "FY26", period_end_date: "2026-03-31", basis: "standalone", revenue_from_operations: 221 }),
    st("t", { period_label: "FY25", period_end_date: "2025-03-31", basis: "consolidated", revenue_from_operations: 255 }),
  ];
  assert.deepEqual(buildTimeSeries(w, stmts, "revenue_from_operations"), [{ label: "FY25", value: 255 }, { label: "FY26", value: 221 }]); // FY25 has only consolidated, so that is what exists
  assert.deepEqual(buildTimeSeries(w, [...stmts].reverse(), "revenue_from_operations").map((p) => p.value), [255, 221], "row order must not matter");
});
