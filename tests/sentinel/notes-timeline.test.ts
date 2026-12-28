// The run of a warning across every year on file. The behaviour under test is that a year nobody read never looks like a clean year.

import test from "node:test";
import assert from "node:assert/strict";
import { buildNotesTimeline, patternLine } from "../../app/sentinel/lib/notesTimeline";
import { st, ws } from "./helpers";

const W = ws("a", { comparison_basis: "consolidated" });
const READ_ALL = { ageing: 1, ratios: 1, caro: 1, contingent: 1, maturity: 1, related_parties: 1, disclosures: 1 };
type F = [note: string, id: string, sev: "h" | "m" | "i", title: string];
const year = (yy: number, fs: F[] | null, read: Record<string, number> = READ_ALL, over = {}) => st("a", {
  period_label: `FY${yy}`, period_end_date: `20${yy}-03-31`,
  annual_report_notes: fs ? JSON.stringify({ v: 1, r: read, f: fs.map(([n, i, s, t], k) => ({ n, i, s, t, d: "as printed", p: 100 + k })) }) : null, ...over,
});
const AGE = (pct: number): F => ["ageing", "ageing_over_1y", "m", `${pct}% of trade receivables has been outstanding over a year past its due date`];
const row = (t: ReturnType<typeof buildNotesTimeline>, key: string) => t!.rows.find((r) => r.key === key)!;

test("one check is one row whatever its figure, with the figure and page of each year", () => {
  const t = buildNotesTimeline(W, [year(26, [AGE(8.5)]), year(24, [AGE(3.4)]), year(25, [AGE(5.1)])]);
  assert.deepEqual(t!.years.map((y) => y.label), ["FY24", "FY25", "FY26"]);
  assert.equal(t!.rows.length, 1);
  assert.deepEqual(t!.rows[0].cells.map((c) => c.state === "raised" && c.figure), [3.4, 5.1, 8.5]);
  assert.equal(t!.rows[0].run, 3);
  assert.equal(patternLine(t!.rows[0], t!.years), "Raised in all 3 years read.");
});

test("a note that was not read, a year with no report, and a missing year are three different gaps, and none is 'not raised'", () => {
  const t = buildNotesTimeline(W, [year(21, [AGE(3)]), year(22, [], { ...READ_ALL, ageing: 0 }), year(23, null), year(25, []), year(26, [AGE(9)])]);
  assert.deepEqual(t!.years.map((y) => y.label), ["FY21", "FY22", "FY23", "FY24", "FY25", "FY26"]);
  assert.deepEqual(t!.rows[0].cells.map((c) => c.state), ["raised", "not_read", "no_report", "no_report", "not_raised", "raised"]);
  assert.deepEqual([t!.rows[0].raised, t!.rows[0].readable, t!.rows[0].run, t!.rows[0].pattern], [2, 3, 1, "returned"]);
  assert.equal(patternLine(t!.rows[0], t!.years), "Went away and came back: raised in 2 of 3 years read; 3 years not read.");
});

test("an unread year ends the run: nobody knows whether the warning was there", () => {
  const t = buildNotesTimeline(W, [year(24, [AGE(3)]), year(25, [], { ...READ_ALL, ageing: 0 }), year(26, [AGE(9)])]);
  assert.equal(t!.rows[0].run, 1);
  assert.equal(patternLine(t!.rows[0], t!.years), "Raised in all 2 years read; 1 year not read.");
});

test("the CARO default question is one row across the 2016 and 2020 Orders", () => {
  const t = buildNotesTimeline(W, [year(20, [["caro", "caro16_viii", "h", "Default (2016)"]]), year(21, [["caro", "caro_ix", "h", "Default (2020)"]]), year(22, [])]);
  assert.equal(t!.rows.length, 1);
  assert.equal(t!.rows[0].pattern, "gone");
  assert.equal(patternLine(t!.rows[0], t!.years), "Last raised in FY21; read since and not there.");
});

test("two contingent liabilities stay apart; the worst of two findings under one check stands for the year, with the count", () => {
  const tax: F = ["contingent", "contingent", "m", "Contingent liability - tax demands: 506 crore"], gtee: F = ["contingent", "contingent", "m", "Contingent liability - guarantees: 90 crore"];
  const t = buildNotesTimeline(W, [year(24, []), year(25, [tax]), year(26, [tax, gtee, AGE(5), ["ageing", "ageing_over_1y", "h", "31% of trade receivables has been outstanding over a year"]])]);
  assert.equal(t!.rows.filter((r) => r.key.startsWith("contingent:")).length, 2);
  const c = row(t, "ageing:ageing_over_1y").cells[2];
  assert.deepEqual(c.state === "raised" && [c.severity, c.figure, c.count], ["high", 31, 2]);
});

test("information items are left out, one basis is used, and fewer than three years or two reports is no timeline", () => {
  const info: F = ["ratios", "ratio_current_ratio", "i", "Current ratio moved down 29%"];
  assert.equal(buildNotesTimeline(W, [year(24, [info]), year(25, [info]), year(26, [info])])!.rows.length, 0);
  const t = buildNotesTimeline(W, [year(24, []), year(25, []), year(26, []), year(26, [AGE(50)], READ_ALL, { basis: "standalone" })]);
  assert.equal(t!.rows.length, 0);
  assert.equal(buildNotesTimeline(W, [year(25, [AGE(1)]), year(26, [AGE(2)])]), null);
  assert.equal(buildNotesTimeline(W, [year(24, null), year(25, null), year(26, [AGE(2)])]), null);
});

test("a new warning is called new only against the years that were read, and its figure keeps its unit", () => {
  const t = buildNotesTimeline(W, [year(23, [], { ...READ_ALL, ageing: 0 }), year(24, []), year(25, []), year(26, [AGE(8.5)])]);
  assert.equal(patternLine(t!.rows[0], t!.years), "First raised in FY26, and not in the earlier years read; 1 year not read.");
  const c = t!.rows[0].cells[3];
  assert.equal(c.state === "raised" && c.figure_text, "8.5%");
});

test("years typed in after the last report, or before the first, are not drawn as missing reports", () => {
  assert.equal(buildNotesTimeline(W, [year(25, [AGE(1)]), year(26, [AGE(2)]), year(27, null), year(28, null), year(41, null)]), null);
  const t = buildNotesTimeline(W, [year(20, null), year(23, [AGE(1)]), year(25, []), year(26, [AGE(2)]), year(27, null)]);
  assert.deepEqual(t!.years.map((y) => [y.label, y.has_report]), [["FY23", true], ["FY24", false], ["FY25", true], ["FY26", true]]);
  assert.equal(t!.rows[0].run, 1);
});
