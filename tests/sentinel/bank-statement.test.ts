// Bank statements: both export layouts, the running-balance check, narration sorting, returned cheques and mandates,
// cash withdrawals, and across statements the routing of sales against GSTR-3B. Made-up accounts only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, findHeader, readBankRows } from "../../app/sentinel/lib/docs/bankStatement";
import { detectDocType } from "../../app/sentinel/lib/docs/registry";
import { parseDayCell } from "../../app/sentinel/lib/docs/sheet";
import { DocReadError, type RawFile } from "../../app/sentinel/lib/docs/types";
import { buildBankMonthly } from "../../app/sentinel/lib/performance/bank";
import type { StoredFact } from "../../app/sentinel/lib/performance/monthly";
import { drcrLayout, splitLayout, txns } from "./fixtures/bank/make";

const val = (facts: { metric: string; value: number | null; period_start: string }[], metric: string, month: string) => facts.find((f) => f.metric === metric && f.period_start.startsWith(month))?.value;
const find = (r: { findings: { id: string }[] }, id: string) => r.findings.find((f) => f.id === id) as { state: string; severity: string; source_ref: string | null } | undefined;

test("day cells as banks export them, day first", () => {
  assert.equal(parseDayCell("05/10/2026"), "2026-10-05");
  assert.equal(parseDayCell("05-10-26"), "2026-10-05");
  assert.equal(parseDayCell("05-Oct-2026"), "2026-10-05");
  assert.equal(parseDayCell("5 Oct 26"), "2026-10-05");
  assert.equal(parseDayCell("2026-10-05"), "2026-10-05");
  assert.equal(parseDayCell("05/10/2026 14:22:01"), "2026-10-05");
  assert.equal(parseDayCell("31/02/2026"), null);
  assert.equal(parseDayCell("Opening Balance"), null);
});

test("narrations: receipts, lenders, own transfers, cash, and returns told apart from return charges", () => {
  assert.equal(classify("UPI/CR/1234/SHOP", 100, 0).kind, "customer");
  assert.equal(classify("NEFT CR-QUICKCASH FINANCE LTD-LOAN DISB", 100, 0).kind, "lender");
  assert.equal(classify("TRF FROM OWN A/C 1234", 100, 0).kind, "own");
  assert.equal(classify("INT PD ON BALANCE", 100, 0).kind, "interest");
  assert.deepEqual(classify("CASH DEPOSIT BY SELF", 100, 0), { kind: "customer", cash: true, bounce: null });
  assert.equal(classify("ATM WDL MG ROAD", 0, 100).kind, "cash_withdrawal");
  assert.equal(classify("NACH RTN EMI ABC FINANCE INSUFFICIENT FUNDS", 1, 0).bounce, "own");
  assert.equal(classify("I/W CHQ RET 000123", 0, 100).bounce, "own");
  assert.equal(classify("O/W CHQ RET 000456", 0, 100).bounce, "customer");
  assert.equal(classify("NACH RTN CHGS INCL GST", 0, 590).bounce, null);
});

test("split layout: header found below the bank's block, month totals per account, the balance follows", () => {
  const r = readBankRows(splitLayout(txns()), "stmt.xlsx");
  assert.deepEqual(r.coverage.periods, ["2026-08", "2026-09", "2026-10"]);
  assert.deepEqual(r.coverage.not_read, []);
  assert.equal(r.summary.bank, "Hdfc Bank");
  assert.equal(r.summary.account, "ending 1234");
  assert.ok(r.facts.every((f) => f.dimension_type === "account" && f.dimension_key === "ending 1234"));
  assert.equal(val(r.facts, "bank_credits_customers", "2026-09"), 1_000_000);
  assert.equal(val(r.facts, "bank_credits_own", "2026-09"), 50_000);
  assert.equal(val(r.facts, "bank_credits_other", "2026-09"), 1_200);
  assert.equal(val(r.facts, "bank_cash_deposits", "2026-08"), 300_000);
  assert.equal(val(r.facts, "bank_cash_withdrawals", "2026-08"), 50_000);
  assert.equal(val(r.facts, "bank_bounces_customer", "2026-10"), 1);
  assert.equal(find(r, "bank.balance_chain")?.state, "clean");
  assert.equal(find(r, "bank.bounces_own")?.state, "clean");
  assert.equal(find(r, "bank.cash_withdrawal")?.state, "clean");
  assert.equal(r.facts.find((f) => f.metric === "bank_credits_customers")?.confidence, "medium");
  assert.match(r.facts.find((f) => f.metric === "bank_credits_total")!.source_ref, /^rows \d+ to \d+$/);
});

