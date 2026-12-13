import { test } from "node:test";
import assert from "node:assert/strict";
import { checkGstin, gstinCheckChar } from "../../app/sentinel/lib/docs/gstin";
import { readGstr3b, sniffGstr3b } from "../../app/sentinel/lib/docs/gstr3b";
import { detectDocType } from "../../app/sentinel/lib/docs/registry";
import { DocReadError, type RawFile } from "../../app/sentinel/lib/docs/types";
import { GSTIN_MH, json3b, pdfText3b } from "./fixtures/gst/make";

const jsonFile = (obj: unknown): RawFile => {
  const text = JSON.stringify(obj);
  return { buffer: Buffer.from(text), filename: "r.json", mimeType: "application/json", kind: "json", text };
};
const pdfFile = (text: string): RawFile => ({ buffer: Buffer.from(text), filename: "r.pdf", mimeType: "application/pdf", kind: "pdf", pages: [{ num: 1, text }] });
const fact = (r: ReturnType<typeof readGstr3b>, metric: string) => r.facts.find((f) => f.metric === metric);

test("GSTIN: check digit, PAN and state", () => {
  const g = checkGstin(GSTIN_MH);
  assert.equal(g.check_ok, true);
  assert.equal(g.pan, "ZZQPX1234K");
  assert.equal(g.state, "Maharashtra");
  const wrong = GSTIN_MH.slice(0, 14) + (GSTIN_MH[14] === "A" ? "B" : "A");
  assert.equal(checkGstin(wrong).check_ok, false);
  assert.equal(checkGstin("not a gstin").shape_ok, false);
  assert.equal(gstinCheckChar("short"), null);
});

test("JSON return: rows, turnover = (a)+(b)+(c)+(e), tax, ITC, fees", () => {
  const r = readGstr3b(jsonFile(json3b(GSTIN_MH, 2026, 3, 1_000_000, { zero: 50_000, nil: 20_000, nongst: 5_000, late: 100 })));
  assert.equal(r.period_start, "2026-03-01");
  assert.equal(r.period_end, "2026-03-31");
  assert.equal(fact(r, "gst_turnover")?.value, 1_075_000);
  assert.equal(fact(r, "gst_turnover")?.confidence, "high");
  assert.equal(fact(r, "gst_taxable_outward_tax")?.value, 180_000);
  assert.equal(fact(r, "gst_itc_net")?.value, 2000);
  assert.equal(fact(r, "gst_late_fee")?.value, 200);
  assert.ok(r.facts.every((f) => f.dimension_type === "gstin" && f.dimension_key === GSTIN_MH && f.grain === "month"));
  const fee = r.findings.find((f) => f.id === "gstr3b.interest_late_fee")!;
  assert.equal(fee.state, "finding");
  assert.match(fee.threshold_note ?? "", /starting assumption/);
  assert.equal(r.summary.state, "Maharashtra");
});

test("a missing row is not a zero: (a) missing leaves turnover blank; (c) missing lowers confidence", () => {
  const noA = readGstr3b(jsonFile(json3b(GSTIN_MH, 2026, 4, 100, { omit: ["osup_det"] })));
  assert.equal(fact(noA, "gst_turnover"), undefined);
  assert.ok(noA.findings.some((f) => f.id === "gstr3b.turnover" && f.state === "not_read"));
  assert.ok(noA.coverage.not_read.includes("table 3.1 (a)"));
  const noC = readGstr3b(jsonFile(json3b(GSTIN_MH, 2026, 4, 100, { omit: ["osup_nil_exmp"] })));
  assert.equal(fact(noC, "gst_turnover")?.confidence, "medium");
  assert.match(fact(noC, "gst_turnover")?.source_ref ?? "", /\(c\) not found/);
});

test("JSON array of several returns reads as one document", () => {
  const r = readGstr3b(jsonFile([json3b(GSTIN_MH, 2025, 4, 10), json3b(GSTIN_MH, 2025, 5, 20)]));
  assert.deepEqual(r.coverage.periods, ["2025-04", "2025-05"]);
  assert.equal(r.facts.filter((f) => f.metric === "gst_turnover").length, 2);
  assert.equal(new Set(r.findings.map((f) => f.id)).size, r.findings.length);
});

test("PDF text: GSTIN, month in the GST year, table 3.1, 4 (C) and 5.1", () => {
  const r = readGstr3b(pdfFile(pdfText3b(GSTIN_MH, "2025-26", "February")));
  assert.equal(r.period_start, "2026-02-01");
  assert.equal(fact(r, "gst_taxable_outward")?.value, 12_540_000);
  assert.equal(fact(r, "gst_taxable_outward_tax")?.value, 210_000 + 1_023_000 * 2);
  assert.equal(fact(r, "gst_zero_rated")?.value, 300_000);
  assert.equal(fact(r, "gst_turnover")?.value, 12_540_000 + 300_000 + 45_000 + 5_000);
  assert.equal(fact(r, "gst_inward_reverse_charge")?.value, 12_000);
  assert.equal(fact(r, "gst_itc_net")?.value, 850_000);
  assert.equal(fact(r, "gst_interest")?.value, 2_400);
  assert.equal(fact(r, "gst_late_fee")?.value, 1_000);
  assert.match(fact(r, "gst_taxable_outward")?.source_ref ?? "", /p\.1, table 3\.1 \(a\)/);
  assert.equal(r.summary.legal_name, "Example Retail Private Limited");
  const april = readGstr3b(pdfFile(pdfText3b(GSTIN_MH, "2025-26", "April")));
  assert.equal(april.period_start, "2025-04-01");
});

test("sniffing: a 3B beats the annual-report reader; an unreadable 3B says why", () => {
  assert.equal(sniffGstr3b(jsonFile(json3b(GSTIN_MH, 2026, 3, 1))), 0.95);
  const pdf = pdfFile(pdfText3b(GSTIN_MH, "2025-26", "March"));
  const d = detectDocType(pdf);
  assert.equal(d.status, "matched");
  assert.equal(d.status === "matched" && d.type.id, "gstr3b");
  assert.throws(() => readGstr3b(pdfFile("Form GSTR-3B 3.1 Outward taxable supplies, no header")), DocReadError);
  assert.equal(sniffGstr3b(jsonFile({ hello: 1 })), 0);
});
