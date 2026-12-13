// Bank statements as text PDFs: three layouts drawn from the same made-up transactions must give the same month totals
// as the Excel export; debit or credit is told by the running balance; page headings, footers and wrapped narrations
// do not leak into transactions. Made-up accounts only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bankPdfToRows, isHeaderLine, splitTxnLine } from "../../app/sentinel/lib/docs/bankPdf";
import { bankStatementType, readBankRows } from "../../app/sentinel/lib/docs/bankStatement";
import { toRawFile } from "../../app/sentinel/lib/docs/rawFile";
import { detectDocType } from "../../app/sentinel/lib/docs/registry";
import type { DocRead } from "../../app/sentinel/lib/docs/types";
import { splitLayout, txns } from "./fixtures/bank/make";
import { drcrPdf, sbiPdf, splitPdf } from "./fixtures/bank/makePdf";

const ctx = { fyStartMonth: 4 };
const finding = (r: DocRead, id: string) => r.findings.find((f) => f.id === id);
const totals = (r: DocRead) => r.facts.filter((f) => f.metric !== "bank_closing_balance").map((f) => `${f.period_start} ${f.metric} ${f.value}`).sort();

async function readPdf(buf: Buffer, name: string): Promise<DocRead> {
  const raw = await toRawFile(buf, name, "application/pdf");
  const d = detectDocType(raw);
  assert.equal(d.status, "matched");
  assert.equal(d.status === "matched" && d.type.id, "bank_statement");
  return bankStatementType.read(raw, ctx);
}

test("a transaction line: date, words, value date dropped, amounts and marks at the end", () => {
  const a = splitTxnLine("07/08/2026 NEFT DR-SUPPLIER ONE N123 07/08/2026 6,00,000.00 1,00,000.00 Cr", 1)!;
  assert.equal(a.date, "2026-08-07");
  assert.equal(a.narration, "NEFT DR-SUPPLIER ONE N123");
  assert.deepEqual(a.amounts, [600000, 100000]);
  assert.equal(a.balanceDr, false);
  const b = splitTxnLine("05 Aug 2026 ATM WDL 0004 - 5,000.00 -12,500.00", 1)!;
  assert.deepEqual(b.amounts, [5000, 12500]);
  assert.equal(b.balanceDr, true);
  const c = splitTxnLine("05-Aug-26 INT PD 0.00 1,200.00 41,200.00Cr", 1)!;
  assert.deepEqual(c.amounts, [0, 1200, 41200]);
  const d = splitTxnLine("01/08/2026 UPI PAYMENT 2,500.00 Dr 97,500.00", 1)!;
  assert.equal(d.marker, "dr");
  assert.equal(splitTxnLine("Page 1 of 3", 1), null);
  assert.equal(splitTxnLine("Account No : 000123", 1), null);
  // A cheque number with no decimals stays in the narration.
  assert.equal(splitTxnLine("01/08/2026 CHQ 000456 PAID 1,000.00 9,000.00", 1)!.narration, "CHQ 000456 PAID");
  assert.ok(isHeaderLine("Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance"));
  assert.ok(!isHeaderLine("Statement From : 01/08/2026 To : 31/10/2026"));
});

test("three PDF layouts give the same month totals as the Excel export of the same account", async () => {
  const ts = txns({ ownBounce: true, lender: true });
  const excel = readBankRows(splitLayout(ts), "hdfc.xlsx");
  for (const [name, make] of [["hdfc.pdf", splitPdf], ["sbi.pdf", sbiPdf], ["kotak.pdf", drcrPdf]] as const) {
    const r = await readPdf(await make(ts), name);
    assert.equal(r.reader_version, 2);
    assert.deepEqual(totals(r), totals(excel), name);
    assert.equal(finding(r, "bank.balance_chain")?.state, "clean", name);
    assert.equal(finding(r, "bank.bounces_own")?.state, "finding", name);
    assert.equal(finding(r, "bank.lender_credits")?.state, "finding", name);
    assert.ok(r.notes.some((n) => /running balance/.test(n)), name);
  }
});

