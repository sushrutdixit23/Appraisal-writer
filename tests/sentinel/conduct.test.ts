// Account conduct: cash credit and overdraft accounts day by day against the limits and drawing power, SMA-1 and SMA-2 from RBI's
// stressed assets directions para 15, out of order from the IRACP directions para 5(7), counted as para 31's illustration counts.
// Made-up accounts only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readBankRows, type BankDay } from "../../app/sentinel/lib/docs/bankStatement";
import type { FacilityRow } from "../../app/sentinel/lib/facilities";
import { buildBankMonthly } from "../../app/sentinel/lib/performance/bank";
import { buildConduct, overStatus, statementDays, type ConductInput, type StatementDays } from "../../app/sentinel/lib/performance/conduct";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";

const LAKH = 100000;
const cc = (limit: number, from = "2025-01-01"): FacilityRow => ({ name: "Cash credit", lender: null, kind: "working_capital", sanctioned_limit: limit, effective_from: from, review_due_date: null, margin_stock: 0.25, margin_receivables: null, deduct_creditors: true, notes: null });
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** A statement whose balance is set on given days (minus = drawn) and carried over the rest. */
function stmt(account: string, from: string, to: string, set: Record<string, number>, extra: Record<string, [number, number]> = {}, saved = "2026-12-01T00:00:00Z"): StatementDays {
  const days: BankDay[] = [];
  for (const d of [...new Set([...Object.keys(set), ...Object.keys(extra)])].sort()) days.push([d, set[d] ?? null, extra[d]?.[0] ?? 0, extra[d]?.[1] ?? 0]);
  // A day with no balance of its own takes the one before it (the reader always has one when the statement prints balances).
  let bal: number | null = null;
  for (const d of days) { if (d[1] == null) d[1] = bal; bal = d[1]; }
  return { account, from, to, saved, days };
}
const input = (statements: StatementDays[], facilities: FacilityRow[], dp: [string, number | null][] = []): ConductInput => ({ statements, facilities, dp: new Map(dp), bank_docs: statements.length });
const day = (c: ReturnType<typeof buildConduct>, d: string) => c.days.find((x) => x.date === d)!;
const finding = (c: { findings: { id: string }[] }, id: string) => c.findings.find((f) => f.id === id) as { state: string; severity: string; title: string; detail: string } | undefined;
/** Credits on the first of every month, so test (ii) never runs. */
const monthlyCredits = (from: string, to: string, amount: number) => {
  const out: Record<string, [number, number]> = {};
  for (let d = from; d <= to; d = addDays(d, 1)) if (d.endsWith("-01")) out[d] = [amount, 0];
  return out;
};

test("days above the line map to SMA-1 from 30, SMA-2 from 60 and out of order from 90", () => {
  assert.equal(overStatus(0), "Regular");
  assert.equal(overStatus(29), "Regular");
  assert.equal(overStatus(30), "SMA-1");
  assert.equal(overStatus(59), "SMA-1");
  assert.equal(overStatus(60), "SMA-2");
  assert.equal(overStatus(89), "SMA-2");
  assert.equal(overStatus(90), "Out of order");
});

