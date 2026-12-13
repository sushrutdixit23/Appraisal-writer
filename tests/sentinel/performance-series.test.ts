import { test } from "node:test";
import assert from "node:assert/strict";
import { festiveWindow, growth, movingAverage12, ratio, sameMonthLastYear, sumMonths, trailingFourQuarters, ttm, ytd, ytdVsLastYtd, type Monthly } from "../../app/sentinel/lib/performance/series";

const months = (start: string, values: (number | null)[]): Monthly => {
  const m: Monthly = new Map();
  let [y, mo] = start.split("-").map(Number);
  for (const v of values) {
    m.set(`${y}-${String(mo).padStart(2, "0")}`, v);
    mo++; if (mo > 12) { mo = 1; y++; }
  }
  return m;
};

test("growth and ratio never turn a blank into zero", () => {
  assert.equal(growth(110, 100)?.toFixed(2), "0.10");
  assert.equal(growth(null, 100), null);
  assert.equal(growth(100, 0), null);
  assert.equal(growth(100, -5), null);
  assert.equal(ratio(1, 0), null);
  assert.equal(ratio(null, 4), null);
});

test("TTM, moving average and same month last year need every month", () => {
  const s = months("2025-04", Array.from({ length: 24 }, (_, i) => 100 + i));
  assert.equal(ttm(s, "2027-03"), Array.from({ length: 12 }, (_, i) => 112 + i).reduce((a, b) => a + b, 0));
  assert.equal(movingAverage12(s, "2027-03"), ttm(s, "2027-03")! / 12);
  assert.equal(sameMonthLastYear(s, "2027-03")?.toFixed(4), (123 / 111 - 1).toFixed(4));
  const gap = new Map(s); gap.set("2026-10", null);
  assert.equal(ttm(gap, "2027-03"), null);
  assert.equal(sumMonths(gap, "2026-10", 2), null);
  assert.equal(sumMonths(s, "2026-10", 2), 118 + 117);
});

test("YTD follows the fiscal year and compares like months", () => {
  const s = months("2025-04", Array.from({ length: 18 }, () => 10));
  const r = ytd(s, "2026-09", 4);
  assert.deepEqual(r, { value: 60, months: 6 });
  assert.equal(ytdVsLastYtd(s, "2026-09", 4), 0);
});

test("festive window is October and November against the year before", () => {
  const s = months("2025-10", [50, 70, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 66, 88]);
  const f = festiveWindow(s, 2026);
  assert.equal(f.value, 154);
  assert.equal(f.prior, 120);
  assert.equal(f.growth?.toFixed(4), (154 / 120 - 1).toFixed(4));
});

test("trailing four quarters need all four", () => {
  const q = new Map<string, number | null>([["2026-03-31", 10], ["2026-06-30", 11], ["2026-09-30", 12], ["2026-12-31", 13]]);
  assert.equal(trailingFourQuarters(q, "2026-12-31"), 46);
  assert.equal(trailingFourQuarters(q, "2026-09-30"), null);
});
