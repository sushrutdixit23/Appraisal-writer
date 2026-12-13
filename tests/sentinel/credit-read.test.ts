// The credit read: the one summary every export opens with. Findings come before the health score, a healthy score never hides a high finding or a
// breached covenant, and "nothing found" never reads as a clean report.
import test from "node:test";
import assert from "node:assert/strict";
import { serialiseNotes, type AnnualNotes } from "../../app/sentinel/lib/autofill/notes";
import { buildCreditRead, verdictChips, verdictHeadline } from "../../app/sentinel/lib/creditRead";
import { buildForensicMemo } from "../../app/sentinel/lib/forensicMemo";
import { st, ws } from "./helpers";

const W = ws("a", { owner_id: "me", is_public_reference: false, comparison_basis: "consolidated", company_name: "Acme Ltd" });
type F = { note: AnnualNotes["findings"][number]["note"]; id: string; severity: "high" | "medium" | "info"; title: string; page: number };
const notes = (findings: F[]) =>
  serialiseNotes({ read: { ageing: 1, ratios: 1, caro: 5, contingent: 1, maturity: 1, related_parties: 1, disclosures: 0 }, ratios: [], caro_clauses: [], findings: findings.map((f) => ({ ...f, detail: `printed: ${f.title}` })) } as AnnualNotes);
const year = (label: string, end: string, rev: number, over: Record<string, unknown> = {}) =>
  st("a", { period_label: label, period_end_date: end, basis: "consolidated", revenue_from_operations: rev, ebitda: rev * 0.2, profit_before_tax: rev * 0.1, profit_after_tax: rev * 0.08, total_debt: 300, total_equity: 600, current_assets: 500, current_liabilities: 400, ...over });

const fraud: F = { note: "caro", id: "caro_xi", severity: "high", title: "The auditor's CARO answer on fraud is not the clean one (standalone)", page: 437 };
const ageing: F = { note: "ageing", id: "ageing_over_1y", severity: "medium", title: "8.5% of trade receivables is over a year past due", page: 184 };
const TODAY = "2026-12-12";

test("a high finding leads, ahead of a healthy score", () => {
  const stmts = [year("FY25", "2025-03-31", 1000), year("FY26", "2026-03-31", 1300, { annual_report_notes: notes([fraud, ageing]) })];
  const r = buildCreditRead(W, stmts, [], TODAY);
  assert.equal(r.verdict.tone, "attention");
  assert.equal(r.verdict.high, 1);
  assert.equal(r.verdict.medium, 1);
  assert.match(r.verdict.headline, /^Read before relying on the figures: 1 high finding, 1 medium finding\./);
  assert.match(r.verdict.headline, /The figures alone score /);
  assert.equal(r.read_first[0].page, 437);
  assert.equal(r.trend.length, 2);
  assert.equal(r.trend[1].period_label, "FY26");
});

test("a breached covenant alone is enough for the attention tone", () => {
  const stmts = [year("FY26", "2026-03-31", 1300, { annual_report_notes: notes([]) })];
  const r = buildCreditRead(W, stmts, [{ name: "Working capital line", metric: "current_ratio", comparator: "min", limit_value: 1.5 }], TODAY);
  assert.equal(r.verdict.covenants_breached, 1);
  assert.equal(r.verdict.tone, "attention");
  assert.match(r.verdict.headline, /1 covenant breached/);
  assert.equal(r.covenants[0].status_label, "Breached");
});

test("nothing found is never called clean, and areas not read are counted", () => {
  const v = verdictHeadline({ high: 0, medium: 0, covenants_breached: 0, covenants_tight: 0, not_read: 2, figures: "healthy" });
  assert.equal(v.tone, "clear");
  assert.doesNotMatch(v.headline, /\bclean\b(?! result)/);
  assert.match(v.headline, /2 areas could not be read, which is not a clean result/);
});

test("the memo opens with the same verdict the PDF and the deck use", () => {
  const stmts = [year("FY26", "2026-03-31", 1300, { annual_report_notes: notes([fraud]) })];
  const memo = buildForensicMemo(W, stmts, [], TODAY)!;
  const first = memo.sections[0].blocks[0];
  assert.ok(first.kind === "paragraph");
  assert.equal(first.text, buildCreditRead(W, stmts, [], TODAY).verdict.headline);
});

test("the Overview strip's counts: findings first, zeros said in words, the figures' score last", () => {
  const stmts = [year("FY25", "2025-03-31", 1000), year("FY26", "2026-03-31", 1300, { annual_report_notes: notes([fraud, ageing]) })];
  const chips = verdictChips(buildCreditRead(W, stmts, [], TODAY));
  assert.deepEqual(chips.map((c) => c.key), ["high", "medium", "covenants", "not_read", "figures"]);
  assert.equal(chips[0].text, "1 high finding");
  assert.equal(chips[0].colour, "oxblood");
  assert.equal(chips[1].text, "1 medium finding");
  assert.equal(chips[2].text, "No covenants on file");
  assert.match(chips[4].text, /^Figures alone: /);

  const quiet = verdictChips(buildCreditRead(W, [year("FY26", "2026-03-31", 1300, { annual_report_notes: notes([]) })], [], TODAY));
  assert.equal(quiet[0].text, "No high findings");
  assert.equal(quiet[0].colour, "inkSoft");

  const breached = verdictChips(buildCreditRead(W, [year("FY26", "2026-03-31", 1300, { annual_report_notes: notes([]) })], [{ name: "Working capital line", metric: "current_ratio", comparator: "min", limit_value: 1.5 }], TODAY));
  assert.equal(breached[2].text, "1 breached of 1 covenant");
  assert.equal(breached[2].colour, "oxblood");
});
