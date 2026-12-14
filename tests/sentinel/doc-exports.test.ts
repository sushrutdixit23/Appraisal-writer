// Stock statements, bank statements, GSTR-1 and store MIS in the exports: the shared loader builds what the Performance tabs
// build, the workbook gains its sheets with live formulas whose cached results match, the Dashboard gains a band of tiles and
// charts, and the Power BI kit gains fact tables that join to DimDate, with measures that add up only what they should.
// All figures are made up.
import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { readBankRows } from "../../app/sentinel/lib/docs/bankStatement";
import { readGstr1 } from "../../app/sentinel/lib/docs/gstr1";
import { readGstr3b } from "../../app/sentinel/lib/docs/gstr3b";
import { readStockRows } from "../../app/sentinel/lib/docs/stockStatement";
import { readStoreRows } from "../../app/sentinel/lib/docs/storeMis";
import type { RawFile } from "../../app/sentinel/lib/docs/types";
import { buildPerformanceWorkbook } from "../../app/sentinel/lib/excel/performance-export";
import { buildDocSet, type DocFacts } from "../../app/sentinel/lib/performance/docSet";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { buildRetailPerformance } from "../../app/sentinel/lib/performance/retail";
import { buildPowerBiKit, MEASURES, modelTmdl } from "../../app/sentinel/lib/powerbi/kit";
import { buildStarSchema, RELATIONSHIPS, TABLES } from "../../app/sentinel/lib/powerbi/starSchema";
import type { FinancialStatement } from "../../app/sentinel/lib/types";
import { splitLayout, txns } from "./fixtures/bank/make";
import { GSTIN_MH, json3b } from "./fixtures/gst/make";
import { json1 } from "./fixtures/gst/make1";
import { acrossRows } from "./fixtures/stock/make";
import { longRows } from "./fixtures/stores/make";
import { st } from "./helpers";

const ws = { id: "w1", comparison_basis: "standalone" as const, currency_unit: "INR_CRORE", fiscal_year_start_month: 4 };
const statements = [st("w1", { period_type: "FY", period_label: "FY27", period_end_date: "2027-03-31", basis: "standalone", revenue_from_operations: 3.05, inventory: 3.5 } as Partial<FinancialStatement>)];
const json = (j: unknown): RawFile => { const text = JSON.stringify(j); return { buffer: Buffer.from(text), filename: "x.json", mimeType: "application/json", kind: "json", text }; };
const saved = <T extends object>(facts: T[], id: string) => facts.map((f) => ({ ...f, document_id: id, saved_at: "2026-12-01T00:00:00Z" })) as unknown as StoredFact[];
const MONTHS = [8, 9, 10];

function facts(): DocFacts {
  return {
    gstr3b: saved(readGstr3b(json(MONTHS.map((m) => json3b(GSTIN_MH, 2026, m, 1_000_000)))).facts, "g3"),
    stock_statement: saved(readStockRows(acrossRows(), "s.csv").facts, "s1"),
    bank_statement: saved(readBankRows(splitLayout(txns()), "b.xlsx").facts, "b1"),
    gstr1: saved(readGstr1(json(MONTHS.map((m) => json1(GSTIN_MH, 2026, m, { exp: 50_000, cn: 20_000, amendments: m === 10 ? { b2ba: [{ oidt: "10-08-2026", txval: 100_000 }] } : undefined })))).facts, "g1"),
    store_mis: saved(readStoreRows(longRows(), "mis.xlsx").facts, "m1"),
  };
}

const fv = (c: ExcelJS.Cell) => c.value as ExcelJS.CellFormulaValue;
const close = (a: unknown, b: number | null | undefined, msg?: string) => { assert.ok(b != null && typeof a === "number" && Math.abs(a - b) < 1e-9, `${msg ?? ""} ${a} vs ${b}`); };

async function workbook() {
  const set = buildDocSet(facts(), ws, statements);
  const retail = buildRetailPerformance(ws, statements);
  const buffer = await buildPerformanceWorkbook({ company: "Made-up Retail", unitLabel: "Rs crore", fromCrore: (v) => v, retail, ...set, generatedOn: "2026-12-13" });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as never);
  return { set, buffer, wb };
}

