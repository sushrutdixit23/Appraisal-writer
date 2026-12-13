// GSTR-1: the portal JSON read into sales by kind, buyers, states and HSN; credit notes netted; and across returns the
// buyer concentration, credit notes and the comparison with GSTR-3B. Made-up returns only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readGstr1, sniffGstr1 } from "../../app/sentinel/lib/docs/gstr1";
import { readGstr3b, sniffGstr3b } from "../../app/sentinel/lib/docs/gstr3b";
import { detectDocType } from "../../app/sentinel/lib/docs/registry";
import { DocReadError, type RawFile } from "../../app/sentinel/lib/docs/types";
import { buildGstr1Monthly } from "../../app/sentinel/lib/performance/gstr1";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { GSTIN_KA, GSTIN_MH, json3b } from "./fixtures/gst/make";
import { BUYERS, json1 } from "./fixtures/gst/make1";

const file = (j: unknown, name = "gstr1.json"): RawFile => { const text = JSON.stringify(j); return { buffer: Buffer.from(text), filename: name, mimeType: "application/json", kind: "json", text }; };
const v = (facts: { metric: string; value: number | null; dimension_key: string }[], metric: string, key?: string) => facts.find((f) => f.metric === metric && (key === undefined || f.dimension_key === key))?.value;

test("one return: sales by kind, notes netted, buyers, states and HSN, tax summed", () => {
  const r = readGstr1(file(json1(GSTIN_MH, 2026, 10, { exp: 50_000, cn: 20_000, dn: 5_000 })));
  assert.equal(r.period_start, "2026-10-01");
  assert.equal(v(r.facts, "gstr1_b2b_taxable"), 600_000);
  assert.equal(v(r.facts, "gstr1_b2cs_taxable"), 300_000);
  assert.equal(v(r.facts, "gstr1_b2cl_taxable"), 100_000);
  assert.equal(v(r.facts, "gstr1_export_taxable"), 50_000);
  assert.equal(v(r.facts, "gstr1_nil_exempt"), 5_000);
  assert.equal(v(r.facts, "gstr1_domestic_taxable_net"), 600_000 + 400_000 - 20_000 + 5_000);
  assert.equal(v(r.facts, "gstr1_b2b_buyers"), 12);
  assert.equal(v(r.facts, "gstr1_tax_total"), Math.round((1_000_000 - 20_000 + 5_000) * 0.18 * 100) / 100);
  assert.equal(v(r.facts, "gstr1_buyer_taxable", `${GSTIN_MH}:${BUYERS[0]}`), 50_000 - 20_000 + 5_000);
  assert.equal(v(r.facts, "gstr1_state_taxable", `${GSTIN_MH}:27`), 300_000 + 300_000);
  assert.equal(v(r.facts, "gstr1_hsn_taxable", `${GSTIN_MH}:6109`), 735_000);
  assert.ok(r.facts.filter((f) => f.dimension_type === "gstin").every((f) => f.dimension_key === GSTIN_MH));
  assert.deepEqual(r.findings, []);
});

test("buyer GSTINs that fail the check digit, amendment tables, and an HSN summary that does not match", () => {
  const r = readGstr1(file(json1(GSTIN_MH, 2026, 10, { badBuyer: true, amend: true, hsnOff: 0.8 })));
  assert.equal(r.findings.find((f) => f.id === "gstr1.buyer_gstin_check")?.state, "finding");
  assert.equal(r.findings.find((f) => f.id === "gstr1.hsn_total")?.severity, "info");
  assert.deepEqual(r.coverage.not_read, ["b2ba (amendment table)"]);
});

