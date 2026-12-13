import { test } from "node:test";
import assert from "node:assert/strict";
import { readGstr3b } from "../../app/sentinel/lib/docs/gstr3b";
import type { RawFile } from "../../app/sentinel/lib/docs/types";
import { buildGstBridge } from "../../app/sentinel/lib/performance/gstBridge";
import { buildGstMonthly, type StoredFact } from "../../app/sentinel/lib/performance/monthly";
import type { FinancialStatement } from "../../app/sentinel/lib/types";
import { GSTIN_KA, GSTIN_MH, GSTIN_OTHER_PAN, json3b } from "./fixtures/gst/make";

let doc = 0;
function stored(objs: unknown[], savedAt = "2026-12-01T00:00:00Z"): StoredFact[] {
  const text = JSON.stringify(objs);
  const file: RawFile = { buffer: Buffer.from(text), filename: "x.json", mimeType: "application/json", kind: "json", text };
  const id = `d${++doc}`;
  return readGstr3b(file).facts.map((f) => ({ ...f, document_id: id, saved_at: savedAt }));
}
// Two GSTINs, April 2024 to March 2026; Maharashtra 10 lakh a month growing 1% a month, Karnataka 2 lakh flat.
const months = Array.from({ length: 24 }, (_, i) => ({ y: 2024 + Math.floor((3 + i) / 12), m: ((3 + i) % 12) + 1, i }));
const mh = months.map(({ y, m, i }) => json3b(GSTIN_MH, y, m, Math.round(1_000_000 * 1.01 ** i), m === 7 && y === 2025 ? { late: 50 } : {}));
const ka = months.map(({ y, m }) => json3b(GSTIN_KA, y, m, 200_000));

test("GSTINs add up month by month; same month last year, TTM, YTD and festive season", () => {
  const g = buildGstMonthly([...stored(mh), ...stored(ka)], 4);
  assert.equal(g.gstins.length, 2);
  assert.deepEqual(g.pans, ["ZZQPX1234K"]);
  assert.equal(g.rows.length, 24);
  const mar26 = g.rows.find((r) => r.month === "2026-03")!;
  assert.equal(mar26.turnover, Math.round(1_000_000 * 1.01 ** 23) + 200_000);
  assert.equal(mar26.same_month_ly?.toFixed(4), ((Math.round(1_000_000 * 1.01 ** 23) + 200_000) / (Math.round(1_000_000 * 1.01 ** 11) + 200_000) - 1).toFixed(4));
  assert.equal(mar26.ytd_months, 12);
  assert.equal(mar26.ttm, mar26.ytd);
  assert.ok(mar26.sales_incl_tax! > mar26.turnover!);
  assert.equal(g.rows[0].same_month_ly, null);
  assert.equal(g.rows[10].ttm, null);
  assert.ok(g.festive.find((f) => f.year === 2025)?.growth != null);
  const fee = g.findings.find((f) => f.id === "gst.late_fee.2026")!;
  assert.equal(fee.severity, "medium");
  assert.match(fee.detail, /Jul 2025/);
});

test("a gap in one GSTIN blanks that month's total and is a finding", () => {
  const gappy = ka.filter((_, i) => i !== 14 && i !== 15 && i !== 16);
  const g = buildGstMonthly([...stored(mh), ...stored(gappy)], 4);
  const jun25 = g.rows.find((r) => r.month === "2025-06")!;
  assert.equal(jun25.turnover, null);
  assert.equal(jun25.by_gstin[GSTIN_MH] != null, true);
  const gap = g.findings.find((f) => f.id === `gst.gaps.${GSTIN_KA}`)!;
  assert.equal(gap.severity, "high");
  assert.equal(g.rows.find((r) => r.month === "2026-03")!.ttm, null);
});

test("several PANs is a high finding; two returns for one month take the later one", () => {
  const g = buildGstMonthly([...stored(mh.slice(0, 2)), ...stored([json3b(GSTIN_OTHER_PAN, 2024, 4, 5)])], 4);
  assert.equal(g.findings.find((f) => f.id === "gst.several_pans")?.severity, "high");
  const again = buildGstMonthly([...stored([json3b(GSTIN_MH, 2024, 4, 100)], "2026-01-01"), ...stored([json3b(GSTIN_MH, 2024, 4, 999)], "2026-02-01")], 4);
  assert.equal(again.rows[0].turnover, 999);
  assert.ok(again.findings.some((f) => f.id.startsWith("gst.clash")));
});

const ws = { id: "w1", currency_unit: "crore", fiscal_year_start_month: 4, comparison_basis: "standalone" as const };
const fy = (label: string, end: string, revenueCrore: number, basis: "standalone" | "consolidated" = "standalone") =>
  ({ workspace_id: "w1", period_type: "FY", period_label: label, period_end_date: end, basis, revenue_from_operations: revenueCrore } as FinancialStatement);

test("books against GST: full years compared on the standalone basis, a part year is not read", () => {
  const g = buildGstMonthly([...stored(mh), ...stored(ka)], 4);
  const gst26 = [...g.series.entries()].filter(([m]) => m >= "2025-04").reduce((a, [, v]) => a + (v ?? 0), 0);
  const books = (gst26 * 1.3) / 1e7; // books 30% above GST
  const b = buildGstBridge(ws, [fy("FY26", "2026-03-31", books), fy("FY26", "2026-03-31", 999, "consolidated"), fy("FY27", "2027-03-31", 5)], g.series);
  const y = b.years.find((x) => x.label === "FY26")!;
  assert.equal(y.basis, "standalone");
  assert.equal(y.months_on_file, 12);
  assert.equal(y.gap_pct?.toFixed(3), (0.3 / 1.3).toFixed(3));
  assert.equal(b.findings.find((f) => f.id === "gst.gap.FY26")?.severity, "medium");
  assert.equal(y.bridge?.steps.length, 3);
  assert.equal(y.bridge?.reconciled, false);
  assert.equal(b.years.find((x) => x.label === "FY27"), undefined); // no GST months in FY27
  const part = buildGstBridge(ws, [fy("FY26", "2026-03-31", books)], buildGstMonthly(stored(mh.slice(12, 20)), 4).series);
  assert.equal(part.years[0].gst_turnover, null);
  assert.equal(part.findings[0].state, "not_read");
});
