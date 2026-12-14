// The checks that need today's date: a stock statement's age, limits due for review, and which document findings reach the alert desk.

import test from "node:test";
import assert from "node:assert/strict";
import { buildDigest } from "../../app/sentinel/lib/digest";
import { readStockRows } from "../../app/sentinel/lib/docs/stockStatement";
import type { FacilityRow } from "../../app/sentinel/lib/facilities";
import { buildDocSet } from "../../app/sentinel/lib/performance/docSet";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { candidatesFromDocuments, reviewLines, reviewText, stockAge, stockAgeFinding } from "../../app/sentinel/lib/reviewAlerts";
import { oneMonthRows } from "./fixtures/stock/make";
import { ws as wsOf } from "./helpers";

const ws = { id: "w1", currency_unit: "INR_CRORE", fiscal_year_start_month: 4, comparison_basis: "standalone" as const };
const store = (rows: string[][]): StoredFact[] => readStockRows(rows, "x.xlsx").facts.map((f) => ({ ...f, document_id: "d1", saved_at: "2026-12-01T00:00:00Z" })) as StoredFact[];
const cc = (over: Partial<FacilityRow> = {}): FacilityRow => ({
  workspace_id: "w1", name: "Cash credit", lender: "Made-up Bank", kind: "working_capital", sanctioned_limit: 30_000_000, effective_from: "2026-04-01", review_due_date: "2027-03-31",
  margin_stock: 0.25, margin_receivables: 0.4, deduct_creditors: true, notes: null, ...over,
});
// One October statement (as at 31 October 2026), drawn above the limit, so the stock view has a high finding of its own.
const docs = (facilities: FacilityRow[] = []) => buildDocSet({ stock_statement: store(oneMonthRows({ outstanding: "280" })) }, ws, [], facilities);

// ---- the stock statement's age ----------------------------------------------------------------------------------------

test("a stock statement is counted from its as-at date: current to 60 days, late after, irregular past 90", () => {
  const stock = docs().stock;
  assert.deepEqual(stockAge(stock, "2026-12-30"), { month: "2026-10", label: stockAge(stock, "2026-12-30")!.label, as_at: "2026-10-31", days: 60, band: "current" });
  assert.equal(stockAge(stock, "2026-12-31")!.band, "late");
  assert.equal(stockAge(stock, "2027-01-29")!.days, 90);
  assert.equal(stockAge(stock, "2027-01-29")!.band, "late");
  assert.equal(stockAge(stock, "2027-01-30")!.band, "irregular");
  assert.equal(stockAge(null, "2027-01-30"), null);
});

test("the age finding is clean while current, medium once late and high past three months, citing para 15(3)-(4)", () => {
  const stock = docs().stock;
  assert.equal(stockAgeFinding(stockAge(stock, "2026-12-13"))!.state, "clean");
  const late = stockAgeFinding(stockAge(stock, "2027-01-10"))!;
  assert.equal(late.severity, "medium");
  assert.match(late.threshold_note!, /early warning/);
  const old = stockAgeFinding(stockAge(stock, "2027-02-15"))!;
  assert.equal(old.severity, "high");
  assert.match(old.source_ref!, /para 15\(3\)-\(4\)/);
});

// ---- document findings on the alert desk ------------------------------------------------------------------------------

test("high and medium document findings become alerts keyed by the latest month on file; clean and info findings do not", () => {
  const c = candidatesFromDocuments(docs([cc({ sanctioned_limit: 27_000_000 })]), "2026-12-13");
  const keys = c.map((x) => x.alert_key);
  assert.ok(keys.includes("doc|stock.over_dp_worked|2026-10"), keys.join(", "));
  assert.ok(c.every((x) => x.source === "document" && x.check_id.startsWith("doc:") && x.severity !== ("info" as string)));
  assert.ok(!keys.some((k) => k.startsWith("doc|stock.age")), "a current statement raises nothing");
  assert.ok(!keys.some((k) => k.startsWith("doc|stock.dp_worked")), "a clean working raises nothing");
});

test("a late statement is raised once as medium and again as high when it passes three months; a second look raises the same keys", () => {
  const set = docs();
  const late = candidatesFromDocuments(set, "2027-01-10").filter((x) => x.check_id === "doc:stock.age");
  const old = candidatesFromDocuments(set, "2027-02-15").filter((x) => x.check_id === "doc:stock.age");
  assert.deepEqual(late.map((x) => [x.alert_key, x.severity]), [["doc|stock.age|2026-10|medium", "medium"]]);
  assert.deepEqual(old.map((x) => [x.alert_key, x.severity]), [["doc|stock.age|2026-10|high", "high"]]);
  assert.deepEqual(candidatesFromDocuments(set, "2027-02-16").filter((x) => x.check_id === "doc:stock.age").map((x) => x.alert_key), old.map((x) => x.alert_key));
});

// ---- limits due for review --------------------------------------------------------------------------------------------

test("review lines: due within 60 days, past due, and lapsed at 180 days; term loans and far-off dates are not listed", () => {
  const rows = [
    cc({ name: "Soon", review_due_date: "2027-01-20" }),
    cc({ name: "Far", review_due_date: "2027-03-31" }),
    cc({ name: "Late", review_due_date: "2026-11-23" }),
    cc({ name: "Lapsed", review_due_date: "2026-06-16" }),
    cc({ name: "Term", kind: "term_loan", review_due_date: "2026-11-01" }),
    cc({ name: "No date", review_due_date: null }),
  ];
  const l = reviewLines(rows, "2026-12-13");
  assert.deepEqual(l.map((x) => [x.facility.name, x.state, x.days_left]), [["Lapsed", "lapsed", -180], ["Late", "overdue", -20], ["Soon", "soon", 38]]);
  assert.match(reviewText(l[1]), /para 42\(5\).*which is in 160 days/);
  assert.match(reviewText(l[0]), /is an NPA/);
});

test("a renewal entered as new terms with a later review date clears the line; terms not yet in force do not", () => {
  const old = cc({ review_due_date: "2026-11-30" });
  assert.equal(reviewLines([old, cc({ effective_from: "2026-12-01", review_due_date: "2027-11-30" })], "2026-12-13").length, 0);
  assert.equal(reviewLines([old, cc({ effective_from: "2026-12-20", review_due_date: "2027-11-30" })], "2026-12-13")[0].state, "overdue");
});

test("the digest lists reviews under the owner's own companies, and has no reviews section without facility terms", () => {
  const me = wsOf("w1", { owner_id: "me", is_public_reference: false, company_name: "Made-up Retail" });
  const base = { userId: "me", today: "2026-12-13", statements: [], recommendations: [], investigations: [], workspaces: [me] };
  const d = buildDigest({ ...base, facilities: [cc({ review_due_date: "2026-11-23" }), cc({ workspace_id: "someone-else", name: "Theirs", review_due_date: "2026-11-23" })] });
  const s = d.sections.find((x) => x.id === "reviews")!;
  assert.deepEqual(s.items.map((i) => i.title), ["Made-up Retail - Cash credit: review past due"]);
  assert.ok(!buildDigest(base).sections.some((x) => x.id === "reviews"));
});