test("letterhead, page numbers and the closing summary stay out; a narration wrapped across a page joins its line", async () => {
  const r = await readPdf(await splitPdf(txns()), "hdfc.pdf");
  assert.equal(r.summary.transactions, 27);
  assert.equal(r.summary.bank, "Hdfc Bank");
  assert.equal(r.summary.account, "ending 1234");
  assert.ok(r.notes.some((n) => /repeats on \d later page/.test(n)));
  const raw = await toRawFile(await splitPdf(txns()), "hdfc.pdf", "application/pdf");
  const { rows } = bankPdfToRows(raw.pages!);
  assert.ok(!rows.some((row) => /page \d+ of|computer generated|statement summary/i.test(row[1] ?? "")));
  assert.ok(rows.some((row) => /RAMESH T RADERS\/PAYMENT$/.test(row[1] ?? "")));
});

test("an edited balance in the PDF is reported as a break, not hidden by the debit or credit guess", async () => {
  const r = await readPdf(await splitPdf(txns(), { tamperRow: 5 }), "hdfc.pdf");
  assert.equal(finding(r, "bank.balance_chain")?.state, "finding");
});

test("an overdrawn account: balances printed with Dr still side each amount", () => {
  const page = [
    "Account Statement",
    "Date Description Debit Credit Balance",
    "01/08/2026 OPENING BALANCE 50,000.00 Dr",
    "02/08/2026 NEFT CR-RAMESH TRADERS 30,000.00 20,000.00 Dr",
    "03/08/2026 RTGS DR-SUPPLIER 40,000.00 60,000.00 Dr",
    "04/08/2026 UPI/CR/SHOP 70,000.00 10,000.00 Cr",
  ].join("\n");
  const out = bankPdfToRows([{ num: 1, text: page }]);
  const body = out.rows.slice(out.rows.findIndex((r) => r[0] === "Date") + 1);
  assert.deepEqual(body, [
    ["", "Opening Balance", "", "", "-50000.00"],
    ["2026-08-02", "NEFT CR-RAMESH TRADERS", "", "30000.00", "-20000.00"],
    ["2026-08-03", "RTGS DR-SUPPLIER", "40000.00", "", "-60000.00"],
    ["2026-08-04", "UPI/CR/SHOP", "", "70000.00", "10000.00"],
  ]);
  const r = readBankRows(out.rows, "od.pdf");
  assert.equal(finding(r, "bank.balance_chain")?.state, "clean");
});

test("with no opening balance and no Dr or Cr, the first line is left out and said so; the rest are read", () => {
  const page = [
    "Date Particulars Withdrawals Deposits Balance",
    "01/08/2026 UPI/CR/SHOP 5,000.00 105,000.00",
    "02/08/2026 RENT 20,000.00 85,000.00",
    "03/08/2026 CARD SALES 15,000.00 100,000.00",
  ].join("\n");
  const out = bankPdfToRows([{ num: 1, text: page }]);
  assert.ok(out.notes.some((n) => /1 transaction could not be told as debit or credit.*2026-08-01 p\.1/.test(n)));
  const r = readBankRows(out.rows, "x.pdf");
  assert.equal(r.summary.transactions, 2);
  assert.equal(r.summary.debits, 20000);
  assert.equal(r.summary.credits, 15000);
});

test("a dated line whose amounts are printed on the line below is joined to them", () => {
  const page = [
    "Date Narration Withdrawal Deposit Balance",
    "Opening Balance : 10,000.00",
    "01/08/2026 NEFT CR-A VERY LONG",
    "CUSTOMER NAME 2,000.00 12,000.00",
    "02/08/2026 ATM WDL 1,000.00 11,000.00",
  ].join("\n");
  const out = bankPdfToRows([{ num: 1, text: page }]);
  const body = out.rows.slice(out.rows.findIndex((r) => r[0] === "Date") + 1);
  assert.deepEqual(body.slice(1), [
    ["2026-08-01", "NEFT CR-A VERY LONG CUSTOMER NAME", "", "2000.00", "12000.00"],
    ["2026-08-02", "ATM WDL", "1000.00", "", "11000.00"],
  ]);
});

test("a PDF with no statement table is not taken for a bank statement", () => {
  const raw = { buffer: Buffer.from(""), filename: "x.pdf", mimeType: "application/pdf", kind: "pdf" as const, pages: [{ num: 1, text: "Consolidated Balance Sheet\nTotal assets 2,000.00 1,850.00\nRevenue from operations 1,000.00 900.00" }] };
  assert.equal(bankStatementType.sniff(raw), 0);
});