test("an edited balance, newest-first order, own returns, lenders and heavy cash are all caught", () => {
  const ts = txns({ ownBounce: true, lender: true, cashOut: 400_000 });
  const r = readBankRows(splitLayout(ts, { tamperRow: 10, newestFirst: true }), "stmt.xlsx");
  const chain = find(r, "bank.balance_chain")!;
  assert.equal(chain.state, "finding");
  assert.equal(chain.severity, "high");
  assert.match(r.notes.join(" "), /newest transaction first/);
  assert.equal(find(r, "bank.bounces_own")?.state, "finding");
  assert.match(find(r, "bank.bounces_own")!.source_ref!, /NACH RTN EMI/);
  assert.equal(find(r, "bank.lender_credits")?.state, "finding");
  assert.equal(val(r.facts, "bank_credits_lender", "2026-09"), 300_000);
  assert.equal(find(r, "bank.cash_withdrawal")?.severity, "high");
  // The edited balance breaks the chain going into that row and coming out of it, and nowhere else.
  assert.equal((chain.source_ref!.match(/row/g) ?? []).length, 2);
});

test("Dr/Cr layout with dates in words, balances marked Cr and narrations over two lines", () => {
  const r = readBankRows(drcrLayout(txns()), "x.csv");
  assert.equal(r.summary.account, "ending 6789");
  assert.equal(val(r.facts, "bank_credits_lender", "2026-09"), 0);
  assert.equal(val(r.facts, "bank_credits_own", "2026-08"), 50_000); // "TRF FROM OWN A/C" split over two lines
  assert.equal(find(r, "bank.balance_chain")?.state, "clean");
});

test("part months, no balance column, and files that are not statements", () => {
  const ts = txns().filter((t) => !t.date.startsWith("01/08") && !t.date.startsWith("31/10"));
  const r = readBankRows(splitLayout(ts), "s.xlsx");
  assert.deepEqual(r.coverage.not_read, ["2026-08 (part month)", "2026-10 (part month)"]);
  assert.equal(r.facts.find((f) => f.metric === "bank_credits_total" && f.period_start.startsWith("2026-08"))?.confidence, "medium");
  const noBal = splitLayout(txns()).map((row) => row.slice(0, 6));
  assert.equal(find(readBankRows(noBal, "s.xlsx"), "bank.balance_chain")?.state, "not_read");
  assert.equal(findHeader([["Particulars", "Amount"]]), null);
  assert.throws(() => readBankRows([["Date", "Narration", "Debit", "Credit"]], "s.csv"), DocReadError);
  const file = (rows: string[][]): RawFile => ({ buffer: Buffer.from(""), filename: "s.csv", mimeType: "text/csv", kind: "csv", rows });
  const d = detectDocType(file(splitLayout(txns())));
  assert.equal(d.status === "matched" && d.type.id, "bank_statement");
});

// ---- across statements ------------------------------------------------------------------------------------------
let n = 0;
const store = (rows: string[][], saved = "2026-12-01T00:00:00Z"): StoredFact[] => { const id = `b${++n}`; return readBankRows(rows, "s.xlsx").facts.map((f) => ({ ...f, document_id: id, saved_at: saved })); };
const gst = (v: number) => new Map(["2026-08", "2026-09", "2026-10"].map((k) => [k, v]));

test("routing: clean when receipts cover GST sales, high when under half for three months, not read without GST", () => {
  const facts = store(splitLayout(txns()));
  assert.equal(buildBankMonthly(facts, 4, gst(1_100_000)).findings.find((f) => f.id === "bank.routing")?.state, "clean");
  const low = buildBankMonthly(facts, 4, gst(2_500_000)).findings.find((f) => f.id === "bank.routing")!;
  assert.equal(low.state, "finding");
  assert.equal(low.severity, "high");
  assert.match(low.detail, /another account/);
  assert.match(low.threshold_note!, /starting assumption/);
  assert.equal(buildBankMonthly(facts, 4, gst(1_600_000)).findings.find((f) => f.id === "bank.routing")?.severity, "medium");
  assert.equal(buildBankMonthly(facts, 4, null).findings.find((f) => f.id === "bank.routing")?.state, "not_read");
});

test("two accounts add up per month; a fresh export replaces the older one for the same account", () => {
  const a = store(splitLayout(txns()), "2026-11-01T00:00:00Z");
  const a2 = store(splitLayout(txns({ receipts: 2_000_000 })), "2026-11-20T00:00:00Z");
  const b = store(splitLayout(txns(), { account: "XXXX5555" }));
  const m = buildBankMonthly([...a, ...a2, ...b], 4, null);
  assert.deepEqual(m.accounts.map((x) => x.key), ["ending 1234", "ending 5555"]);
  assert.equal(m.rows.find((r) => r.month === "2026-09")?.customer_credits, 3_000_000);
  assert.equal(m.years[0].label, "FY27");
  assert.ok(m.findings.some((f) => f.id === "bank.cash_withdrawal.FY27" && f.state === "clean"));
});

test("a month missing between an account's statements is named", () => {
  const facts = store(splitLayout(txns())).filter((f) => !f.period_start.startsWith("2026-09"));
  const m = buildBankMonthly(facts, 4, null);
  assert.equal(m.findings.find((f) => f.id === "bank.gaps.ending 1234")?.state, "finding");
});
