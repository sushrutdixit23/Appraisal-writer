// Store MIS: both layouts read by heading, opening and closing dates kept, and over two years the like-for-like set,
// same-store growth, new stores' share of growth, sales per sq ft and the MIS against audited revenue. Made-up stores.
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectDocType } from "../../app/sentinel/lib/docs/registry";
import { readStoreRows } from "../../app/sentinel/lib/docs/storeMis";
import { DocReadError, type RawFile } from "../../app/sentinel/lib/docs/types";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { buildStoreMis } from "../../app/sentinel/lib/performance/stores";
import type { FinancialStatement } from "../../app/sentinel/lib/types";
import { longRows, wideRows } from "./fixtures/stores/make";
import { st } from "./helpers";

const f = (facts: { metric: string; dimension_key: string; period_start: string; value: number | null }[], metric: string, store: string, month: string) => facts.find((x) => x.metric === metric && x.dimension_key === store && x.period_start.startsWith(month))?.value;

test("long layout: lakh to rupees, area and bills per month, opening and closing months, totals and duplicates left out", () => {
  const r = readStoreRows(longRows({ dupe: true }), "mis.xlsx");
  assert.equal(r.summary.stores, 4);
  assert.equal(r.coverage.periods.length, 24);
  assert.equal(f(r.facts, "store_sales", "S01", "2025-04"), 1_000_000);
  assert.equal(f(r.facts, "store_area_sqft", "S03", "2025-10"), 8000);
  assert.equal(f(r.facts, "store_bills", "S02", "2026-05"), 2500);
  assert.equal(f(r.facts, "store_opened", "S03", "2025-10"), 1);
  assert.equal(f(r.facts, "store_opened", "S01", "2019-06"), 1);
  assert.equal(f(r.facts, "store_closed", "S04", "2026-06"), 1);
  assert.match(r.notes.join(" "), /same store and month appear twice/);
  assert.ok(r.facts.every((x) => x.dimension_type === "store"));
  assert.match(r.facts[0].source_ref, /^row 3: S01 Andheri$/);
});

test("wide layout: months across, area carried to each month, a blank stays out, unit assumed with a note", () => {
  const r = readStoreRows(wideRows(), "mis.csv");
  assert.deepEqual(r.coverage.periods, ["2026-04", "2026-05", "2026-06"]);
  assert.equal(f(r.facts, "store_sales", "S02", "2026-05"), undefined);
  assert.equal(f(r.facts, "store_area_sqft", "S02", "2026-05"), 5000);
  assert.equal(r.facts.find((x) => x.metric === "store_sales")?.confidence, "medium");
  assert.match(r.notes.join(" "), /does not say its unit/);
});

test("not a store MIS: refused or not matched", () => {
  assert.throws(() => readStoreRows([["Particulars", "Amount"]], "x.csv"), DocReadError);
  const file = (rows: string[][]): RawFile => ({ buffer: Buffer.from(""), filename: "x.csv", mimeType: "text/csv", kind: "csv", rows });
  const d = detectDocType(file(longRows()));
  assert.equal(d.status === "matched" && d.type.id, "store_mis");
  assert.equal(detectDocType(file([["Date", "Narration", "Debit", "Credit", "Balance"]])).status === "matched" && (detectDocType(file([["Date", "Narration", "Debit", "Credit", "Balance"]])) as { type: { id: string } }).type.id, "bank_statement");
});

const ws = { id: "w1", currency_unit: "INR_CRORE" as const, fiscal_year_start_month: 4 };
const store = (rows: string[][]): StoredFact[] => readStoreRows(rows, "mis.xlsx").facts.map((x) => ({ ...x, document_id: "m1", saved_at: "2026-12-01T00:00:00Z" }));
const fy27 = (revenue: number) => st("w1", { period_type: "FY", period_label: "FY27", period_end_date: "2027-03-31", basis: "standalone", revenue_from_operations: revenue } as Partial<FinancialStatement>);

test("like-for-like stores, same-store growth, new stores' share of growth and sales per sq ft", () => {
  const m = buildStoreMis(store(longRows()), ws, []);
  const [y26, y27] = m.years;
  assert.equal(y26.label, "FY26");
  assert.equal(y27.label, "FY27");
  assert.ok(y27.complete);
  assert.equal(y27.lfl_stores, 2); // S01, S02. S03 opened in FY26, S04 closed in FY27.
  assert.equal(y27.sssg!.toFixed(4), "0.1000");
  assert.equal(y26.sssg, null);
  // FY26: S01 120 + S02 60 + S03 6 x 8 + S04 24 = 252 lakh. FY27: 132 + 66 + 96 + 6 = 300 lakh.
  assert.equal(y26.sales, 25_200_000);
  assert.equal(y27.sales, 30_000_000);
  assert.equal(y27.new_store_share_of_growth!.toFixed(4), ((4_800_000 - 1_800_000) / 4_800_000).toFixed(4));
  assert.equal(y27.stores_end, 3);
  assert.equal(y27.per_sqft, 30_000_000 / ((26_000 + 23_000) / 2));
  assert.equal(y27.ranking[0].store, "S01");
  assert.equal(y27.ranking.find((r) => r.store === "S03")?.lfl, false);
  assert.equal(m.findings.find((x) => x.id === "stores.sssg.FY27")?.state, "clean");
  assert.equal(m.findings.find((x) => x.id === "stores.sssg.FY26"), undefined); // no FY25 on file to compare with
  const gap = buildStoreMis(store(longRows()).filter((x) => x.dimension_key !== "S01" && x.dimension_key !== "S02"), ws, []);
  assert.equal(gap.findings.find((x) => x.id === "stores.sssg.FY27")?.state, "not_read");
});

test("falling same-store sales and an MIS far from audited revenue are findings", () => {
  const down = buildStoreMis(store(longRows({ growth: -0.08 })), ws, []);
  const f27 = down.findings.find((x) => x.id === "stores.sssg.FY27")!;
  assert.equal(f27.severity, "high");
  assert.match(f27.threshold_note!, /starting assumption/);
  // Audited revenue in crore: 3.0 matches the MIS (300 lakh); 2.5 is 20% below it.
  const close = buildStoreMis(store(longRows()), ws, [fy27(3.05)]).findings.find((x) => x.id === "stores.vs_audited.FY27")!;
  assert.equal(close.state, "clean");
  const far = buildStoreMis(store(longRows()), ws, [fy27(2.5)]).findings.find((x) => x.id === "stores.vs_audited.FY27")!;
  assert.equal(far.severity, "high");
  assert.match(far.detail, /borrower's figure/);
});