test("doc set: built as the Performance tabs build it, null where no documents are on file", () => {
  const set = buildDocSet(facts(), ws, statements);
  assert.equal(set.gst?.rows.length, 3);
  assert.deepEqual(set.stock?.rows.map((r) => r.month), ["2026-08", "2026-09", "2026-10"]);
  // Stock statement sales are compared with GST turnover for the same months.
  assert.equal(set.stock?.rows[2].gst_turnover, 1_000_000);
  // Bank routing reads GST sales including tax, so a GSTR-3B makes routing possible.
  assert.ok(set.bank?.rows.some((r) => r.routing != null));
  assert.equal(set.gstr1?.rows[0].gstr3b_taxable, 1_000_000);
  assert.equal(set.stores?.years.length, 2);
  const none = buildDocSet({}, ws, statements);
  assert.deepEqual(none, { gst: null, bridge: null, stock: null, bank: null, gstr1: null, stores: null });
  // Without a GSTR-3B, the other documents still build; routing and the GSTR-3B comparison are simply not worked out.
  const no3b = buildDocSet({ ...facts(), gstr3b: [] }, ws, statements);
  assert.ok(no3b.bank && no3b.bank.rows.every((r) => r.routing == null));
  assert.ok(no3b.gstr1 && no3b.gstr1.rows.every((r) => r.gstr3b_taxable == null));
});

test("workbook: the document sheets in order, with live formulas whose results match the builders", async () => {
  const { set, wb } = await workbook();
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Dashboard", "Annual", "Quarterly", "Monthly GST", "Books vs GST", "Stock and DP", "Bank", "GSTR-1", "Buyers and states", "Stores", "Store ranking", "Findings", "Read me"]);

  const s = wb.getWorksheet("Stock and DP")!;
  assert.equal(s.getCell("A4").value, "Oct 2026");
  assert.equal(s.getCell("O4").value, 3); // 3 crore drawing power
  assert.equal(s.getCell("Q4").value, 2.9);
  assert.equal(fv(s.getCell("R4")).formula, 'IF(AND(ISNUMBER(Q4),ISNUMBER(O4),O4>0),Q4/O4,"")');
  close(fv(s.getCell("R4")).result, set.stock!.rows[2].dp_used);
  close(fv(s.getCell("S4")).result, 0.1);
  close(fv(s.getCell("S3")).result, -0.05); // September is drawn beyond drawing power
  assert.equal(s.getCell("K3").value, null); // no creditors figure for September: blank, not zero

  const b = wb.getWorksheet("Bank")!;
  const routed = set.bank!.rows.findIndex((r) => r.routing != null);
  const r = routed + 2;
  assert.equal(fv(b.getCell(`Q${r}`)).formula, `IF(AND(ISNUMBER(E${r}),ISNUMBER(P${r}),P${r}>0),E${r}/P${r},"")`);
  close(fv(b.getCell(`Q${r}`)).result, set.bank!.rows[routed].routing);
  close(fv(b.getCell(`K${r}`)).result, set.bank!.rows[routed].cash_pct);

  const g = wb.getWorksheet("GSTR-1")!;
  assert.equal(fv(g.getCell("I2")).formula, "D2+E2-G2+H2");
  close(fv(g.getCell("I2")).result, set.gstr1!.rows[0].domestic_net / 1e7);
  close(fv(g.getCell("J2")).result, set.gstr1!.rows[0].b2c_share);
  close(g.getCell("L2").value, set.gstr1!.rows[0].vs_3b);
  // August's invoice amended in the October return: shown against August as a revised value.
  close(g.getCell("M2").value, 100_000 / 1e7);
  assert.equal(g.getCell("N2").value, 1);
  close(g.getCell("O2").value, 100_000 / 1_050_000);
  close(g.getCell("M3").value, 0);

  const k = wb.getWorksheet("Buyers and states")!;
  const fy = set.gstr1!.years.at(-1)!;
  assert.deepEqual([k.getCell("A2").value, k.getCell("B2").value, k.getCell("C2").value, k.getCell("D2").value], [fy.label, "Buyer", 1, fy.buyers[0].label]);
  close(k.getCell("G2").value, fy.buyers[0].share);
  let states = 0;
  k.eachRow((row) => { if (row.getCell(2).value === "State") states += 1; });
  assert.equal(states, set.gstr1!.years.reduce((a, y) => a + y.states.length, 0));

  const t = wb.getWorksheet("Stores")!;
  const y27 = set.stores!.years[1];
  assert.equal(t.getCell("A3").value, "FY27");
  assert.equal(fv(t.getCell("K3")).formula, 'IF(AND(ISNUMBER(I3),ISNUMBER(J3),J3>0),I3/J3-1,"")');
  close(fv(t.getCell("K3")).result, y27.sssg);
  close(fv(t.getCell("M3")).result, y27.new_store_share_of_growth);
  close(fv(t.getCell("O3")).result, y27.vs_audited);
  assert.equal(t.getCell("K2").value, null); // the first year has no year before: blank
  const rk = wb.getWorksheet("Store ranking")!;
  assert.equal(rk.getCell("A2").value, "FY27");
  assert.equal(rk.getCell("C2").value, y27.ranking[0].store);

  const findings = wb.getWorksheet("Findings")!;
  const titles: string[] = [];
  findings.eachRow((row, i) => { if (i > 1) titles.push(String(row.getCell(3).value)); });
  for (const f of [...set.stock!.findings, ...set.bank!.findings, ...set.gstr1!.findings, ...set.stores!.findings]) assert.ok(titles.includes(f.title), f.title);
  const readme: string[] = [];
  wb.getWorksheet("Read me")!.eachRow((row) => readme.push(String(row.getCell(1).value)));
  for (const k2 of ["Stock and DP", "Bank", "GSTR-1", "Stores"]) assert.ok(readme.includes(k2), k2);

  const d = wb.getWorksheet("Dashboard")!;
  assert.match(String(d.getCell("A80").value), /documents on file/);
  assert.equal(d.getCell("A81").value, "Drawing power used, Oct 2026");
  assert.equal(fv(d.getCell("E81")).formula, "'Stock and DP'!R4");
});

