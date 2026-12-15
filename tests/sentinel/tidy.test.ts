// The tidy data export: what is in the facts and findings tables, how it is written as CSV and SQL, and that the route opens as an Excel file
// with real named tables. Every figure is a round number worked out on paper.

import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { POST as dataExport } from "../../app/api/sentinel/export/data/route";
import { serialiseNotes } from "../../app/sentinel/lib/autofill/notes";
import { buildTidyFacts, buildTidyFindings, FACT_COLUMNS, FINDING_COLUMNS, toCsv, toSql } from "../../app/sentinel/lib/tidy";
import { FakeBackend, useBackend } from "./fake-backend";
import { st, ws } from "./helpers";

const W = ws("a", { company_name: "Alpha 'Tyres' Ltd" });
const FY26 = st("a", { period_label: "FY26", period_end_date: "2026-03-31", revenue_from_operations: 1000, ebitda: 200, profit_before_tax: 120, profit_after_tax: 80, finance_costs: 30, current_assets: 500, current_liabilities: 250, inventory: 200, total_debt: 400, total_equity: 800, total_assets: 2000, cash_and_equivalents: 100 });
const FY25 = st("a", { period_label: "FY25", period_end_date: "2025-03-31", revenue_from_operations: 800, ebitda: 150, profit_before_tax: 90, profit_after_tax: 60 });
const note = (title: string) => serialiseNotes({ read: { ageing: 1, ratios: 0, caro: 0, contingent: 0, maturity: 0, related_parties: 0, disclosures: 0 }, ratios: [], findings: [{ note: "ageing", id: "ageing_over_1y", severity: "medium", title, detail: "as printed, with 'quotes' and, commas", page: 184 }] });

test("facts: one row per period and line, in the reported unit; a missing line is a blank, never a zero", () => {
  const facts = buildTidyFacts(W, [FY26, FY25], "INR crore");
  const rev26 = facts.find((f) => f.period_label === "FY26" && f.item_key === "revenue_from_operations")!;
  assert.deepEqual([rev26.value, rev26.unit, rev26.kind, rev26.statement], [1000, "INR crore", "reported", "Income statement"]);
  const capex = facts.find((f) => f.period_label === "FY26" && f.item_key === "capex")!;
  assert.equal(capex.value, null);
  assert.equal(facts.filter((f) => f.period_label === "FY26" && f.item_key === "total_assets").length, 1);
  assert.deepEqual(facts.map((f) => f.period_end_date).filter((d, i, a) => i === 0 || d >= a[i - 1]), facts.map((f) => f.period_end_date)); // oldest first
  assert.equal(facts.find((f) => f.item_key === "shares_outstanding")!.unit, "count");
});

test("facts: ratios are the same numbers the screens use, labelled computed, with their formula; a new ratio is never dropped", () => {
  const facts = buildTidyFacts(W, [FY26, FY25], "INR crore");
  const at = (k: string) => facts.find((f) => f.period_label === "FY26" && f.item_key === k)!;
  assert.equal(at("ebitda_margin").value, 0.2);
  assert.deepEqual([at("ebitda_margin").kind, at("ebitda_margin").unit, at("ebitda_margin").statement], ["computed", "fraction", "Ratio"]);
  assert.match(at("ebitda_margin").note, /EBITDA/);
  assert.equal(at("quick_ratio").value, 1.2);
  assert.equal(at("gross_margin").value, null); // no cost of goods line: blank, not a proxy
  const ratioKeys = new Set(facts.filter((f) => f.kind === "computed").map((f) => f.item_key));
  for (const k of ["quick_ratio", "ebit_margin", "net_debt_to_equity", "working_capital_to_revenue", "roe", "altman_z"]) assert.ok(ratioKeys.has(k), k);
});

test("facts: another company's rows never appear", () => {
  const other = st("b", { period_label: "FY26" });
  assert.ok(buildTidyFacts(W, [FY26, other], "x").every((f) => f.company === W.company_name));
});

test("findings: the page and the printed words come through, per year, from the stored notes", () => {
  const withNotes = { ...FY26, annual_report_notes: note("8.5% of trade receivables has been outstanding over a year") };
  const findings = buildTidyFindings(W, [withNotes, FY25]);
  assert.equal(findings.length, 1);
  assert.deepEqual([findings[0].period_label, findings[0].severity, findings[0].page, findings[0].source], ["FY26", "medium", 184, "annual report notes"]);
  assert.match(findings[0].detail, /as printed/);
});

