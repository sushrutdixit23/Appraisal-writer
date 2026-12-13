// Power BI kit: the star schema joins (every fact row finds its month in DimDate), the CSVs and the TMDL script come from one
// table list, every DAX reference points at a real column or measure, blanks stay blank, and the route's access rules.
// Made-up figures only. The script is not opened in Power BI Desktop here; these tests check its shape.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { POST } from "../../app/api/sentinel/export/powerbi/route";
import { readGstr3b } from "../../app/sentinel/lib/docs/gstr3b";
import type { RawFile } from "../../app/sentinel/lib/docs/types";
import { buildGstBridge } from "../../app/sentinel/lib/performance/gstBridge";
import { buildGstMonthly, type StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { buildRetailPerformance } from "../../app/sentinel/lib/performance/retail";
import { buildPowerBiKit, MEASURES, measuresDax, modelTmdl } from "../../app/sentinel/lib/powerbi/kit";
import { buildStarSchema, RELATIONSHIPS, TABLES, tableCsv } from "../../app/sentinel/lib/powerbi/starSchema";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import type { FinancialStatement } from "../../app/sentinel/lib/types";
import { FakeBackend, useBackend } from "./fake-backend";
import { GSTIN_KA, GSTIN_MH, json3b } from "./fixtures/gst/make";
import { st } from "./helpers";

const ws = { id: "w1", comparison_basis: "standalone" as const, currency_unit: "INR_CRORE", fiscal_year_start_month: 4 };
const year = (label: string, end: string, sales: number, over: Partial<FinancialStatement> = {}) =>
  st("w1", { period_type: "FY", period_label: label, period_end_date: end, basis: "standalone", revenue_from_operations: sales, cost_of_goods_sold: sales * 0.7, ebitda: sales * 0.12, finance_costs: 5, ...over } as Partial<FinancialStatement>);
const quarter = (label: string, end: string, sales: number) => st("w1", { period_type: "Q3", period_label: label, period_end_date: end, basis: "standalone", revenue_from_operations: sales } as Partial<FinancialStatement>);
const statements = [year("FY24", "2024-03-31", 800), year("FY25", "2025-03-31", 900, { cost_of_goods_sold: null }), year("FY26", "2026-03-31", 1000), quarter("Q3FY26", "2025-12-31", 280)];

let doc = 0;
function stored(objs: unknown[]): StoredFact[] {
  const text = JSON.stringify(objs);
  const file: RawFile = { buffer: Buffer.from(text), filename: "x.json", mimeType: "application/json", kind: "json", text };
  const id = `d${++doc}`;
  return readGstr3b(file).facts.map((f) => ({ ...f, document_id: id, saved_at: "2026-12-01T00:00:00Z" }));
}
const months = Array.from({ length: 24 }, (_, i) => ({ y: 2024 + Math.floor((3 + i) / 12), m: ((3 + i) % 12) + 1 }));
const gstFacts = () => [...stored(months.map(({ y, m }) => json3b(GSTIN_MH, y, m, 700_000_000))), ...stored(months.map(({ y, m }) => json3b(GSTIN_KA, y, m, 100_000_000)))];

function star() {
  const retail = buildRetailPerformance(ws, statements);
  const gst = buildGstMonthly(gstFacts(), 4);
  return buildStarSchema({ fromCrore: (v) => v, fyStartMonth: 4, retail, gst, bridge: buildGstBridge(ws, statements, gst.series) });
}

test("star schema: every fact row finds its month, the date table runs whole fiscal years with no gaps", () => {
  const t = star();
  const dates = new Set(t.DimDate.map((r) => r.Date));
  for (const r of RELATIONSHIPS) {
    const [ft, fc] = r.from.split(".");
    const [tt, tc] = r.to.split(".");
    const keys = new Set(t[tt].map((x) => x[tc]));
    for (const row of t[ft]) assert.ok(keys.has(row[fc]), `${ft}.${fc} ${row[fc]} has no ${tt} row`);
  }
  assert.equal(t.DimDate[0].Date, "2023-04-01"); // FY24 ends Mar 2024, so its whole year is in
  assert.equal(t.DimDate.at(-1)!.Date, "2026-03-01");
  assert.equal(t.DimDate.length, 36);
  assert.equal(dates.size, 36);
  t.DimDate.forEach((r, i) => i && assert.equal(r.MonthIndex, (t.DimDate[i - 1].MonthIndex as number) + 1));
  const oct = t.DimDate.find((r) => r.Date === "2025-10-01")!;
  assert.deepEqual([oct.FiscalYear, oct.FiscalYearLabel, oct.FiscalMonthNo, oct.FiscalQuarter, oct.IsFestive], [2026, "FY26", 7, "Q3", true]);
  assert.equal(t.FactGstMonthly.length, 48); // two GSTINs, 24 months
  assert.equal(t.FactGstMonthly[0].Turnover, 70);
  assert.equal(t.DimGstin.length, 2);
  assert.equal(t.FactGstYear.find((r) => r.Period === "FY26")?.MonthStart, "2026-03-01");
  assert.equal(t.FactAnnual.find((r) => r.Period === "FY25")?.CostOfGoodsSold, null);
  assert.equal(t.FactQuarterly[0].MonthStart, "2025-12-01");
});

test("CSV: headers are the model's columns in order, blanks stay blank, text is quoted", () => {
  const t = star();
  for (const spec of TABLES) {
    const csv = tableCsv(spec, t[spec.name]);
    assert.equal(csv.split("\r\n")[0], spec.columns.map((c) => c.name).join(","));
    assert.ok(!csv.startsWith("\ufeff"));
  }
  const annual = tableCsv(TABLES.find((x) => x.name === "FactAnnual")!, t.FactAnnual).split("\r\n");
  assert.match(annual[2], /^2025-03-01,2025-03-31,FY25,standalone,900,,/);
  const csv = tableCsv({ name: "X", description: "", columns: [{ name: "A", type: "text" }] }, [{ A: 'say "hi", then go' }]);
  assert.equal(csv.split("\r\n")[1], '"say ""hi"", then go"');
});

test("TMDL: one script with every table, column, partition, relationship and measure, tab-indented", () => {
  const s = modelTmdl();
  assert.ok(s.startsWith("createOrReplace\n"));
  assert.ok(!/^ +\S/m.test(s.split("\n").filter((l) => !l.includes("    ")).join("\n")), "indentation is tabs");
  assert.match(s, /\texpression DataFolder = "C:\\Sentinel\\data\\" meta \[IsParameterQuery = true/);
  for (const spec of TABLES) {
    assert.match(s, new RegExp(`\\ttable ${spec.name}\\n`));
    assert.match(s, new RegExp(`File\\.Contents\\(DataFolder & "${spec.name}\\.csv"\\)`));
    for (const c of spec.columns) assert.match(s, new RegExp(`\\t\\tcolumn ${c.name}\\n\\t\\t\\tdataType: `));
  }
  for (const m of MEASURES) assert.ok(s.includes(`measure ${/^[A-Za-z_]\w*$/.test(m.name) ? m.name : `'${m.name}'`} =`), m.name);
  assert.equal((s.match(/\trelationship /g) ?? []).length, RELATIONSHIPS.length);
  // Multi-line measures sit two levels deeper than the measure line; properties one level deeper.
  assert.match(s, /\t\tmeasure 'Sales YoY %' =\n\t\t\t\tVAR y = MAX \( DimDate\[FiscalYear\] \)\n/);
  assert.match(s, /\t\t\tformatString: 0\.0%\n/);
});

test("DAX: every Table[Column] and [Measure] reference exists, and brackets balance", () => {
  const cols = new Map(TABLES.map((t) => [t.name, new Set(t.columns.map((c) => c.name))]));
  const names = new Set(MEASURES.map((m) => m.name));
  for (const m of MEASURES) {
    const e = m.expression;
    for (const r of e.matchAll(/([A-Za-z_]\w*)\[([^\]]+)\]/g)) {
      assert.ok(cols.has(r[1]), `${m.name}: no table ${r[1]}`);
      assert.ok(cols.get(r[1])!.has(r[2]), `${m.name}: no column ${r[1]}[${r[2]}]`);
    }
    for (const r of e.matchAll(/(^|[^\w\]])\[([^\]]+)\]/g)) assert.ok(names.has(r[2]), `${m.name}: no measure [${r[2]}]`);
    let depth = 0;
    for (const ch of e.replace(/"[^"]*"/g, "")) { depth += ch === "(" ? 1 : ch === ")" ? -1 : 0; assert.ok(depth >= 0, m.name); }
    assert.equal(depth, 0, `${m.name}: brackets`);
    assert.ok(cols.has(m.table), m.table);
  }
  for (const n of ["Total Sales", "Sales YoY %", "Gross Margin %", "Fixed-charge Cover", "GST TTM", "GST 12-Month MA", "GST YTD vs Last YTD %"]) assert.ok(names.has(n), n);
  assert.match(measuresDax(), /-- FactGstMonthly: Trailing twelve months/);
});