test("sniff tells GSTR-1 from GSTR-3B; an array of returns is one read; a bad period is refused", () => {
  assert.equal(sniffGstr1(file(json1(GSTIN_MH, 2026, 10))), 0.95);
  assert.equal(sniffGstr3b(file(json1(GSTIN_MH, 2026, 10))), 0);
  assert.equal(sniffGstr1(file(json3b(GSTIN_MH, 2026, 10, 1))), 0);
  const d = detectDocType(file(json1(GSTIN_MH, 2026, 10)));
  assert.equal(d.status === "matched" && d.type.id, "gstr1");
  const many = readGstr1(file([json1(GSTIN_MH, 2026, 9), json1(GSTIN_MH, 2026, 10)]));
  assert.deepEqual(many.coverage.periods, ["2026-09", "2026-10"]);
  assert.throws(() => readGstr1(file({ ...json1(GSTIN_MH, 2026, 10), fp: "132026" })), DocReadError);
  assert.throws(() => readGstr1(file({ hello: 1 })), DocReadError);
});

// ---- across returns ---------------------------------------------------------------------------------------------
let n = 0;
const s1 = (j: unknown, saved = "2026-12-01T00:00:00Z"): StoredFact[] => { const id = `g1-${++n}`; return readGstr1(file(j)).facts.map((f) => ({ ...f, document_id: id, saved_at: saved })); };
const s3 = (j: unknown): StoredFact[] => { const id = `g3-${++n}`; return readGstr3b(file(j)).facts.map((f) => ({ ...f, document_id: id, saved_at: "2026-12-01T00:00:00Z" })); };

test("GSTR-1 against GSTR-3B: agreed, a small gap, a large gap, and nothing to compare", () => {
  const one = s1(json1(GSTIN_MH, 2026, 10)); // domestic net 1,000,000
  const at = (taxable: number) => buildGstr1Monthly(one, s3(json3b(GSTIN_MH, 2026, 10, taxable)), 4).findings.find((f) => f.id === "gstr1.vs_3b")!;
  assert.equal(at(1_000_000).state, "clean");
  assert.equal(at(960_000).severity, "medium");
  const big = at(700_000);
  assert.equal(big.severity, "high");
  assert.match(big.detail, /not paid/);
  assert.match(big.threshold_note!, /starting assumption/);
  assert.equal(buildGstr1Monthly(one, s3(json3b(GSTIN_KA, 2026, 10, 1_000_000)), 4).findings.find((f) => f.id === "gstr1.vs_3b")?.state, "not_read");
});

test("by year: ten largest buyers, credit notes and B2C share; a later return replaces the first for that GSTIN and month", () => {
  const even = [...s1(json1(GSTIN_MH, 2026, 9)), ...s1(json1(GSTIN_MH, 2026, 10))];
  const y = buildGstr1Monthly(even, [], 4).years[0];
  assert.equal(y.label, "FY27");
  assert.equal(y.buyers.length, 10);
  assert.equal(y.top10_share!.toFixed(4), ((600_000 * 10) / 12 / 1_000_000).toFixed(4));
  assert.equal(y.b2c_share!.toFixed(2), "0.40");
  assert.equal(y.states[0].label, "Maharashtra");
  assert.equal(y.hsn[0].key, "6109");
  const conc = buildGstr1Monthly(s1(json1(GSTIN_MH, 2026, 10, { b2b: 900_000, b2cs: 50_000, b2cl: 0, weights: [10, 5, 1, 1] })), [], 4);
  assert.equal(conc.findings.find((f) => f.id === "gstr1.top10_buyers.FY27")?.severity, "high");
  const notes = buildGstr1Monthly(s1(json1(GSTIN_MH, 2026, 10, { cn: 80_000 })), [], 4);
  assert.equal(notes.findings.find((f) => f.id === "gstr1.credit_notes.FY27")?.severity, "medium");
  const first = s1(json1(GSTIN_MH, 2026, 10), "2026-11-01T00:00:00Z"), revised = s1(json1(GSTIN_MH, 2026, 10, { b2cs: 500_000 }), "2026-11-15T00:00:00Z");
  const m = buildGstr1Monthly([...first, ...revised], [], 4);
  assert.equal(m.rows[0].b2c, 600_000);
  assert.equal(m.years[0].buyers[0].value, 50_000);
});