test("CSV: quotes, commas and line breaks are escaped, blanks are empty, and text a spreadsheet could run as a formula is defused", () => {
  const rows = [{ a: 'say "hi", ok', b: null, c: 1.5, d: "=HYPERLINK(\"x\")", e: "-2 items", f: "line\nbreak" }];
  const csv = toCsv(rows, ["a", "b", "c", "d", "e", "f"]);
  assert.equal(csv, `a,b,c,d,e,f\r\n"say ""hi"", ok",,1.5,'=HYPERLINK(""x"")),'-2 items,"line\nbreak"\r\n`.replace(`'=HYPERLINK(""x"")),`, `"'=HYPERLINK(""x"")",`));
  assert.equal(toCsv(buildTidyFacts(W, [FY26], "u"), FACT_COLUMNS).split("\r\n")[0], FACT_COLUMNS.join(","));
});

test("SQL: standard CREATE TABLE and INSERT, single quotes doubled, blanks NULL, numbers unquoted", () => {
  const withNotes = { ...FY26, annual_report_notes: note("O'Neil's receivables") };
  const sql = toSql(buildTidyFacts(W, [withNotes], "INR crore"), buildTidyFindings(W, [withNotes]));
  assert.match(sql, /CREATE TABLE IF NOT EXISTS sentinel_facts/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS sentinel_findings/);
  assert.match(sql, /'Alpha ''Tyres'' Ltd'/);
  assert.match(sql, /'O''Neil''s receivables'/);
  assert.match(sql, /'revenue_from_operations', 'Revenue from operations', 1000, 'INR crore', 'reported'/);
  assert.match(sql, /'capex', '[^']*', NULL,/);
  assert.ok(!/undefined|NaN/.test(sql));
  assert.match(toSql([], []), /No statement rows/);
});

// ---- The route -----------------------------------------------------------------------------------------------------

