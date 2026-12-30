// Retail performance workbook: the sheets in order, live formulas whose cached results match the performance build, blanks kept
// blank, native charts written into the zip and wired to the Dashboard, and the route's access rules. All figures are made up.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { POST } from "../../app/api/sentinel/export/performance/route";
import { buildPerformanceWorkbook } from "../../app/sentinel/lib/excel/performance-export";
import { serialiseNotes, type AnnualNotes } from "../../app/sentinel/lib/autofill/notes";
import { readGstr3b } from "../../app/sentinel/lib/docs/gstr3b";
import type { RawFile } from "../../app/sentinel/lib/docs/types";
import { ownFromCrore } from "../../app/sentinel/lib/performance/display";
import { buildGstBridge } from "../../app/sentinel/lib/performance/gstBridge";
import { buildGstMonthly, type StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { buildRetailPerformance } from "../../app/sentinel/lib/performance/retail";
import { displayFormat } from "../../app/sentinel/lib/displayUnitCore";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import type { FinancialStatement } from "../../app/sentinel/lib/types";
import { FakeBackend, useBackend } from "./fake-backend";
import { GSTIN_KA, GSTIN_MH, json3b } from "./fixtures/gst/make";
import { st } from "./helpers";

const ws = { id: "w1", comparison_basis: "standalone" as const, currency_unit: "INR_CRORE", fiscal_year_start_month: 4 };
const year = (label: string, end: string, sales: number, over: Partial<FinancialStatement> = {}) =>
  st("w1", { period_type: "FY", period_label: label, period_end_date: end, basis: "standalone", revenue_from_operations: sales, cost_of_goods_sold: sales * 0.7, ebitda: sales * 0.12, finance_costs: 5, depreciation_amortisation: 10, profit_after_tax: sales * 0.05, inventory: sales * 0.15, trade_payables: sales * 0.08, ...over } as Partial<FinancialStatement>);
const statements = [year("FY24", "2024-03-31", 800), year("FY25", "2025-03-31", 900, { cost_of_goods_sold: null }), year("FY26", "2026-03-31", 1000)];

let doc = 0;
function stored(objs: unknown[]): StoredFact[] {
  const text = JSON.stringify(objs);
  const file: RawFile = { buffer: Buffer.from(text), filename: "x.json", mimeType: "application/json", kind: "json", text };
  const id = `d${++doc}`;
  return readGstr3b(file).facts.map((f) => ({ ...f, document_id: id, saved_at: "2026-12-01T00:00:00Z" }));
}
const months = Array.from({ length: 24 }, (_, i) => ({ y: 2024 + Math.floor((3 + i) / 12), m: ((3 + i) % 12) + 1 }));
const gstFacts = () => [...stored(months.map(({ y, m }) => json3b(GSTIN_MH, y, m, 700_000_000))), ...stored(months.map(({ y, m }) => json3b(GSTIN_KA, y, m, 100_000_000)))];

/** Every opened tag is closed in order: enough to catch a broken hand-written part. */
function wellFormed(xml: string): boolean {
  const stack: string[] = [];
  for (const m of xml.replace(/<\?[^>]*\?>/g, "").matchAll(/<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>/g)) {
    if (m[4]) continue;
    if (m[1]) { if (stack.pop() !== m[2]) return false; } else stack.push(m[2]);
  }
  return stack.length === 0;
}

async function build() {
  const retail = buildRetailPerformance(ws, statements);
  const gst = buildGstMonthly(gstFacts(), 4);
  const bridge = buildGstBridge(ws, statements, gst.series);
  const buffer = await buildPerformanceWorkbook({ company: "Made-up Retail", unitLabel: "Rs crore", fromCrore: (v) => v, retail, gst, bridge, generatedOn: "2026-12-13" });
  return { buffer, retail, gst, bridge };
}
const fv = (c: ExcelJS.Cell) => c.value as ExcelJS.CellFormulaValue;

test("workbook: sheets in order, live formulas with the build's results, blanks left blank", async () => {
  const { buffer, retail } = await build();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as never);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Dashboard", "Annual", "Quarterly", "Monthly GST", "Books vs GST", "Findings", "Read me"]);
  const a = wb.getWorksheet("Annual")!;
  assert.equal(a.getCell("A4").value, "FY26");
  assert.equal(a.getCell("C4").value, 1000);
  const growth = fv(a.getCell("D4"));
  assert.match(growth.formula, /C4\/C3-1/);
  assert.ok(Math.abs((growth.result as number) - (1000 / 900 - 1)) < 1e-9);
  assert.equal(fv(a.getCell("F4")).result, retail.annual[2].gross_margin);
  // FY25 has no cost of goods sold: the input and the margin are both blank, not a formula that would chart as zero.
  assert.equal(a.getCell("E3").value, null);
  assert.equal(a.getCell("F3").value, null);
  // No lease payments were read in any year, so after-rent figures and cover are blank.
  assert.equal(a.getCell("K4").value, null);
  assert.equal(a.getCell("N4").value, null);
  // FY24 has no prior year: growth is blank, not a formula over the header row.
  assert.equal(a.getCell("D2").value, null);

  const m = wb.getWorksheet("Monthly GST")!;
  assert.equal(m.getCell("A2").value, "Apr 2024");
  assert.equal(m.getCell("C2").value, 80); // 70 + 10 crore of taxable value
  const ttm = fv(m.getCell("E25"));
  assert.equal(ttm.formula, 'IF(COUNT(C14:C25)=12,SUM(C14:C25),"")');
  assert.equal(ttm.result, 960);
  assert.equal(m.getCell("E13").value && fv(m.getCell("E13")).result, 960);
  assert.equal(m.getCell("E12").value, null);
  assert.equal(m.getCell("I1").value, `${GSTIN_MH} (Rs crore)`);

  const b = wb.getWorksheet("Books vs GST")!;
  assert.equal(b.getCell("A2").value, "FY25");
  assert.equal(fv(b.getCell("F3")).result, 1000 - 960);

  const d = wb.getWorksheet("Dashboard")!;
  assert.equal(d.getCell("A4").value, "Sales, FY26");
  assert.equal(fv(d.getCell("B4")).formula, "Annual!C4");
  assert.match(String(d.getCell("A2").value), /Rs crore/);
});

