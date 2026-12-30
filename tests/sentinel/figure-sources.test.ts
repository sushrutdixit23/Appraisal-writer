// Where each figure came from (lib/figureSources.ts) and return on equity taken apart (lib/credit/dupontView.ts), on the rows the
// importer stores and on the 35 report companies of the seed.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { bridgeLines, describeStored, figureSources, parseLines, sourceCounts, type StoredSource } from "../../app/sentinel/lib/figureSources";
import { biggestMover, dupontYears } from "../../app/sentinel/lib/credit/dupontView";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

const seed = JSON.parse(fs.readFileSync(join(process.cwd(), "tests", "sentinel", "e2e", "report-seed.json"), "utf8")).tables as {
  sentinel_statements: FinancialStatement[]; sentinel_field_sources: StoredSource[]; sentinel_workspaces: { id: string; company_name: string }[];
};

test("a read figure gives its page, the line as printed and the figures printed on it", () => {
  assert.deepEqual(parseLines("p.135 | Revenue from Operations (net) | 13,040.90  24,153.06"), [{ page: 135, line: "Revenue from Operations (net)", printed: "13,040.90  24,153.06" }]);
  const d = describeStored("rules", "Read from p.135 | Revenue from Operations (net) | 13,040.90  24,153.06");
  assert.equal(d.how, "read");
  assert.equal(d.lines[0].page, 135);
});

test("a worked-out figure gives its method and every line it was built from", () => {
  const d = describeStored("derived", "Worked out: profit before tax + finance costs (EBITDA is not printed). From p.135 | VII Profit before tax | (5,674.33)  471.05 ; p.135 | Finance costs | 24  2,690.54  3,512.72");
  assert.equal(d.how, "worked_out");
  assert.equal(d.method, "profit before tax + finance costs (EBITDA is not printed)");
  assert.deepEqual(d.lines.map((l) => l.line), ["VII Profit before tax", "Finance costs"]);
});

test("a hand correction and an AI reading say so; a figure with no stored row says no source is on file", () => {
  assert.equal(describeStored("typed", "Corrected by hand against p.221").how, "typed");
  assert.equal(describeStored("ai", "Read by an AI model from p.5").how, "ai");
  const s = { id: "s1", revenue_from_operations: 100, profit_after_tax: 9, ebitda: null } as unknown as FinancialStatement;
  const rows = figureSources(s, [{ statement_id: "s1", field: "revenue_from_operations", kind: "rules", detail: "Read from p.3 | Revenue | 100" }, { statement_id: "other", field: "profit_after_tax", kind: "rules", detail: "Read from p.9 | Profit | 9" }]);
  assert.deepEqual(rows.map((r) => [r.field, r.how]), [["revenue_from_operations", "read"], ["profit_after_tax", "none"]]);
  assert.deepEqual(sourceCounts(rows), { read: 1, worked_out: 0, ai: 0, typed: 0, none: 1 });
});

test("a printed line a sum needed is shown with its check and page", () => {
  const s = { extraction_notes: "Sum bridge (profit): 3769 | profit before tax from discontinued operations, which the printed profit before tax includes | p.113" } as unknown as FinancialStatement;
  assert.deepEqual(bridgeLines(s), [{ check: "Profit before tax", value: 3769, what: "profit before tax from discontinued operations, which the printed profit before tax includes", page: 113 }]);
});

test("the seed: every read figure of the 35 report companies has a page and a printed line, and the pages are in the report", () => {
  let read = 0;
  for (const s of seed.sentinel_statements) {
    const rows = figureSources(s, seed.sentinel_field_sources);
    for (const r of rows.filter((x) => x.how === "read" || x.how === "worked_out")) {
      if (r.how === "read") read++;
      assert.ok(r.lines.length > 0 || r.method, `${s.source_file} ${s.period_label} ${r.field}: no line`);
      for (const l of r.lines) assert.ok(l.page != null && l.page > 0 && l.line.length > 0, `${s.source_file} ${s.period_label} ${r.field}: ${JSON.stringify(l)}`);
    }
  }
  assert.ok(read > 2000, `${read} read figures`);
  // Shriram Transport's copy cannot be read, so only its hand corrections have a source.
  const shriram = seed.sentinel_workspaces.find((w) => /Shriram/.test(w.company_name))!;
  const typed = seed.sentinel_field_sources.filter((f) => f.statement_id && seed.sentinel_statements.some((s) => s.id === f.statement_id && s.workspace_id === shriram.id));
  assert.ok(typed.length > 0 && typed.every((f) => f.kind === "typed"));
});

const fy = (label: string, end: string, rev: number, pat: number, assets: number, equity: number) =>
  ({ id: label, workspace_id: "w", period_type: "FY", period_label: label, period_end_date: end, basis: "consolidated", revenue_from_operations: rev, profit_after_tax: pat, total_assets: assets, total_equity: equity } as unknown as FinancialStatement);

test("DuPont: margin x turnover x leverage equals the return on equity, year by year, on averages where the year before is on file", () => {
  const years = dupontYears([fy("FY25", "2025-03-31", 1000, 80, 1000, 500), fy("FY26", "2026-03-31", 1200, 90, 1400, 500)], "w", "consolidated");
  assert.equal(years.length, 2);
  const [a, b] = years;
  assert.equal(a.equity_multiplier, 2); // year-end balances: no year before
  assert.equal(b.asset_turnover, 1200 / 1200); // average of 1000 and 1400
  for (const y of years) assert.ok(Math.abs(y.net_margin * y.asset_turnover * y.equity_multiplier - y.return_on_equity) < 1e-12);
  const m = biggestMover(a, b)!;
  assert.equal(m.part, "equity_multiplier"); // leverage 2.0 -> 2.4 moved it most; margin 8.0% -> 7.5%, turnover 1.0 -> 1.0
  assert.ok(m.up);
});

test("DuPont: a loss year is shown but not split, and a year two years earlier is not averaged in", () => {
  const years = dupontYears([fy("FY23", "2023-03-31", 1000, 80, 1000, 500), fy("FY25", "2025-03-31", 1000, -50, 1000, 500)], "w", "consolidated");
  assert.equal(years[1].asset_turnover, 1); // not averaged with FY23
  assert.equal(biggestMover(years[0], years[1]), null);
});

test("DuPont on the seed: every report company year with the four figures takes apart with no NaN", () => {
  let n = 0;
  for (const w of seed.sentinel_workspaces) for (const basis of ["consolidated", "standalone"]) for (const y of dupontYears(seed.sentinel_statements, w.id, basis, 99)) {
    n++;
    for (const v of [y.net_margin, y.asset_turnover, y.equity_multiplier, y.return_on_equity]) assert.ok(Number.isFinite(v), `${w.company_name} ${y.label}`);
  }
  assert.ok(n > 40, `${n} years`);
});