const A = randomUUID(), B = randomUUID();
const backend = new FakeBackend();
let wsA = "", wsB = "";
before(async () => { await backend.start(); useBackend(backend); backend.addUser("tok-a", A); backend.addUser("tok-b", B); });
after(() => backend.stop());
beforeEach(() => {
  backend.tables = {};
  wsA = randomUUID(); wsB = randomUUID();
  const base = { sector: "tyre", industry: null, fiscal_year_start_month: 4, currency: "INR", comparison_basis: "consolidated", currency_unit: "INR_CRORE", is_public_reference: false };
  backend.tables.sentinel_workspaces = [{ id: wsA, owner_id: A, company_name: "Alpha Ltd", ...base }, { id: wsB, owner_id: B, company_name: "Bravo", ...base }];
  const fy = (workspace_id: string, label: string, end: string, revenue: number, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), workspace_id, review_cycle_id: null, period_type: "FY", period_label: label, period_end_date: end, basis: "consolidated", revenue_from_operations: revenue, ebitda: revenue * 0.2, profit_before_tax: revenue * 0.12, profit_after_tax: revenue * 0.08, source_file: "t", ...extra });
  backend.tables.sentinel_statements = [fy(wsA, "FY26", "2026-03-31", 1200, { annual_report_notes: note("8.5% of trade receivables has been outstanding over a year") }), fy(wsA, "FY25", "2025-03-31", 1000), fy(wsB, "FY26", "2026-03-31", 999)];
});
const post = (qs: string, body: unknown, token: string | null = "tok-a") =>
  new Request(`http://localhost/api/sentinel/export/data${qs}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

test("route: access is the same as the other exports, and a bad format is a 400", async () => {
  assert.equal((await dataExport(post("", { workspace_id: wsA }, null))).status, 401);
  assert.equal((await dataExport(post("", { workspace_id: wsB }))).status, 404);
  assert.equal((await dataExport(post("?format=pdf", { workspace_id: wsA }))).status, 400);
});

test("route: the Excel file has named tables SentinelFacts and SentinelFindings, a Read me sheet, and only this company's rows", async () => {
  const res = await dataExport(post("?format=xlsx", { workspace_id: wsA }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition") ?? "", /^attachment; filename="[A-Za-z0-9_.-]+"$/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as unknown as ArrayBuffer);
  assert.deepEqual(wb.worksheets.map((s) => s.name), ["Read me", "Facts", "Cross-check", "Findings"]);
  const facts = wb.getWorksheet("Facts")!;
  assert.ok(facts.getTable("SentinelFacts"), "named table for pivots and Power BI");
  assert.ok(wb.getWorksheet("Findings")!.getTable("SentinelFindings"));
  const header = (facts.getRow(1).values as unknown[]).slice(1);
  assert.deepEqual(header, [...FACT_COLUMNS]);
  const companies = new Set<string>();
  facts.eachRow((r, n) => { if (n > 1) companies.add(String(r.getCell(1).value)); });
  assert.deepEqual([...companies], ["Alpha Ltd"]);
  assert.deepEqual(((wb.getWorksheet("Findings")!.getRow(1).values as unknown[]).slice(1)), [...FINDING_COLUMNS]);
});

test("route: CSV and SQL downloads", async () => {
  const csv = await dataExport(post("?format=csv", { workspace_id: wsA }));
  assert.match(csv.headers.get("content-type") ?? "", /text\/csv/);
  const raw = Buffer.from(await csv.arrayBuffer());
  assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // a byte-order mark, so Excel reads the file as UTF-8
  const text = raw.toString("utf8").replace(/^\uFEFF/, "");
  assert.ok(text.startsWith(FACT_COLUMNS.join(",")));
  assert.match(text, /Alpha Ltd,consolidated,FY26,2026-03-31,FY,Income statement,revenue_from_operations,Revenue from operations,1200,/);
  const findings = await (await dataExport(post("?format=csv&table=findings", { workspace_id: wsA }))).text();
  assert.match(findings, /8\.5% of trade receivables/);
  const sql = await (await dataExport(post("?format=sql", { workspace_id: wsA }))).text();
  assert.match(sql, /CREATE TABLE IF NOT EXISTS sentinel_facts/);
  assert.ok(!sql.includes("Bravo"));
});

test("route: JSON gives the same rows with a version and the column names, and nothing of another company", async () => {
  const res = await dataExport(post("?format=json", { workspace_id: wsA }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /application\/json/);
  const body = await res.json();
  assert.equal(body.schema_version, 1);
  assert.equal(body.company, "Alpha Ltd");
  assert.deepEqual(body.columns.facts, [...FACT_COLUMNS]);
  assert.deepEqual(body.columns.findings, [...FINDING_COLUMNS]);
  const rev = body.facts.find((f: { item_key: string; period_label: string }) => f.item_key === "revenue_from_operations" && f.period_label === "FY26");
  assert.equal(rev.value, 1200);
  assert.ok(body.findings.some((f: { title: string; detail: string }) => /8\.5% of trade receivables/.test(f.title + " " + f.detail)));
  assert.ok(!JSON.stringify(body).includes("Bravo"));
  assert.equal((await dataExport(post("?format=json", { workspace_id: wsB }))).status, 404);
});

// ---- Cross-check sheet ----------------------------------------------------------------------------------------------
import { buildDataWorkbook, CROSS_CHECKS } from "../../app/sentinel/lib/excel/data-export";

async function crossRows(facts: ReturnType<typeof buildTidyFacts>) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await buildDataWorkbook({ company: "X", unitLabel: "u", facts, findings: [] })) as unknown as ArrayBuffer);
  const out: { ratio: string; sentinel: unknown; mine: unknown; result: string }[] = [];
  wb.getWorksheet("Cross-check")!.eachRow((r, n) => { if (n > 1) out.push({ ratio: String(r.getCell(3).value), sentinel: r.getCell(4).value, mine: (r.getCell(5).value as { result?: unknown })?.result, result: String((r.getCell(7).value as { result?: unknown })?.result) }); });
  return out;
}

test("cross-check: ten ratios per period, recomputed from the reported lines, and every one agrees with what Sentinel stored (or says an input is missing)", async () => {
  const rows = await crossRows(buildTidyFacts(W, [FY26, FY25], "INR crore"));
  assert.equal(rows.length, 2 * CROSS_CHECKS.length);
  assert.ok(rows.every((r) => r.result === "agrees" || /^not computed/.test(r.result)), JSON.stringify(rows.filter((r) => !/agrees|not computed/.test(r.result))));
  const q = rows.find((r) => r.ratio === "Quick ratio" && r.result === "agrees")!;
  assert.equal(q.mine, 1.2);
});

test("cross-check: a stored value that is wrong is flagged DIFFERS, so the sheet can actually catch a discrepancy", async () => {
  const facts = buildTidyFacts(W, [FY26], "INR crore");
  const tampered = facts.map((f) => (f.item_key === "current_ratio" ? { ...f, value: 3 } : f)); // the real figure is 2
  const rows = await crossRows(tampered);
  assert.equal(rows.find((r) => r.ratio === "Current ratio")!.result, "DIFFERS");
  assert.equal(rows.filter((r) => r.result === "DIFFERS").length, 1);
});

// ---- Covenants and facility terms ------------------------------------------------------------------------------------
import { buildTidyCovenants, buildTidyFacilities, COVENANT_TEST_COLUMNS, FACILITY_TERM_COLUMNS } from "../../app/sentinel/lib/tidy";
import type { CovenantRow } from "../../app/sentinel/lib/covenants";
import type { FacilityRow } from "../../app/sentinel/lib/facilities";

const LEVERAGE: CovenantRow = { name: "Leverage", metric: "debt_equity", comparator: "max", limit_value: 1, next_test_date: null, notes: null } as CovenantRow;
const NET_WORTH: CovenantRow = { name: "Net worth floor", metric: "min_net_worth", comparator: "min", limit_value: 700, next_test_date: null, notes: null } as CovenantRow;
const CC: FacilityRow = { name: "Cash credit", lender: "Made-up Bank", kind: "working_capital", sanctioned_limit: 50_000_000, effective_from: "2026-04-01", review_due_date: "2027-03-31", margin_stock: 0.25, margin_receivables: 0.4, deduct_creditors: true, notes: null };

test("covenants: one row per year tested, with the figure, the limit and the status; a net worth limit carries the company's unit", () => {
  const rows = buildTidyCovenants(W, [FY26, FY25], [LEVERAGE, NET_WORTH], "INR crore", "2026-12-13");
  const lev26 = rows.find((r) => r.covenant === "Leverage" && r.period_label === "FY26")!;
  assert.equal(lev26.value, 0.5); // debt 400 / equity 800
  assert.equal(lev26.status, "ok");
  assert.equal(lev26.unit, "multiple");
  assert.equal(lev26.comparator, "at most");
  const nw = rows.find((r) => r.covenant === "Net worth floor" && r.period_label === "FY26")!;
  assert.equal(nw.unit, "INR crore");
  assert.deepEqual(Object.keys(lev26), [...COVENANT_TEST_COLUMNS]);
  assert.ok(rows.filter((r) => r.covenant === "Leverage").length >= 1);
});

test("facilities: every version as entered, oldest first, limit in rupees", () => {
  const rows = buildTidyFacilities(W, [{ ...CC, effective_from: "2027-04-01", sanctioned_limit: 60_000_000 }, CC]);
  assert.deepEqual(rows.map((r) => r.effective_from), ["2026-04-01", "2027-04-01"]);
  assert.deepEqual([rows[0].sanctioned_limit, rows[0].unit, rows[0].deduct_creditors, rows[0].kind], [50_000_000, "Rs", "yes", "Working capital (fund based)"]);
  assert.deepEqual(Object.keys(rows[0]), [...FACILITY_TERM_COLUMNS]);
});

test("SQL: the covenant and facility tables are written only when there are rows", () => {
  const facts = buildTidyFacts(W, [FY26], "INR crore");
  const plain = toSql(facts, []);
  assert.ok(!plain.includes("sentinel_covenants") && !plain.includes("sentinel_facilities"));
  const full = toSql(facts, [], { covenants: buildTidyCovenants(W, [FY26], [LEVERAGE], "INR crore", "2026-12-13"), facilities: buildTidyFacilities(W, [CC]) });
  assert.match(full, /CREATE TABLE IF NOT EXISTS sentinel_covenants/);
  assert.match(full, /CREATE TABLE IF NOT EXISTS sentinel_facilities/);
  assert.match(full, /INSERT INTO sentinel_facilities[\s\S]*'Cash credit'[\s\S]*50000000/);
  assert.match(full, /WHERE status IN \('breach', 'tight'\)/);
});

test("route: the caller's own covenants and facilities come through in every format; a colleague's on the same company do not", async () => {
  const C = randomUUID();
  backend.tables.sentinel_covenants = [
    { id: randomUUID(), workspace_id: wsA, owner_id: A, ...LEVERAGE },
    { id: randomUUID(), workspace_id: wsA, owner_id: C, ...LEVERAGE, name: "Colleague's covenant" },
  ];
  backend.tables.sentinel_facilities = [
    { id: randomUUID(), workspace_id: wsA, owner_id: A, ...CC },
    { id: randomUUID(), workspace_id: wsA, owner_id: C, ...CC, name: "Colleague's line" },
  ];
  const body = await (await dataExport(post("?format=json", { workspace_id: wsA }))).json();
  assert.deepEqual(body.columns.covenants, [...COVENANT_TEST_COLUMNS]);
  assert.ok(body.covenants.length >= 1 && body.covenants.every((r: { covenant: string }) => r.covenant === "Leverage"));
  assert.deepEqual(body.facilities.map((r: { facility: string }) => r.facility), ["Cash credit"]);
  assert.ok(!JSON.stringify(body).includes("Colleague"));
  const csv = await (await dataExport(post("?format=csv&table=facilities", { workspace_id: wsA }))).text();
  assert.ok(csv.replace(/^\uFEFF/, "").startsWith(FACILITY_TERM_COLUMNS.join(",")));
  assert.match(csv, /Cash credit/);
  const sql = await (await dataExport(post("?format=sql", { workspace_id: wsA }))).text();
  assert.match(sql, /INSERT INTO sentinel_covenants/);
  const res = await dataExport(post("?format=xlsx", { workspace_id: wsA }));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as unknown as ArrayBuffer);
  assert.deepEqual(wb.worksheets.map((s) => s.name), ["Read me", "Facts", "Cross-check", "Findings", "Covenants", "Facilities"]);
  assert.ok(wb.getWorksheet("Covenants")!.getTable("SentinelCovenants"));
  assert.ok(wb.getWorksheet("Facilities")!.getTable("SentinelFacilities"));
});
