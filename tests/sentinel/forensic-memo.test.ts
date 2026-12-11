// The forensic memo: the reading brief as a document. It states what the brief states (page, printed words, reasons, what was not read), lists every
// finding rather than the page's top five, leaves the conclusion to the analyst, and carries no rating.
import test from "node:test";
import assert from "node:assert/strict";
import { serialiseNotes, type AnnualNotes } from "../../app/sentinel/lib/autofill/notes";
import { BRIEF_LIMIT, buildReadingBrief } from "../../app/sentinel/lib/readingBrief";
import { buildForensicMemo, MEMO_BANNER } from "../../app/sentinel/lib/forensicMemo";
import { st, ws } from "./helpers";

const W = ws("a", { owner_id: "me", is_public_reference: false, comparison_basis: "consolidated", company_name: "Acme Ltd" });
type F = { note: AnnualNotes["findings"][number]["note"]; id: string; severity: "high" | "medium" | "info"; title: string; page: number };
const notes = (read: Partial<AnnualNotes["read"]>, findings: F[]) =>
  serialiseNotes({ read: { ageing: 0, ratios: 0, caro: 0, contingent: 0, maturity: 0, related_parties: 0, ...read }, ratios: [], caro_clauses: [], findings: findings.map((f) => ({ ...f, detail: `printed: ${f.title}` })) } as AnnualNotes);
const fy = (n: string | null) => st("a", { period_label: "FY26", period_end_date: "2026-03-31", basis: "consolidated", annual_report_notes: n });
const text = (m: NonNullable<ReturnType<typeof buildForensicMemo>>) => JSON.stringify(m.sections);

test("no annual statement: no memo", () => {
  assert.equal(buildForensicMemo(W, [], [], "2026-12-10"), null);
});

test("findings appear in the brief's order, with page, printed words and reasons", () => {
  const fs: F[] = [
    { note: "contingent", id: "contingent", severity: "medium", title: "Contingent liability - claims: 1,944 crore", page: 262 },
    { note: "caro", id: "caro_xi", severity: "high", title: "The auditor's CARO answer on fraud is not the clean one (standalone)", page: 437 },
  ];
  const stmts = [fy(notes({ contingent: 1, caro: 5 }, fs))];
  const brief = buildReadingBrief(W, stmts, [], "2026-12-10")!;
  const memo = buildForensicMemo(W, stmts, [], "2026-12-10")!;
  assert.equal(memo.title, "Acme Ltd: forensic memo, FY26");
  assert.equal(memo.banner, MEMO_BANNER);
  const table = memo.sections[0].blocks.find((b) => b.kind === "table");
  assert.ok(table && table.kind === "table");
  assert.deepEqual(table.table.rows.map((r) => [r[0], r[5]]), brief.items.map((i) => [String(i.rank), String(i.page)]));
  assert.equal(table.table.rows[0][1], brief.items[0].title);
  assert.match(text(memo), /As printed: /);
  assert.match(text(memo), /PDF page 262/);
  assert.match(text(memo), /High severity/);
});

test("it lists every finding, not just the project page's top five", () => {
  const many: F[] = Array.from({ length: 8 }, (_, i) => ({ note: "contingent" as const, id: "contingent", severity: "medium" as const, title: `Contingent liability - matter ${i}: ${100 + i} crore`, page: 50 + i }));
  const stmts = [fy(notes({ contingent: 8 }, many))];
  assert.equal(buildReadingBrief(W, stmts, [], "2026-12-10")!.items.length, BRIEF_LIMIT);
  const memo = buildForensicMemo(W, stmts, [], "2026-12-10")!;
  const table = memo.sections[0].blocks.find((b) => b.kind === "table")!;
  assert.ok(table.kind === "table" && table.table.rows.length === 8);
});

test("what was not read is listed, the conclusion is left blank for the analyst, and there is no rating or recommendation", () => {
  const memo = buildForensicMemo(W, [fy(notes({ contingent: 1 }, [{ note: "contingent", id: "contingent", severity: "medium", title: "Contingent liability - claims: 10 crore", page: 9 }]))], [], "2026-12-10")!;
  const headings = memo.sections.map((s) => s.heading);
  assert.deepEqual(headings, ["Where to start", "Findings by category", "Each finding, in the filing's own words", "What was not read", "Analyst conclusion", "Sign-off", "Basis and limits", "How this memo was made"]);
  const t = text(memo);
  assert.match(t, /not recognised in the FY26 report/);
  assert.match(t, /To be written by the analyst/);
  assert.match(t, /Precision and recall of these rules have not been measured/);
  assert.ok(!/\b(buy|sell|hold|recommend(ed|ation)? to|rating of|target price)\b/i.test(t.replace(/gives no rating, view or recommendation/, "")), "the memo must not carry a rating or recommendation");
});

test("a company whose report was never read gets a memo that says so, not a clean one", () => {
  const memo = buildForensicMemo(W, [fy(null)], [], "2026-12-10")!;
  assert.match(text(memo), /blind spot, not clean/);
});
