// lib/docs: the reader contract's helpers (fiscal months, YTD labels, fact validation) and how a file is matched to a report type.
import test from "node:test";
import assert from "node:assert/strict";
import { addMonths, dedupeFacts, fiscalMonths, fiscalYearOfMonth, monthBounds, validateFact, ytdLabel } from "../../app/sentinel/lib/docs/facts";
import { detectDocType } from "../../app/sentinel/lib/docs/registry";
import { fileKind } from "../../app/sentinel/lib/docs/rawFile";
import { sniffAnnualReport } from "../../app/sentinel/lib/docs/annualReport";
import { statementFacts } from "../../app/sentinel/lib/docs/statementFacts";
import type { DocType, PeriodFact, RawFile } from "../../app/sentinel/lib/docs/types";
import type { FinancialStatement } from "../../app/sentinel/lib/types";

const fact = (over: Partial<PeriodFact> = {}): PeriodFact => ({ period_start: "2026-10-01", period_end: "2026-10-31", grain: "month", metric: "sales", dimension_type: "total", dimension_key: "", value: 100, unit: "INR", source_ref: "p.1", confidence: "high", ...over });

test("fiscal months run April to March for an April-start company, and January to December for a January-start one", () => {
  assert.deepEqual(fiscalMonths(2027, 4).slice(0, 2), ["2026-04", "2026-05"]);
  assert.equal(fiscalMonths(2027, 4)[11], "2027-03");
  assert.deepEqual([fiscalMonths(2026, 1)[0], fiscalMonths(2026, 1)[11]], ["2026-01", "2026-12"]);
  assert.equal(fiscalYearOfMonth("2026-04", 4), 2027);
  assert.equal(fiscalYearOfMonth("2026-03", 4), 2026);
  assert.equal(addMonths("2026-11", 3), "2027-02");
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.deepEqual(monthBounds(2028, 2), { period_start: "2028-02-01", period_end: "2028-02-29" });
});

test("a part year is labelled YTD with its months, a full year is not", () => {
  const sixMonths = fiscalMonths(2027, 4).slice(0, 6);
  assert.equal(ytdLabel(2027, sixMonths, 4), "FY27 YTD (Apr-Sep)");
  assert.equal(ytdLabel(2027, fiscalMonths(2027, 4), 4), "FY27");
});

test("a fact needs dates, a known grain, a unit and its source; a blank value stays null, never zero", () => {
  assert.equal(validateFact(fact()).ok, true);
  const blank = validateFact(fact({ value: null }));
  assert.ok(blank.ok && blank.fact.value === null);
  assert.equal(validateFact({ ...fact(), value: "" }).ok && (validateFact({ ...fact(), value: "" }) as { fact: PeriodFact }).fact.value, null);
  assert.equal(validateFact(fact({ source_ref: "" })).ok, false);
  assert.equal(validateFact(fact({ unit: "" })).ok, false);
  assert.equal(validateFact(fact({ grain: "week" as never })).ok, false);
  assert.equal(validateFact(fact({ period_end: "2026-09-30" })).ok, false);
  assert.equal(validateFact(fact({ dimension_type: "state", dimension_key: "" })).ok, false);
  assert.equal(validateFact(fact({ metric: "Sales Total" })).ok, false);
  assert.equal(validateFact({ ...fact(), value: "12x" }).ok, false);
});

test("two facts with the same key keep the later one", () => {
  const out = dedupeFacts([fact({ value: 1 }), fact({ value: 2 }), fact({ dimension_type: "state", dimension_key: "27", value: 3 })]);
  assert.equal(out.length, 2);
  assert.equal(out[0].value, 2);
});

const raw = (over: Partial<RawFile> = {}): RawFile => ({ buffer: Buffer.from(""), filename: "x.csv", mimeType: "text/csv", kind: "csv", ...over });
const fakeType = (id: string, score: number, accepts: RawFile["kind"][] = ["csv"]): DocType => ({ id, label: id, version: 1, accepts, sniff: () => score, read: () => { throw new Error("not used"); }, checks: [], exportMap: [] });

test("the highest-scoring type wins; a near tie asks the person; a low score is not recognised", () => {
  const m = detectDocType(raw(), [fakeType("a", 0.9), fakeType("b", 0.5)]);
  assert.ok(m.status === "matched" && m.type.id === "a");
  const amb = detectDocType(raw(), [fakeType("a", 0.8), fakeType("b", 0.78)]);
  assert.ok(amb.status === "ambiguous" && amb.candidates.length === 2);
  assert.equal(detectDocType(raw(), [fakeType("a", 0.2)]).status, "unknown");
  assert.equal(detectDocType(raw({ kind: "pdf" }), [fakeType("a", 0.9)]).status, "unknown", "a type that does not accept the file kind is not asked");
});

test("file kinds: PDF, xlsx, JSON, XML and CSV are told apart from their bytes and names", () => {
  assert.equal(fileKind(Buffer.from("%PDF-1.7"), "a.bin", ""), "pdf");
  assert.equal(fileKind(Buffer.from([0x50, 0x4b, 3, 4]), "a.xlsx", ""), "xlsx");
  assert.equal(fileKind(Buffer.from('﻿{"gstin":"x"}'), "returns.json", ""), "json");
  assert.equal(fileKind(Buffer.from("<?xml version='1.0'?><a/>"), "a.xml", ""), "xml");
  assert.equal(fileKind(Buffer.from("a,b\n1,2"), "a.csv", "text/csv"), "csv");
  assert.equal(fileKind(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), "a.xls", ""), "xls");
});

test("an annual report PDF is recognised by its statement headings; a GST return is not", () => {
  const ar = raw({ kind: "pdf", pages: [{ num: 1, text: "Balance Sheet as at 31 March 2026" }, { num: 2, text: "Statement of Profit and Loss. Revenue from operations" }, { num: 3, text: "Independent Auditor's Report" }] });
  assert.ok(sniffAnnualReport(ar) >= 0.6);
  const gst = raw({ kind: "pdf", pages: [{ num: 1, text: "Form GSTR-3B [See rule 61(5)] 3.1 Details of Outward Supplies" }] });
  assert.ok(sniffAnnualReport(gst) < 0.3);
});

test("saved statements become dated facts in rupees; a blank field gives no fact", () => {
  const s = { period_label: "FY26", period_type: "FY", period_end_date: "2026-03-31", basis: "consolidated", revenue_from_operations: 1234.5, inventory: null, source_file: "ar.pdf" } as unknown as FinancialStatement;
  const facts = statementFacts([s], "INR_CRORE");
  assert.equal(facts.length, 1);
  assert.equal(facts[0].value, 12_345_000_000);
  assert.equal(facts[0].period_start, "2025-04-01");
  assert.equal(facts[0].grain, "year");
});