test("workbook: document charts are drawn on the Dashboard, below the others, pointing at the document sheets", async () => {
  const { buffer } = await workbook();
  const zip = await JSZip.loadAsync(buffer);
  const names = Object.keys(zip.files).filter((n) => /^xl\/charts\/chart\d+\.xml$/.test(n));
  const xml = await Promise.all(names.map((n) => zip.file(n)!.async("string")));
  for (const sheet of ["Stock and DP", "Bank", "GSTR-1", "Buyers and states", "Stores"]) {
    assert.ok(xml.some((x) => x.includes(`<c:f>'${sheet}'!`) || x.includes(`<c:f>${sheet}!`)), sheet);
  }
  const drawing = await zip.file("xl/drawings/drawing1.xml")!.async("string");
  const rows = [...drawing.matchAll(/<xdr:from><xdr:col>\d+<\/xdr:col><xdr:colOff>\d+<\/xdr:colOff><xdr:row>(\d+)<\/xdr:row>/g)].map((m) => Number(m[1]));
  assert.equal(rows.length, names.length);
  assert.ok(rows.filter((r) => r >= 80).length >= 8, `document charts at rows ${rows.join(",")}`);
});

test("power bi: document tables with rows, every MonthStart in DimDate, ratios not summed", () => {
  const set = buildDocSet(facts(), ws, statements);
  const t = buildStarSchema({ fromCrore: (v) => v, fyStartMonth: 4, retail: buildRetailPerformance(ws, statements), ...set });
  assert.equal(t.FactStockMonthly.length, 3);
  assert.equal(t.FactStockMonthly[2].DrawingPower, 3);
  assert.equal(t.FactBankMonthly.length, set.bank!.rows.length);
  assert.equal(t.FactGstr1Monthly.length, 3);
  assert.ok(t.FactGstr1Ranked.some((r) => r.Kind === "Buyer" && r.Rank === 1));
  assert.deepEqual(t.FactGstr1Monthly.map((r) => [r.AmendedLater, r.AmendedCount, r.AmendedGross]), [[0.01, 1, 0.01], [0, 0, 0], [0, 0, 0]]);
  assert.deepEqual(t.FactStoreYear.map((r) => [r.Period, r.MonthStart]), [["FY26", "2026-03-01"], ["FY27", "2027-03-01"]]);
  assert.equal(t.FactStoreRank.length, set.stores!.years.reduce((a, y) => a + y.ranking.length, 0));
  // Routing inputs only for the months the screen uses, so the measure gives the screen's figure.
  const routed = t.FactBankMonthly.filter((r) => r.RoutedGstSales != null);
  assert.equal(routed.length, set.bank!.rows.filter((r) => r.routing != null).length);
  const dates = new Set(t.DimDate.map((r) => r.Date));
  for (const rel of RELATIONSHIPS.filter((x) => x.to === "DimDate.Date")) {
    const table = rel.from.split(".")[0];
    for (const row of t[table]) assert.ok(dates.has(row.MonthStart), `${table} ${row.MonthStart}`);
  }
  assert.ok(t.FactFindings.some((f) => String(f.FindingId).startsWith("stores.")));
  // Every table built has a spec, and every spec a table.
  assert.deepEqual(Object.keys(t).sort(), TABLES.map((x) => x.name).sort());

  const tmdl = modelTmdl();
  const block = (table: string, col: string) => tmdl.split(`\ttable ${table}\n`)[1].split(`column ${col}\n`)[1].split("sourceColumn")[0];
  assert.match(block("FactGstr1Ranked", "Share"), /summarizeBy: none/);
  assert.match(block("FactStoreRank", "Growth"), /summarizeBy: none/);
  assert.match(block("FactBankMonthly", "ClosingBalance"), /summarizeBy: none/);
  assert.match(block("FactStockMonthly", "Outstanding"), /summarizeBy: sum/);
  for (const name of ["Drawing Power Used %", "DP Headroom", "Sales Routing %", "Cash Withdrawal %", "B2C Share %", "Top-10 Buyer Share %", "Same-store Growth %", "MIS vs Audited %"]) {
    assert.ok(MEASURES.some((m) => m.name === name), name);
  }
});

