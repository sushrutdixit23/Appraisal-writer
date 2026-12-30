// Amendment (l): the plain checks Sentinel has to beat. The in-sample numbers below are the ones the amendment records, worked out on the 37 reports'
// fixture before any PROTOCOL-v2 report was read; a change to them needs a new amendment.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { baselineFlags } from "../../app/sentinel/lib/evaluation/baseline";
import { summariseBacktest, type BacktestRow } from "../../app/sentinel/lib/evaluation/notesScorecard";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

type Row = { file: string; label: "case" | "control"; not_counted: boolean; lender: boolean; cur: FinancialStatement | null };
const rows = (JSON.parse(readFileSync(join(process.cwd(), "tests", "sentinel", "fixtures", "early-inputs.json"), "utf-8")) as { rows: Row[] }).rows.filter((r) => !r.not_counted);

test("a lender, a quarter or no statement gets no plain check", () => {
  const cur = rows.find((r) => r.cur && !r.lender)!.cur!;
  assert.deepEqual(baselineFlags(cur, true), { icr: null, altman: null, either: null });
  assert.deepEqual(baselineFlags({ ...cur, period_type: "Q1" } as unknown as FinancialStatement, false), { icr: null, altman: null, either: null });
  assert.deepEqual(baselineFlags(null, false), { icr: null, altman: null, either: null });
});

test("interest cover below one flags; the same year above one does not", () => {
  const cur = rows.find((r) => r.cur && !r.lender && (r.cur.finance_costs ?? 0) > 0)!.cur!;
  const fc = cur.finance_costs!;
  const low = { ...cur, profit_before_tax: -fc / 2 } as FinancialStatement; // EBIT half of finance costs
  const high = { ...cur, profit_before_tax: fc * 3 } as FinancialStatement; // EBIT four times finance costs
  assert.equal(baselineFlags(low, false).icr, true);
  assert.equal(baselineFlags(high, false).icr, false);
  assert.equal(baselineFlags(low, false).either, true);
});

test("the in-sample record amendment (l) writes down", () => {
  const n = (label: string, f: (r: Row) => boolean | null) => rows.filter((r) => r.label === label && f(r) === true).length;
  const icr = (r: Row) => baselineFlags(r.cur, r.lender).icr;
  const altman = (r: Row) => baselineFlags(r.cur, r.lender).altman;
  assert.equal(n("case", icr), 8);
  assert.equal(n("control", icr), 3);
  // Altman's Z'' needs retained earnings, which the statement reader does not split out of other equity in these reports, so it is never worked out.
  assert.equal(rows.filter((r) => altman(r) != null).length, 0);
});

test("the summary counts a check that cannot be worked out apart, and what Sentinel adds over it", () => {
  const r = (file: string, label: "case" | "control", flagged: boolean, early: boolean, icr: boolean | null, before?: "one" | "two"): BacktestRow =>
    ({ file, label, high: flagged ? 1 : 0, medium: 0, flagged, top: null, not_read: [], early_v4: early, baseline_icr: icr, baseline_altman: null, baseline_either: icr, before });
  const s = summariseBacktest([r("a", "case", true, true, false, "one"), r("b", "case", true, false, true, "two"), r("c", "case", false, false, true, "one"), r("d", "case", false, false, null, "two"),
    r("x", "control", false, false, true), r("y", "control", true, false, null)]);
  assert.equal(s.baselines.icr.catch.flagged, 2);
  assert.equal(s.baselines.icr.catch.n, 4);
  assert.equal(s.baselines.icr.false_alarm.flagged, 1);
  assert.deepEqual(s.baselines.icr.not_worked_out, { cases: 1, controls: 1 });
  assert.deepEqual(s.baselines.icr.vs_flagged, { adds: ["a"], misses: ["c"] });
  assert.deepEqual(s.baselines.icr.vs_early_v4, { adds: ["a"], misses: ["b", "c"] });
  assert.deepEqual(s.by_before.map((x) => [x.before, x.flagged.flagged, x.flagged.n]), [["one", 1, 2], ["two", 1, 2]]);
});
