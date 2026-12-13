// Stock statements: both layouts read by row label, the printed unit applied, margins and paid stock skipped, the total
// checked against its parts, drawing power against outstanding in all four states, and the cross-checks against
// audited inventory and GST turnover. Made-up figures only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectDocType } from "../../app/sentinel/lib/docs/registry";
import { monthInText, parseAmount, parseMonthCell, unitFactor } from "../../app/sentinel/lib/docs/sheet";
import { readStockRows, sniffStock } from "../../app/sentinel/lib/docs/stockStatement";
import { DocReadError, type RawFile } from "../../app/sentinel/lib/docs/types";
import { buildStockMonthly } from "../../app/sentinel/lib/performance/stock";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";
import type { FinancialStatement } from "../../app/sentinel/lib/types";
import { acrossRows, oneMonthRows } from "./fixtures/stock/make";
import { st } from "./helpers";

const v = (facts: { metric: string; value: number | null; period_start: string }[], metric: string, month = "2026-10") => facts.find((f) => f.metric === metric && f.period_start.startsWith(month))?.value;

test("sheet helpers: months, amounts and units as banks print them", () => {
  for (const [s, y, m] of [["2026-10-31", 2026, 10], ["31-10-2026", 2026, 10], ["31.10.26", 2026, 10], ["Oct-26", 2026, 10], ["October 2026", 2026, 10], ["Sept, 2026", 2026, 9], ["Oct'26", 2026, 10]] as const) {
    assert.deepEqual(parseMonthCell(s), { year: y, month: m }, s);
  }
  for (const s of ["Particulars", "Total", "12", "Octopus 2026", "31-13-2026"]) assert.equal(parseMonthCell(s), null, s);
  assert.deepEqual(monthInText("Statement of stock as on 30th September, 2026"), { year: 2026, month: 9 });
  assert.deepEqual(monthInText("For the month of March 2027"), { year: 2027, month: 3 });
  assert.equal(parseAmount("1,23,456.50"), 123456.5);
  assert.equal(parseAmount("(1,200)"), -1200);
  assert.equal(parseAmount("-"), null);
  assert.equal(parseAmount("Nil"), 0);
  assert.equal(parseAmount(""), undefined);
  assert.equal(parseAmount("Raw materials"), undefined);
  assert.deepEqual(unitFactor([["(Rs in lakh)"]]), { factor: 1e5, label: "lakh" });
  assert.deepEqual(unitFactor([["Amount in Rs crores"]]), { factor: 1e7, label: "crore" });
  assert.equal(unitFactor([["Particulars", "Amount"]]), null);
});

test("one month: labels matched, lakh to rupees, margin and paid-stock rows skipped, a dash stays blank", () => {
  const r = readStockRows(oneMonthRows(), "stock.xlsx");
  assert.deepEqual(r.coverage.periods, ["2026-10"]);
  assert.equal(r.period_start, "2026-10-01");
  assert.equal(v(r.facts, "stock_raw_material"), 12_050_000);
  assert.equal(v(r.facts, "stock_total"), 35_050_000);
  assert.equal(v(r.facts, "stock_in_trade"), null); // "-" printed
  assert.equal(v(r.facts, "creditors_total"), 8_000_000); // "Less: Sundry creditors"
  assert.equal(v(r.facts, "receivables_upto_90"), 15_000_000);
  assert.equal(v(r.facts, "receivables_over_90"), 2_500_000);
  assert.equal(v(r.facts, "receivables_total"), 17_500_000); // added from the two, medium confidence
  assert.equal(r.facts.find((f) => f.metric === "receivables_total")?.confidence, "medium");
  assert.equal(v(r.facts, "ss_sales"), 41_000_000);
  assert.equal(v(r.facts, "dp_drawing_power"), 29_288_000);
  assert.equal(v(r.facts, "dp_limit"), 30_000_000);
  assert.equal(v(r.facts, "dp_outstanding"), 25_000_000);
  assert.ok(!r.facts.some((f) => f.metric === "stock_total" && f.source_ref.includes("Paid")));
  assert.match(r.facts.find((f) => f.metric === "stock_raw_material")!.source_ref, /^row 5, column C: Raw materials$/);
  assert.ok(r.facts.every((f) => f.unit === "INR" && f.confidence !== "low"));
  assert.equal(r.summary.unit, "lakh");
  const dp = r.findings.find((f) => f.id === "stock.dp_over.2026-10")!;
  assert.equal(dp.state, "clean");
  assert.ok(!r.findings.some((f) => f.id.startsWith("stock.components")));
});

test("one month: parts not adding to the total, and outstanding above drawing power, are findings", () => {
  const r = readStockRows(oneMonthRows({ total: "400", outstanding: "310" }), "stock.xlsx");
  assert.equal(r.findings.find((f) => f.id === "stock.components.2026-10")?.state, "finding");
  const dp = r.findings.find((f) => f.id === "stock.dp_over.2026-10")!;
  assert.equal(dp.state, "finding");
  assert.equal(dp.severity, "high");
});