test("workbook: native charts are in the zip, well formed, and drawn on the Dashboard", async () => {
  const { buffer } = await build();
  const zip = await JSZip.loadAsync(buffer);
  const charts = Object.keys(zip.files).filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n)).sort();
  assert.equal(charts.length, 4); // no lease payments read: no cover or rent chart
  for (const n of charts) {
    const xml = await zip.file(n)!.async("string");
    assert.ok(wellFormed(xml), `${n} is not well formed`);
    assert.match(xml, /<c:f>'?(Annual|Monthly GST)'?!\$[A-Z]\$\d+:\$[A-Z]\$\d+<\/c:f>/);
  }
  const first = await zip.file("xl/charts/chart1.xml")!.async("string");
  assert.match(first, /<c:barChart>/);
  assert.match(first, /<c:min val="0"\/>/); // a column axis starts at zero
  const types = await zip.file("[Content_Types].xml")!.async("string");
  assert.match(types, /\/xl\/charts\/chart1\.xml/);
  assert.match(types, /\/xl\/drawings\/drawing1\.xml/);
  const sheet1 = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  assert.match(sheet1, /<drawing r:id="rId[^"]+"\/>/);
  assert.ok(wellFormed(sheet1));
  const drawing = await zip.file("xl/drawings/drawing1.xml")!.async("string");
  assert.equal((drawing.match(/<c:chart /g) ?? []).length, 4);
  // ExcelJS still reads it back.
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as never);
  assert.equal(wb.worksheets.length, 7);
});

test("workbook: no GST returns and one year still makes a workbook, with fewer charts", async () => {
  const retail = buildRetailPerformance(ws, [year("FY26", "2026-03-31", 1000)]);
  const buffer = await buildPerformanceWorkbook({ company: "X", unitLabel: "Rs crore", fromCrore: (v) => v, retail, gst: null, bridge: null, generatedOn: "2026-12-13" });
  const zip = await JSZip.loadAsync(buffer);
  assert.equal(Object.keys(zip.files).filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n)).length, 2); // sales and margins
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as never);
  assert.equal(wb.getWorksheet("Monthly GST")!.rowCount, 1);
});