test("kit: one zip with the data, the model and a Read me naming the unit", async () => {
  const retail = buildRetailPerformance(ws, statements);
  const { zip, counts } = await buildPowerBiKit({ company: "Made-up Retail", unitLabel: "Rs crore", fromCrore: (v) => v, fyStartMonth: 4, retail, gst: null, bridge: null, generatedOn: "2026-12-13" });
  const z = await JSZip.loadAsync(zip);
  const files = Object.keys(z.files).filter((n) => !z.files[n].dir).sort();
  assert.deepEqual(files, ["README.md", ...TABLES.map((t) => `data/${t.name}.csv`).sort(), "model/Sentinel_model.tmdl", "model/measures.dax"].sort());
  assert.equal(counts.FactGstMonthly, 0);
  assert.equal(counts.FactAnnual, 3);
  const readme = await z.file("README.md")!.async("string");
  assert.match(readme, /Amounts are in Rs crore/);
  assert.match(readme, /has not been opened in Power BI Desktop yet/);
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
const call = (token: string | null, body: unknown) => POST(new Request("http://localhost/api/sentinel/export/powerbi", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));

test("route: the owner gets the kit with GST rows in lakh when asked; others are not found", async () => {
  const docId = randomUUID();
  backend.tables.sentinel_documents = [{ id: docId, workspace_id: mine, owner_id: A, doc_type: "gstr3b", file_name: "x.json", sha256: "s", created_at: "2026-12-01T00:00:00Z" }];
  backend.tables.sentinel_period_facts = gstFacts().map((f) => ({ ...f, id: randomUUID(), workspace_id: mine, document_id: docId, saved_at: undefined }));
  const res = await call("tok-a", { workspace_id: mine, unit: "INR_LAKH" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/zip");
  assert.match(res.headers.get("content-disposition") ?? "", /filename="Made-up_Retail_Power_BI_kit\.zip"/);
  const z = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()));
  const gst = (await z.file("data/FactGstMonthly.csv")!.async("string")).split("\r\n");
  assert.equal(gst.length - 2, 48);
  assert.match(gst[1], /^2024-04-01,[0-9A-Z]{15},7000$/);
  assert.match(await z.file("data/FactAnnual.csv")!.async("string"), /,FY26,standalone,100000,/);
  assert.equal((await call("tok-a", { workspace_id: theirs })).status, 404);
  assert.equal((await call(null, { workspace_id: mine })).status, 401);
});