test("over the limit from 31 March: SMA-1 on 30 April, SMA-2 on 30 May, out of order on 29 June, as para 31 counts", () => {
  const c = buildConduct(input([stmt("ending 1111", "2026-03-01", "2026-07-15", { "2026-03-01": -9 * LAKH, "2026-03-31": -11 * LAKH }, monthlyCredits("2026-03-01", "2026-07-15", 1000))], [cc(10 * LAKH)]));
  assert.equal(day(c, "2026-03-30").status, "Regular");
  assert.equal(day(c, "2026-03-31").over_days, 0);
  assert.equal(day(c, "2026-04-29").status, "Regular");
  assert.equal(day(c, "2026-04-30").status, "SMA-1");
  assert.equal(day(c, "2026-05-29").status, "SMA-1");
  assert.equal(day(c, "2026-05-30").status, "SMA-2");
  assert.equal(day(c, "2026-06-28").status, "SMA-2");
  assert.equal(day(c, "2026-06-29").status, "Out of order");
  assert.deepEqual(c.months.map((m) => [m.month, m.status]), [["2026-03", "Regular"], ["2026-04", "SMA-1"], ["2026-05", "SMA-2"], ["2026-06", "Out of order"], ["2026-07", "Out of order"]]);
  const st = finding(c, "bank.conduct.status")!;
  assert.equal(st.state, "finding");
  assert.equal(st.severity, "high");
  assert.match(st.title, /^Out of order by the statements on file, as of 2026-07-15/);
  const over = finding(c, "bank.conduct.over_line")!;
  assert.match(over.title, /106 days running \(Out of order\)/);
  assert.match(over.detail, /From 2026-03-31 to 2026-07-15/);
});

test("drawing power from the previous month's stock statement lowers the line when it is below the limit", () => {
  const s = stmt("ending 2222", "2026-02-01", "2026-03-31", { "2026-02-01": -9 * LAKH }, monthlyCredits("2026-02-01", "2026-03-31", 1000));
  const c = buildConduct(input([s], [cc(10 * LAKH)], [["2026-02", 8 * LAKH]]));
  // February has no earlier stock statement, so the limit alone is the line; March uses February's drawing power.
  assert.equal(day(c, "2026-02-15").line, 10 * LAKH);
  assert.equal(day(c, "2026-02-15").line_basis, "limit");
  assert.equal(day(c, "2026-02-15").over_days, 0);
  assert.equal(day(c, "2026-03-01").line, 8 * LAKH);
  assert.equal(day(c, "2026-03-01").line_basis, "limit and drawing power");
  assert.equal(day(c, "2026-03-31").over_days, 30);
  assert.equal(day(c, "2026-03-31").status, "SMA-1");
  assert.deepEqual(c.months.map((m) => [m.month, m.days_over, m.longest_over, m.line_at_end]), [["2026-02", 0, 0, 10 * LAKH], ["2026-03", 31, 30, 8 * LAKH]]);
});

test("a month with no statement breaks the run and is not known", () => {
  const a = stmt("ending 3333", "2026-01-01", "2026-01-31", { "2026-01-01": -11 * LAKH }, monthlyCredits("2026-01-01", "2026-01-31", 1000));
  const b = stmt("ending 3333", "2026-03-01", "2026-03-31", { "2026-03-01": -11 * LAKH }, monthlyCredits("2026-03-01", "2026-03-31", 1000));
  const c = buildConduct(input([a, b], [cc(10 * LAKH)]));
  assert.equal(day(c, "2026-02-10").known, false);
  assert.equal(day(c, "2026-01-31").over_days, 30);
  assert.equal(day(c, "2026-03-31").over_days, 30, "the count starts again after the gap");
  assert.equal(c.months.find((m) => m.month === "2026-02")!.days_known, 0);
  assert.match(finding(c, "bank.conduct.status")!.detail, /28 days between 2026-01-01 and 2026-03-31 have no statement/);
});

test("two drawn accounts are added together against all working capital limits; a current account in credit is left out", () => {
  const c = buildConduct(input([
    stmt("ending 4444", "2026-01-01", "2026-02-28", { "2026-01-01": -6 * LAKH }, monthlyCredits("2026-01-01", "2026-02-28", 1000)),
    stmt("ending 5555", "2026-01-01", "2026-02-28", { "2026-01-01": -5 * LAKH }, monthlyCredits("2026-01-01", "2026-02-28", 1000)),
    stmt("ending 6666", "2026-01-01", "2026-02-28", { "2026-01-01": 50 * LAKH }),
  ], [cc(6 * LAKH), { ...cc(6 * LAKH), name: "Overdraft" }]));
  assert.deepEqual(c.accounts, ["ending 4444", "ending 5555"]);
  assert.equal(day(c, "2026-01-15").drawn, 11 * LAKH);
  assert.equal(day(c, "2026-01-15").line, 12 * LAKH);
  assert.equal(day(c, "2026-01-15").status, "Regular");
  assert.equal(finding(c, "bank.conduct.status")!.state, "clean");
  assert.equal(finding(c, "bank.conduct.over_line")!.state, "clean");
});

