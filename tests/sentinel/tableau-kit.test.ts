// Tableau kit: the workbook passes Tableau's published schema (twb_2026.1.0.xsd, checked with xmllint), every data source
// points at a CSV in the kit with the CSV's own columns, every calculated field names real columns, every sheet uses a real
// field, and the route's access rules. Made-up figures only. The workbook is not opened in Tableau here.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { POST } from "../../app/api/sentinel/export/tableau/route";
import { buildRetailPerformance } from "../../app/sentinel/lib/performance/retail";
import { TABLES } from "../../app/sentinel/lib/powerbi/starSchema";
import { buildTableauKit, CALCS, CAPTIONS, SHEETS, TABLEAU_TABLES } from "../../app/sentinel/lib/tableau/kit";
import { buildTwb, calcId, dsName } from "../../app/sentinel/lib/tableau/workbook";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import type { FinancialStatement } from "../../app/sentinel/lib/types";
import { FakeBackend, useBackend } from "./fake-backend";
import { st } from "./helpers";

const ws = { id: "w1", comparison_basis: "standalone" as const, currency_unit: "INR_CRORE", fiscal_year_start_month: 4 };
const year = (label: string, end: string, sales: number) =>
  st("w1", { period_type: "FY", period_label: label, period_end_date: end, basis: "standalone", revenue_from_operations: sales, cost_of_goods_sold: sales * 0.7, ebitda: sales * 0.12, finance_costs: 5 } as Partial<FinancialStatement>);
const statements = [year("FY24", "2024-03-31", 800), year("FY25", "2025-03-31", 900), year("FY26", "2026-03-31", 1000)];

const twb = () => buildTwb({ tables: TABLEAU_TABLES, captions: CAPTIONS, calcs: CALCS, sheets: SHEETS, fyStartMonth: 4 });

const FIX = join(__dirname, "fixtures", "tableau");
const fixture = (name: string) => {
  // The suite runs from a compiled copy; the fixtures stay in the source tree.
  for (const dir of [FIX, join(process.cwd(), "tests", "sentinel", "fixtures", "tableau")]) {
    try { return readFileSync(join(dir, name), "utf8"); } catch { /* next */ }
  }
  throw new Error(`fixture ${name} not found`);
};
const hasXmllint = spawnSync("xmllint", ["--version"]).status === 0;

function validate(xml: string): { ok: boolean; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "twb-"));
  writeFileSync(join(dir, "xml.xsd"), fixture("xml.xsd"));
  writeFileSync(join(dir, "user.xsd"), fixture("user.xsd"));
  const xsd = fixture("twb_2026.1.0.xsd")
    .replace('<xs:import namespace="http://www.w3.org/XML/1998/namespace"/>', `<xs:import namespace="http://www.w3.org/XML/1998/namespace" schemaLocation="${join(dir, "xml.xsd")}"/>`)
    .replace('<xs:import namespace="http://www.tableausoftware.com/xml/user"/>', `<xs:import namespace="http://www.tableausoftware.com/xml/user" schemaLocation="${join(dir, "user.xsd")}"/>`);
  writeFileSync(join(dir, "twb.xsd"), xsd);
  writeFileSync(join(dir, "Sentinel.twb"), xml);
  const r = spawnSync("xmllint", ["--noout", "--schema", join(dir, "twb.xsd"), join(dir, "Sentinel.twb")], { encoding: "utf8" });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
}

// CI installs xmllint, so there a missing xmllint is a failure, not a skip.
test("workbook: passes Tableau's published schema", { skip: hasXmllint || process.env.CI ? false : "xmllint is not installed" }, () => {
  assert.ok(hasXmllint, "xmllint is not installed");
  const r = validate(twb());
  assert.ok(r.ok, r.out);
  assert.match(r.out, /validates/);
  // The check is real: a misplaced element fails it.
  const bad = validate(twb().replace("<worksheets>", "<worksheets><bogus />"));
  assert.ok(!bad.ok, "a workbook with an unknown element should fail");
});

test("workbook: version 26.1, one text-file data source per table, columns as in the CSV, fiscal year from the company", () => {
  const x = twb();
  assert.match(x, /<workbook original-version='26\.1' source-build='0\.0\.0 \(0000\.0\.0\.0\)' source-platform='win' version='26\.1'/);
  assert.match(x, /<ManifestByVersion \/>/);
  for (const t of TABLEAU_TABLES) {
    assert.ok(CAPTIONS[t.name], `${t.name} has a caption`);
    const start = x.indexOf(`name='${dsName(t.name)}' version='18.1'>`);
    assert.ok(start > 0, `${t.name} data source`);
    const ds = x.slice(start, x.indexOf("</datasource>", start));
    assert.match(ds, new RegExp(`<connection class='textscan' directory='data' filename='${t.name}\\.csv'`));
    const cols = [...ds.matchAll(/<column datatype='\w+' name='([^']+)' ordinal='(\d+)' \/>/g)].map((m) => m[1]);
    assert.deepEqual(cols, t.columns.map((c) => c.name), `${t.name} columns`);
    assert.match(ds, /<date-options fiscal-year-start='april' \/>/);
  }
  assert.ok(!x.includes("federated.dimdate"), "no date table");
  assert.match(buildTwb({ tables: TABLEAU_TABLES, captions: CAPTIONS, calcs: CALCS, sheets: SHEETS, fyStartMonth: 1 }), /fiscal-year-start='january'/);
  // A rate column is averaged, not added; MonthStart stays visible since Tableau has no date table.
  assert.match(x, /<column aggregation='Avg' datatype='real' name='\[Headroom\]'|name='\[Headroom\]' role='measure' type='quantitative' aggregation='Avg'/);
  assert.ok(!/name='\[MonthStart\]'[^>]*hidden='true'/.test(x));
  assert.match(x, /name='\[RoutedGstSales\]' role='measure' type='quantitative' hidden='true'/);
  assert.ok(!/[^\x00-\x7F]/.test(x), "ASCII only");
});

