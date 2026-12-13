// The credit-file steps are read from what is on file: nothing is "done" because someone ticked it.
import test from "node:test";
import assert from "node:assert/strict";
import { serialiseNotes, type AnnualNotes } from "../../app/sentinel/lib/autofill/notes";
import { creditFileSteps } from "../../app/sentinel/lib/creditFile";
import { st } from "./helpers";

const notes = serialiseNotes({ read: { ageing: 1, ratios: 0, caro: 0, contingent: 0, maturity: 0, related_parties: 0, disclosures: 0 }, ratios: [], caro_clauses: [], findings: [] } as AnnualNotes);
const state = (i: Parameters<typeof creditFileSteps>[0]) => Object.fromEntries(creditFileSteps(i).map((s) => [s.id, s.state]));

test("an empty company: everything to do, and no finding step is called done", () => {
  assert.deepEqual(state({ workspaceId: "w", statements: [], findings: { listed: 0, decided: 0 }, covenants: 0 }), { figures: "todo", report: "todo", findings: "todo", covenants: "todo", memo: "todo" });
});

test("figures only, then notes only, then findings partly decided", () => {
  const plain = st("w", {});
  assert.equal(state({ workspaceId: "w", statements: [plain], findings: { listed: 0, decided: 0 }, covenants: 0 }).report, "todo");
  const withNotes = st("w", { annual_report_notes: notes });
  const s = state({ workspaceId: "w", statements: [withNotes], findings: { listed: 3, decided: 1 }, covenants: 2 });
  assert.equal(s.report, "partial"); // the auditor's report was not read
  assert.equal(s.findings, "partial");
  assert.equal(s.covenants, "done");
  assert.equal(state({ workspaceId: "w", statements: [withNotes], findings: { listed: 3, decided: 3 }, covenants: 0 }).findings, "done");
});

test("the memo step is never marked done, because Sentinel does not know a download was used", () => {
  assert.equal(creditFileSteps({ workspaceId: "w", statements: [st("w", {})], findings: { listed: 0, decided: 0 }, covenants: 1 }).find((s) => s.id === "memo")!.state, "todo");
});

test("stored note excerpts are cut at a word boundary, never mid-word", () => {
  const long = "According to the information and explanations given to us, ".repeat(20);
  const out = JSON.parse(serialiseNotes({ read: { ageing: 0, ratios: 0, caro: 1, contingent: 0, maturity: 0, related_parties: 0, disclosures: 0 }, ratios: [], caro_clauses: [], findings: [{ note: "caro", id: "x", severity: "medium", page: 1, title: long, detail: long }] } as unknown as AnnualNotes)) as { f?: { t: string; d: string }[] };
  const f = out.f?.[0];
  assert.ok(f, "finding stored");
  for (const s of [f.t, f.d]) { assert.ok(s.length <= 430); assert.ok(s.endsWith(" ...")); const last = s.slice(0, -4).split(" ").pop()!; assert.ok(long.split(" ").includes(last), `ends on a whole word, got "${last}"`); }
});