test("power bi: the kit zips the document tables and the Read me suggests pages for them", async () => {
  const set = buildDocSet(facts(), ws, statements);
  const { zip, counts } = await buildPowerBiKit({ company: "Made-up Retail", unitLabel: "Rs crore", fromCrore: (v) => v, fyStartMonth: 4, retail: buildRetailPerformance(ws, statements), ...set, generatedOn: "2026-12-13" });
  const z = await JSZip.loadAsync(zip);
  const stock = await z.file("data/FactStockMonthly.csv")!.async("string");
  assert.equal(stock.split("\r\n")[0], "MonthStart,Stock,Receivables,ReceivablesOver90,Creditors,StatementSales,Purchases,DrawingPower,Limit,Outstanding,StockDaysOfSales,GstTurnover,StockMargin,DebtorsMargin,PaidStock,DrawingPowerWorked,WorkingCapitalLimit,DrawingPowerToUse");
  assert.equal(counts.FactStoreYear, 2);
  const readme = await z.file("README.md")!.async("string");
  assert.match(readme, /Working capital/);
  assert.match(readme, /FactStoreRank/);
  // An empty kit still has every table, with a header row only.
  const empty = await buildPowerBiKit({ company: "Made-up Retail", unitLabel: "Rs crore", fromCrore: (v) => v, fyStartMonth: 4, retail: buildRetailPerformance(ws, []), gst: null, bridge: null, generatedOn: "2026-12-13" });
  const e = await JSZip.loadAsync(empty.zip);
  assert.equal((await e.file("data/FactBankMonthly.csv")!.async("string")).split("\r\n").filter(Boolean).length, 1);
});