test("no credits for 90 days while within the limit is out of order under para 5(7)(ii)", () => {
  const c = buildConduct(input([stmt("ending 7777", "2026-01-01", "2026-04-30", { "2026-01-01": -5 * LAKH }, { "2026-01-01": [1000, 0] })], [cc(10 * LAKH)]));
  assert.equal(day(c, "2026-04-01").status, "Regular");
  assert.equal(day(c, "2026-04-02").no_credit_days, 90);
  assert.equal(day(c, "2026-04-02").status, "Out of order");
  const f = finding(c, "bank.conduct.no_credits")!;
  assert.equal(f.severity, "high");
  assert.match(f.detail, /first on 2026-04-02/);
});

test("credits short of the interest charged over the previous 90 days is out of order under para 5(7)(iii)", () => {
  const extra: Record<string, [number, number]> = {};
  for (const m of ["2026-01", "2026-02", "2026-03", "2026-04"]) { extra[`${m}-10`] = [5000, 0]; extra[`${m}-28`] = [0, 10000]; }
  const c = buildConduct(input([stmt("ending 8888", "2026-01-01", "2026-04-30", { "2026-01-01": -5 * LAKH }, extra)], [cc(10 * LAKH)]));
  // The first full 90-day window ends on 31 March (1 January to 31 March): 15,000 of credits against 30,000 of interest.
  assert.equal(day(c, "2026-03-30").interest_short, false);
  assert.equal(day(c, "2026-03-31").interest_short, true);
  assert.equal(day(c, "2026-03-31").status, "Out of order");
  assert.match(finding(c, "bank.conduct.interest_cover")!.title, /did not cover the interest charged/);
  assert.equal(finding(c, "bank.conduct.no_credits"), undefined);
});

test("no account in debit, no limit, and statements saved before daily balances each say why nothing was checked", () => {
  const credit = buildConduct(input([stmt("ending 9999", "2026-01-01", "2026-01-31", { "2026-01-01": 2 * LAKH })], [cc(10 * LAKH)]));
  assert.match(finding(credit, "bank.conduct.status")!.title, /No account on file runs in debit/);
  const noLimit = buildConduct(input([stmt("ending 1212", "2026-01-01", "2026-01-31", { "2026-01-01": -2 * LAKH }, monthlyCredits("2026-01-01", "2026-01-31", 1))], []));
  assert.equal(finding(noLimit, "bank.conduct.status")!.state, "not_read");
  assert.match(finding(noLimit, "bank.conduct.status")!.title, /no working capital limit is entered/);
  const legacy = buildConduct({ statements: [], facilities: [cc(LAKH)], dp: new Map(), bank_docs: 2 });
  assert.match(finding(legacy, "bank.conduct.status")!.detail, /Delete them and add them again/);
  const mixed = buildConduct({ ...input([stmt("ending 1313", "2026-01-01", "2026-01-31", { "2026-01-01": -2 * LAKH }, monthlyCredits("2026-01-01", "2026-01-31", 1))], [cc(10 * LAKH)]), bank_docs: 2 });
  assert.match(finding(mixed, "bank.conduct.status")!.detail, /1 statement was saved before Sentinel kept daily balances/);
});