test("calculated fields: every [Field] is a column of its own table, brackets and IF/END balance, names are unique", () => {
  const cols = new Map(TABLES.map((t) => [t.name, new Set(t.columns.map((c) => c.name))]));
  const ids = new Set<string>();
  for (const k of CALCS) {
    assert.ok(cols.has(k.table), k.table);
    for (const r of k.formula.matchAll(/\[([^\]]+)\]/g)) assert.ok(cols.get(k.table)!.has(r[1]), `${k.name}: no column ${r[1]} in ${k.table}`);
    let depth = 0;
    for (const ch of k.formula.replace(/"[^"]*"/g, "")) { depth += ch === "(" ? 1 : ch === ")" ? -1 : 0; assert.ok(depth >= 0, k.name); }
    assert.equal(depth, 0, `${k.name}: brackets`);
    assert.equal((k.formula.match(/\bIF\b/g) ?? []).length, (k.formula.match(/\bEND\b/g) ?? []).length, `${k.name}: IF and END`);
    assert.ok(!ids.has(`${k.table}.${calcId(k.name)}`), `${k.name} is unique`);
    ids.add(`${k.table}.${calcId(k.name)}`);
  }
  const x = twb();
  assert.match(x, /<column caption='Gross Margin %' datatype='real' default-format='p0\.0%' name='\[Calculation_Gross_Margin\]' role='measure' type='quantitative'>/);
  assert.match(x, /formula='IF COUNTD\(\[Period\]\) = 1 THEN SUM\(IF \[Kind\] = &quot;Buyer&quot; AND \[Rank\] &lt;= 10 THEN \[Share\] END\) END'/);
  assert.match(x, /<column caption='Open Findings' datatype='integer'/);
});

test("sheets: each uses a field of its own data source, with a window each", () => {
  const x = twb();
  for (const s of SHEETS) {
    const start = x.indexOf(`<worksheet name='${s.name}'>`);
    assert.ok(start > 0, s.name);
    const w = x.slice(start, x.indexOf("</worksheet>", start));
    assert.match(w, new RegExp(`<datasource-dependencies datasource='${dsName(s.table)}'>`));
    const shelves = [...w.matchAll(/<(rows|cols)>\[([^\]]+)\]\.\[([^\]]+)\]<\/\1>/g)];
    assert.equal(shelves.length, 2, s.name);
    for (const m of shelves) {
      assert.equal(m[2], dsName(s.table));
      assert.match(w, new RegExp(`column-instance [^>]*name='\\[${m[3].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]'`));
    }
    assert.match(x, new RegExp(`<window class='worksheet'( maximized='true')? name='${s.name}'>`));
  }
  assert.match(x, /<column-instance column='\[MonthStart\]' derivation='Month-Trunc' name='\[tmn:MonthStart:qk\]' pivot='key' type='quantitative' \/>/);
});

test("kit: the workbook, one CSV per table and a Read me naming the unit and what was not checked", async () => {
  const retail = buildRetailPerformance(ws, statements);
  const { zip, counts } = await buildTableauKit({ company: "Made-up Retail", unitLabel: "Rs crore", fromCrore: (v) => v, fyStartMonth: 4, retail, gst: null, bridge: null, generatedOn: "2026-12-16" });
  const z = await JSZip.loadAsync(zip);
  const files = Object.keys(z.files).filter((n) => !z.files[n].dir).sort();
  assert.deepEqual(files, ["README.md", "Sentinel.twb", ...TABLEAU_TABLES.map((t) => `data/${t.name}.csv`)].sort());
  assert.equal(counts.FactAnnual, 3);
  const annual = (await z.file("data/FactAnnual.csv")!.async("string")).split("\r\n");
  assert.equal(annual[0], TABLES.find((t) => t.name === "FactAnnual")!.columns.map((c) => c.name).join(","));
  assert.match(annual[3], /,FY26,standalone,1000,700,120,/);
  const readme = await z.file("README.md")!.async("string");
  assert.match(readme, /Amounts are in Rs crore/);
  assert.match(readme, /Tableau Desktop 2026\.1 or later/);
  assert.match(readme, /has not been opened in Tableau yet/);
  assert.ok(!/[^\x00-\x7F]/.test(readme), "ASCII only");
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
const call = (token: string | null, body: unknown) => POST(new Request("http://localhost/api/sentinel/export/tableau", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));

test("route: the owner gets the kit in the unit asked for; others are not found", async () => {
  const res = await call("tok-a", { workspace_id: mine, unit: "INR_LAKH" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/zip");
  assert.match(res.headers.get("content-disposition") ?? "", /filename="Made-up_Retail_Tableau_kit\.zip"/);
  const z = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()));
  assert.match(await z.file("data/FactAnnual.csv")!.async("string"), /,FY26,standalone,100000,/);
  assert.match(await z.file("Sentinel.twb")!.async("string"), /<workbook original-version='26\.1'/);
  assert.equal((await call("tok-a", { workspace_id: theirs })).status, 404);
  assert.equal((await call("tok-b", { workspace_id: mine })).status, 404);
  assert.equal((await call(null, { workspace_id: mine })).status, 401);
});