test("workbook: with lease payments read, cover and after-rent are live formulas and all six charts are drawn", async () => {
  const notes = serialiseNotes({ findings: [], read: {} as AnnualNotes["read"], ratios: [], retail: { revenue_ref: { current: 1000, prior: 900 }, lease_payments: { current: 80, prior: 72, page: 120 } } });
  const withLease = [statements[0], statements[1], year("FY26", "2026-03-31", 1000, { annual_report_notes: notes } as Partial<FinancialStatement>)];
  const retail = buildRetailPerformance(ws, withLease);
  const gst = buildGstMonthly(gstFacts(), 4);
  const buffer = await buildPerformanceWorkbook({ company: "X", unitLabel: "Rs crore", fromCrore: (v) => v, retail, gst, bridge: buildGstBridge(ws, withLease, gst.series), generatedOn: "2026-12-13" });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as never);
  const a = wb.getWorksheet("Annual")!;
  assert.equal(a.getCell("I4").value, 80);
  const cover = fv(a.getCell("N4"));
  assert.match(cover.formula, /G4\/\(M4\+I4\)/);
  assert.ok(Math.abs((cover.result as number) - 120 / 85) < 1e-9);
  assert.equal(fv(a.getCell("L4")).result, 0.08);
  const zip = await JSZip.loadAsync(buffer);
  assert.equal(Object.keys(zip.files).filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n)).length, 6);
});

test("display: crore figures come back in the company's own unit when nothing is picked, and in the picked unit otherwise", () => {
  assert.equal(ownFromCrore(displayFormat("as_reported"), "INR_LAKH")(2), 200);
  assert.equal(ownFromCrore(displayFormat("as_reported"), "INR_CRORE")(2), 2);
  assert.equal(ownFromCrore(displayFormat("INR_LAKH"), "INR_CRORE")(2), 200);
  assert.equal(ownFromCrore(displayFormat("INR_CRORE"), "INR_LAKH")(2), 2);
});

// ---- the route ----------------------------------------------------------------------------------------------
const A = randomUUID(), B = randomUUID();
const backend = new FakeBackend();
let mine = "", theirs = "";
before(async () => { await backend.start(); useBackend(backend); backend.addUser("tok-a", A); backend.addUser("tok-b", B); });
after(() => backend.stop());
beforeEach(() => {
  resetRateLimits();
  backend.tables = {};
  mine = randomUUID(); theirs = randomUUID();
  const base = { sector: "retail", industry: null, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "standalone", is_public_reference: false };
  backend.tables.sentinel_workspaces = [{ id: mine, owner_id: A, company_name: "Made-up Retail", ...base }, { id: theirs, owner_id: B, company_name: "Theirs", ...base }];
  backend.tables.sentinel_statements = [...statements.map((s) => ({ id: randomUUID(), ...s, workspace_id: mine })), { id: randomUUID(), ...st(theirs) }];
});
const call = (token: string | null, body: unknown) => POST(new Request("http://localhost/api/sentinel/export/performance", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));

test("route: the owner gets the workbook with the GST returns on file; others are not found", async () => {
  const docId = randomUUID();
  backend.tables.sentinel_documents = [{ id: docId, workspace_id: mine, owner_id: A, doc_type: "gstr3b", file_name: "x.json", sha256: "s", created_at: "2026-12-01T00:00:00Z" }];
  backend.tables.sentinel_period_facts = gstFacts().map((f) => ({ ...f, id: randomUUID(), workspace_id: mine, document_id: docId, saved_at: undefined }));
  const res = await call("tok-a", { workspace_id: mine, unit: "as_reported" });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition") ?? "", /filename="Made-up_Retail_Borrower_performance\.xlsx"/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as never);
  assert.equal(wb.getWorksheet("Monthly GST")!.getCell("C2").value, 80);
  assert.equal(wb.getWorksheet("Annual")!.getCell("C4").value, 1000);
  assert.equal((await call("tok-a", { workspace_id: theirs })).status, 404);
  assert.equal((await call(null, { workspace_id: mine })).status, 401);
});

test("route: without the documents table the workbook is still made, from the filings alone", async () => {
  backend.failNext = { table: "sentinel_documents", method: "GET", status: 404, body: { code: "PGRST205", message: "Could not find the table" } };
  const res = await call("tok-a", { workspace_id: mine, unit: "INR_LAKH" });
  assert.equal(res.status, 200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as never);
  assert.equal(wb.getWorksheet("Annual")!.getCell("C4").value, 100000);
  assert.equal(wb.getWorksheet("Monthly GST")!.rowCount, 1);
});