test("the reader keeps each day's closing balance, credits and interest charged, and statementDays reads them back", () => {
  const rows = [
    ["Account No: XXXX4321"],
    ["Date", "Narration", "Debit", "Credit", "Balance"],
    ["01/04/2026", "Opening", "", "", ""],
    ["02/04/2026", "NEFT FROM BUYER ONE", "", "50000", "450000 Dr"],
    ["02/04/2026", "TO SUPPLIER", "20000", "", "470000 Dr"],
    ["30/04/2026", "INT DEBITED CC A/C", "6500", "", "476500 Dr"],
  ];
  const r = readBankRows(rows, "cc.xlsx");
  assert.equal(r.reader_version, 3);
  assert.deepEqual(r.summary.daily, [["2026-04-02", -470000, 50000, 0], ["2026-04-30", -476500, 0, 6500]]);
  const back = statementDays(r.summary, "2026-12-01T00:00:00Z")!;
  assert.equal(back.account, "ending 4321");
  assert.equal(back.from, "2026-04-02");
  assert.deepEqual(back.days[1], ["2026-04-30", -476500, 0, 6500]);
  assert.equal(statementDays({ account: "x", from: "2026-01-01", to: "2026-01-02" }, "s"), null, "a summary from before version 3");
  assert.equal(statementDays({ account: "x", from: "2026-01-01", to: "2026-01-02", daily: [["2026-01-01", "oops", 0, 0]] }, "s"), null);
});

test("bank months carry the conduct columns and the findings", () => {
  const fact = (metric: string, value: number): StoredFact => ({ document_id: "d1", period_start: "2026-04-01", period_end: "2026-04-30", grain: "month", metric, dimension_type: "account", dimension_key: "ending 1111", value, unit: "INR", source_ref: "rows", confidence: "high", saved_at: "2026-12-01" });
  const facts = [fact("bank_credits_total", 1000), fact("bank_debits_total", 500), fact("bank_days_on_file", 30)];
  const s = stmt("ending 1111", "2026-04-01", "2026-04-30", { "2026-04-01": -12 * LAKH }, { "2026-04-01": [1000, 0], "2026-04-30": [0, 9000] });
  const b = buildBankMonthly(facts, 4, null, input([s], [cc(10 * LAKH)]));
  const row = b.rows[0];
  assert.equal(row.peak_drawn, 12 * LAKH);
  assert.equal(row.conduct_line, 10 * LAKH);
  assert.equal(row.days_over_line, 30);
  assert.equal(row.longest_over_line, 29);
  assert.equal(row.interest_charged, 9000);
  assert.equal(row.conduct_status, "Regular");
  assert.ok(b.findings.some((f) => f.id === "bank.conduct.status"));
  const plain = buildBankMonthly(facts, 4, null);
  assert.equal(plain.conduct, null);
  assert.equal(plain.rows[0].conduct_status, null);
});

test("an SMA or out-of-order status reaches the alert desk, keyed by the status so a worse one is raised again", async () => {
  const { candidatesFromDocuments } = await import("../../app/sentinel/lib/reviewAlerts");
  const fact = (month: string): StoredFact => ({ document_id: "d1", period_start: `${month}-01`, period_end: `${month}-28`, grain: "month", metric: "bank_debits_total", dimension_type: "account", dimension_key: "ending 1111", value: 1, unit: "INR", source_ref: "rows", confidence: "high", saved_at: "2026-12-01" });
  const keyOn = (to: string) => {
    const s = stmt("ending 1111", "2026-03-01", to, { "2026-03-01": -9 * LAKH, "2026-03-31": -11 * LAKH }, monthlyCredits("2026-03-01", to, 1000));
    const bank = buildBankMonthly([fact("2026-03"), fact(to.slice(0, 7))], 4, null, input([s], [cc(10 * LAKH)]));
    return candidatesFromDocuments({ gst: null, bridge: null, stock: null, bank, gstr1: null, stores: null }, to).filter((c) => c.check_id === "doc:bank.conduct.status").map((c) => [c.alert_key, c.severity]);
  };
  assert.deepEqual(keyOn("2026-03-20"), []);
  assert.deepEqual(keyOn("2026-05-10"), [["doc|bank.conduct.status|2026-05|SMA-1", "medium"]]);
  assert.deepEqual(keyOn("2026-05-31"), [["doc|bank.conduct.status|2026-05|SMA-2", "high"]]);
});