test("months side by side, no unit printed: read as rupees with a note; a blank cell stays out", () => {
  const r = readStockRows(acrossRows(), "s.csv");
  assert.deepEqual(r.coverage.periods, ["2026-08", "2026-09", "2026-10"]);
  assert.equal(v(r.facts, "stock_total", "2026-09"), 32_000_000);
  assert.equal(r.facts.find((f) => f.metric === "stock_total")?.confidence, "medium");
  assert.match(r.notes.join(" "), /does not say its unit/);
  assert.equal(r.facts.filter((f) => f.metric === "creditors_total").length, 2); // September blank: no fact, not a zero
  assert.equal(r.findings.find((f) => f.id === "stock.dp_over.2026-09")?.state, "finding");
  assert.equal(r.findings.find((f) => f.id === "stock.dp_over.2026-08")?.state, "clean");
});

test("not read and unreadable: no drawing power gives not_read; no month or no matched row is refused with a reason", () => {
  const rows = oneMonthRows().filter((r) => !/Drawing power|outstanding/i.test(r[1] ?? ""));
  assert.equal(readStockRows(rows, "x.xlsx").findings.find((f) => f.id === "stock.dp_over.2026-10")?.state, "not_read");
  const noMonth = oneMonthRows().map((r) => r.map((c) => c.replace(/as on 31\.10\.2026/, "")));
  assert.throws(() => readStockRows(noMonth, "stock.xlsx"), (e) => e instanceof DocReadError && /month could not be read/.test(e.message));
  assert.equal(readStockRows(noMonth, "stock_Oct-2026.xlsx").coverage.periods[0], "2026-10"); // the file name can carry it
  assert.throws(() => readStockRows([["as on 31.10.2026"], ["Foo", "1"]], "x.xlsx"), DocReadError);
});

test("sniff: a stock statement is matched over the other types; a sales CSV is not", () => {
  const file = (rows: string[][]): RawFile => ({ buffer: Buffer.from(""), filename: "x.csv", mimeType: "text/csv", kind: "csv", rows, text: rows.map((r) => r.join(",")).join("\n") });
  assert.ok(sniffStock(file(oneMonthRows())) >= 0.9);
  assert.ok(sniffStock(file(acrossRows())) >= 0.6);
  assert.equal(sniffStock(file([["month", "sales"], ["2026-10", "5"]])), 0);
  const d = detectDocType(file(oneMonthRows()));
  assert.equal(d.status, "matched");
  assert.equal(d.status === "matched" && d.type.id, "stock_statement");
});

// ---- across documents ---------------------------------------------------------------------------------------------
const ws = { id: "w1", currency_unit: "INR_CRORE", fiscal_year_start_month: 4 };
let doc = 0;
const store = (rows: string[][], saved = "2026-12-01T00:00:00Z"): StoredFact[] => { const id = `d${++doc}`; return readStockRows(rows, "x.xlsx").facts.map((f) => ({ ...f, document_id: id, saved_at: saved })); };
const march = (stock: string) => oneMonthRows({ asOn: "31.03.2026", total: stock });
const fy26 = (inventory: number | null, basis = "standalone") => st("w1", { period_type: "FY", period_label: "FY26", period_end_date: "2026-03-31", basis, inventory } as Partial<FinancialStatement>);

test("year-end statement against audited inventory: clear, medium, high and not compared", () => {
  // Statement total 3.5 crore (350.50 lakh).
  const at = (inv: number | null, basis?: string) => buildStockMonthly(store(march("350.50")), ws, [fy26(inv, basis)], null).findings.find((f) => f.id === "stock.vs_audited.FY26")!;
  assert.equal(at(3.4).state, "clean");
  const med = at(3.1);
  assert.equal(med.state, "finding");
  assert.equal(med.severity, "medium");
  assert.match(med.threshold_note!, /starting assumption/);
  assert.equal(at(2.5).severity, "high");
  assert.match(at(2.5, "consolidated").detail, /consolidated/);
  assert.equal(at(null).state, "not_read");
  // No March statement on file: nothing to compare, no finding at all.
  assert.equal(buildStockMonthly(store(oneMonthRows()), ws, [fy26(3)], null).findings.find((f) => f.id.startsWith("stock.vs_audited")), undefined);
});

test("statement sales against GST turnover by financial year, and a revised statement replaces the first", () => {
  const facts = [...store(oneMonthRows(), "2026-11-05T00:00:00Z"), ...store(oneMonthRows({ outstanding: "310" }), "2026-11-20T00:00:00Z")];
  const gstClose = new Map([["2026-10", 40_000_000]]);
  const s = buildStockMonthly(facts, ws, [], gstClose);
  assert.equal(s.rows.length, 1);
  assert.equal(s.rows[0].outstanding, 31_000_000); // the later save
  assert.equal(s.findings.find((f) => f.id === "stock.dp_over")?.state, "finding");
  assert.equal(s.findings.find((f) => f.id === "stock.sales_vs_gst.FY27")?.state, "clean"); // 4.1 crore against 4.0
  const far = buildStockMonthly(facts, ws, [], new Map([["2026-10", 30_000_000]]));
  const f = far.findings.find((x) => x.id === "stock.sales_vs_gst.FY27")!;
  assert.equal(f.severity, "high");
  assert.match(f.detail, /include GST/);
  assert.equal(s.rows[0].over_90_share?.toFixed(4), (25 / 175).toFixed(4));
  assert.equal(s.rows[0].stock_days_of_sales, Math.round((350.5 / 410) * 31 * 10) / 10);
});
