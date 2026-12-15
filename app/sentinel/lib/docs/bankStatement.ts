// Sentinel - a bank account statement exported as Excel or CSV, or downloaded as a text PDF (bankPdf.ts turns its
// lines into the same rows): one row per transaction with a date, the narration,
// debit and credit (or one amount with Dr/Cr) and the running balance. The reader checks that the balance follows from
// the transactions, sorts each credit and debit by its narration (customer receipts, money from lenders, own transfers,
// cash, interest, reversals), counts returned cheques and mandates, and stores month totals per account. Narrations are
// read by rules, so the split is medium confidence and every finding lists the rows it rests on. The summary also keeps one entry
// per day with a transaction (closing balance, credits, interest charged) for the account conduct checks in
// performance/conduct.ts. See docs/doctypes/bank_statement.md.

import { bankPdfToRows, sniffBankPdf } from "./bankPdf";
import { monthBounds } from "./facts";
import { parseAmount, parseDayCell, unitFactor } from "./sheet";
import { DocReadError, type DocFinding, type DocRead, type DocType, type PeriodFact, type RawFile } from "./types";
import { PERF_THRESHOLDS as T, STARTING_ASSUMPTION } from "../performance/thresholds";

export const BANK_VERSION = 3;

export const BANK_METRICS = [
  "bank_credits_total", "bank_credits_customers", "bank_credits_lender", "bank_credits_own", "bank_credits_other",
  "bank_cash_deposits", "bank_debits_total", "bank_cash_withdrawals", "bank_closing_balance",
  "bank_bounces_own", "bank_bounces_customer", "bank_days_on_file",
];

export type TxnKind = "customer" | "lender" | "own" | "interest" | "reversal" | "cash_withdrawal" | "debit";
/** One day of a statement: [date, the balance after that day's last transaction (rupees, minus = drawn) or null when the
 * statement has no balance column, credits that day, interest charged that day]. */
export type BankDay = [string, number | null, number, number];

/** A debit narration that reads as interest charged to the account (on a cash credit or overdraft: the month's interest). */
export const INTEREST_CHARGED = /\b(int|intt|interest)\b/;

export type Txn = { row: number; date: string; narration: string; debit: number; credit: number; balance: number | null; kind: TxnKind; cash: boolean; bounce: "own" | "customer" | null };

// ---- the header row -----------------------------------------------------------------------------------------------
type Cols = { date: number; narration: number; debit: number; credit: number; amount: number; drcr: number; balance: number; ref: number };
const norm = (c: string) => c.toLowerCase().replace(/[^a-z/ ]+/g, " ").replace(/\s+/g, " ").trim();

export function findHeader(rows: string[][]): { row: number; cols: Cols } | null {
  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    const cells = rows[r].map(norm);
    const find = (re: RegExp, skip: RegExp | null = null) => cells.findIndex((c) => re.test(c) && !(skip && skip.test(c)));
    // Transaction date before value date when a sheet has both.
    let date = find(/^(txn|tran|transaction|posting|book)( ?date|\s*dt)$/);
    if (date < 0) date = find(/^(date|dt|value date|value dt)$/);
    const narration = find(/narration|description|particulars|remarks|details|transaction details/);
    const debit = find(/^(debit|withdrawals?|dr|debit amount|withdrawal amt|withdrawal amount|amount debited|paid out)( amt| amount| inr| rs)?$/);
    const credit = find(/^(credit|deposits?|cr|credit amount|deposit amt|deposit amount|amount credited|paid in)( amt| amount| inr| rs)?$/);
    const amount = find(/^(amount|txn amount|transaction amount)( inr| rs)?$/);
    const drcr = find(/^(dr ?\/ ?cr|cr ?\/ ?dr|type|dr cr|debit ?\/ ?credit)$/);
    const balance = find(/balance/);
    const ref = find(/cheque|chq|ref/);
    if (date >= 0 && narration >= 0 && ((debit >= 0 && credit >= 0) || (amount >= 0 && drcr >= 0))) return { row: r, cols: { date, narration, debit, credit, amount, drcr, balance, ref } };
  }
  return null;
}

// ---- narrations -----------------------------------------------------------------------------------------------------
const CHARGE = /\b(chg|chgs|charges?|fee|fees|gst on|penal)\b/;
const OWN_BOUNCE = /insufficient|insuff|funds? (not )?suff|exceeds arrangement|\bi\/?w\b.*\b(ret|rtn|return)|inward.*\b(ret|rtn|return)|\b(nach|ecs|ach|emi|mandate|si)\b.*\b(ret|rtn|return|bounce|fail(ed)?|reject(ed)?|dishono)|\b(ret|rtn|return|bounce|dishono)\w*\b.*\b(nach|ecs|ach|emi|mandate)\b/;
const CUSTOMER_BOUNCE = /\bo\/?w\b.*\b(ret|rtn|return)|outward.*\b(ret|rtn|return)|\b(clg|chq|cheque)\b.*\b(ret|rtn|return(ed)?|bounce|dishono)/;

export function classify(narration: string, credit: number, _debit: number): { kind: TxnKind; cash: boolean; bounce: "own" | "customer" | null } {
  const n = narration.toLowerCase();
  const charge = CHARGE.test(n);
  const bounce = charge ? null : OWN_BOUNCE.test(n) ? "own" : CUSTOMER_BOUNCE.test(n) ? "customer" : null;
  if (credit > 0) {
    const cash = /\bcash\b|\bcdm\b|by cash|cash dep/.test(n);
    if (/\breversal\b|\brev\b|\brevrsl\b|refund|reversed/.test(n) || bounce) return { kind: "reversal", cash: false, bounce };
    if (/\bint(erest)?\.?\s*(pd|paid|cr|credit|on)\b|^interest|\binterest\b/.test(n)) return { kind: "interest", cash: false, bounce };
    if (/\bloan\b|\bdisb|disburs|\bnbfc\b|fincorp|finserv|finance (ltd|limited|co)|capital (ltd|limited)|credit (ltd|limited)|lending|\bod limit\b/.test(n)) return { kind: "lender", cash: false, bounce };
    if (!cash && /\bself\b|own a\/?c|own account|inter[- ]?a\/?c|\bsweep\b|from (cc|od) a\/?c|\bfd\b.*(closure|matur|premat)|\bfd (closure|matur)/.test(n)) return { kind: "own", cash: false, bounce };
    return { kind: "customer", cash, bounce };
  }
  const cash = /\batm\b|\bcash\b|\bcwdr?\b|cash wdl|self (chq|cheque)|\bchq paid to self\b/.test(n);
  return { kind: cash ? "cash_withdrawal" : "debit", cash, bounce };
}

// ---- the statement ---------------------------------------------------------------------------------------------------
function accountKey(rows: string[][], filename: string): { key: string; printed: boolean } {
  const top = rows.slice(0, 30).map((r) => r.join(" ")).join(" \n ");
  const m = top.match(/(?:a\/?c|account)\s*(?:no|number|#)\.?\s*:?\s*[x*]*\s*(\d[\d -]{2,24}\d)/i);
  if (m) return { key: `ending ${m[1].replace(/\D/g, "").slice(-4)}`, printed: true };
  const f = filename.match(/(\d{4,})/);
  if (f) return { key: `ending ${f[1].slice(-4)}`, printed: false };
  return { key: "account not printed", printed: false };
}
function bankName(rows: string[][]): string | null {
  const top = rows.slice(0, 15).map((r) => r.join(" ")).join(" ").toLowerCase();
  const m = top.match(/\b(state bank of india|hdfc bank|icici bank|axis bank|kotak mahindra bank|yes bank|indusind bank|punjab national bank|bank of baroda|canara bank|union bank of india|bank of india|idfc first bank|federal bank|indian bank|central bank of india|rbl bank|bandhan bank|au small finance bank|south indian bank|karnataka bank|city union bank|dbs bank|standard chartered)\b/);
  return m ? m[1].replace(/\b\w/g, (c) => c.toUpperCase()) : null;
}

export function readBankRows(rows: string[][], filename: string): DocRead {
  const header = findHeader(rows);
  if (!header) throw new DocReadError("This looks like a bank statement but no header row with a date, a narration, and debit and credit (or amount and Dr/Cr) columns was found in the first 60 rows.");
  const { cols } = header;
  const unit = unitFactor(rows.slice(0, header.row + 1));
  const factor = unit?.factor ?? 1;
  const notes: string[] = [];
  const txns: Txn[] = [];
  let openingPrinted: number | null = null;
  const unreadDates: number[] = [];
  for (let r = header.row + 1; r < rows.length; r++) {
    const row = rows[r];
    const narr = (row[cols.narration] ?? "").trim();
    const date = parseDayCell(row[cols.date] ?? "");
    if (!date) {
      const text = row.join(" ").toLowerCase();
      if (/opening balance|balance b\/?f|brought forward/.test(text)) {
        const b = cols.balance >= 0 ? parseAmount(row[cols.balance]) : undefined;
        if (typeof b === "number") openingPrinted = b * factor;
        continue;
      }
      // A narration carried onto the next line.
      if (narr && txns.length && row.every((c, i) => i === cols.narration || !c.trim())) { txns.at(-1)!.narration += " " + narr; continue; }
      if (row.some((c, i) => i !== cols.narration && typeof parseAmount(c) === "number") && !/total|closing balance|carried/.test(text)) unreadDates.push(r + 1);
      continue;
    }
    let debit = 0, credit = 0;
    if (cols.debit >= 0 && cols.credit >= 0) {
      debit = Math.abs(parseAmount(row[cols.debit]) ?? 0);
      credit = Math.abs(parseAmount(row[cols.credit]) ?? 0);
    } else {
      const a = Math.abs(parseAmount(row[cols.amount]) ?? 0);
      const t = (row[cols.drcr] ?? "").trim().toLowerCase();
      if (/^(dr|d|debit)/.test(t)) debit = a;
      else if (/^(cr|c|credit)/.test(t)) credit = a;
      else { unreadDates.push(r + 1); continue; }
    }
    const balRaw = cols.balance >= 0 ? (row[cols.balance] ?? "").trim() : "";
    let balance: number | null = null;
    if (balRaw) {
      const b = parseAmount(balRaw.replace(/\s*(cr|dr)\.?$/i, ""));
      if (typeof b === "number") balance = (/dr\.?$/i.test(balRaw) ? -Math.abs(b) : b) * factor;
    }
    if (!debit && !credit) continue;
    txns.push({ row: r + 1, date, narration: narr, debit: debit * factor, credit: credit * factor, balance, kind: "debit", cash: false, bounce: null });
  }
  if (!txns.length) throw new DocReadError("The header row was found but no transactions with a date and an amount could be read under it.");
  if (unreadDates.length) notes.push(`${unreadDates.length} rows with amounts had no readable date or Dr/Cr and were left out: rows ${unreadDates.slice(0, 8).join(", ")}${unreadDates.length > 8 ? " and more" : ""}.`);
  if (!unit) notes.push("The statement does not say its unit, so amounts are read as rupees.");
  // Newest first: put it in date order without disturbing rows on the same day.
  if (txns[0].date > txns.at(-1)!.date) { txns.reverse(); notes.push("The statement lists the newest transaction first; it was read in date order."); }
  for (const t of txns) Object.assign(t, classify(t.narration, t.credit, t.debit));

  const findings: DocFinding[] = [];
  const acct = accountKey(rows, filename);
  if (!acct.printed) notes.push(acct.key === "account not printed" ? "No account number was found; months are kept under 'account not printed', so a second unnamed account would be mixed in with it." : `No account number was printed; the account is named from the file name (${acct.key}).`);

  // Running balance: each balance should be the one before it plus credits less debits.
  const withBal = txns.filter((t) => t.balance != null);
  if (withBal.length < 2) {
    findings.push({ id: "bank.balance_chain", state: "not_read", severity: "info", title: "Running balance not checked", detail: "The statement has no balance column, so it cannot be checked that the balance follows from the transactions.", source_ref: null });
  } else {
    const breaks: Txn[] = [];
    let prev: number | null = openingPrinted ?? (txns[0].balance != null ? txns[0].balance - txns[0].credit + txns[0].debit : null);
    for (const t of txns) {
      if (prev != null && t.balance != null && Math.abs(prev + t.credit - t.debit - t.balance) > 1) breaks.push(t);
      prev = t.balance ?? (prev == null ? null : prev + t.credit - t.debit);
    }
    // Several transactions on one day are sometimes listed in a different order from how the bank posted them;
    // a break that the day's net movement explains is not counted.
    const days = new Map<string, Txn[]>();
    for (const t of txns) days.set(t.date, [...(days.get(t.date) ?? []), t]);
    const real = breaks.filter((b) => {
      const day = days.get(b.date)!;
      if (day.length < 2) return true;
      const i = txns.indexOf(day[0]);
      const before = i > 0 ? txns[i - 1].balance : openingPrinted;
      const last = day.at(-1)!.balance;
      if (before == null || last == null) return true;
      return Math.abs(before + day.reduce((s, t) => s + t.credit - t.debit, 0) - last) > 1;
    });
    findings.push(real.length
      ? { id: "bank.balance_chain", state: "finding", severity: "high", title: `The running balance breaks at ${real.length} row${real.length > 1 ? "s" : ""}`, detail: "At these rows the balance is not the previous balance plus credits less debits. Rows may be missing, or the file may have been edited. Compare with the bank's own copy.", source_ref: real.slice(0, 6).map((t) => `row ${t.row} (${t.date})`).join("; ") }
      : { id: "bank.balance_chain", state: "clean", severity: "high", title: "The running balance follows from the transactions", detail: `All ${withBal.length} balances agree with the one before plus credits less debits.`, source_ref: null });
  }

  const sum = (xs: Txn[], k: "credit" | "debit") => xs.reduce((s, t) => s + t[k], 0);
  const refs = (xs: Txn[]) => xs.slice(0, 6).map((t) => `row ${t.row} (${t.date}): ${t.narration.slice(0, 60)}`).join("; ");
  const own = txns.filter((t) => t.bounce === "own"), cust = txns.filter((t) => t.bounce === "customer");
  findings.push(own.length
    ? { id: "bank.bounces_own", state: "finding", severity: "high", title: `${own.length} of the borrower's own cheques or mandates returned`, detail: "Read from narrations such as 'insufficient funds', inward returns and NACH or ECS returns. Charges for returns are not counted.", source_ref: refs(own) }
    : { id: "bank.bounces_own", state: "clean", severity: "high", title: "No returned cheques or mandates of the borrower's own", detail: "No narration reads as an inward return, insufficient funds, or a NACH or ECS return.", source_ref: null });
  if (cust.length) findings.push({ id: "bank.bounces_customer", state: "finding", severity: "medium", title: `${cust.length} cheques from customers returned`, detail: "Cheques deposited by the borrower and returned unpaid. A few are common; many point to weak buyers.", source_ref: refs(cust) });
  const lender = txns.filter((t) => t.kind === "lender");
  if (lender.length) findings.push({ id: "bank.lender_credits", state: "finding", severity: "medium", title: `${lender.length} credits read as coming from a lender`, detail: `Rs ${Math.round(sum(lender, "credit")).toLocaleString("en-IN")} in all. Check these against the borrowings the borrower has declared; an undeclared lender is an early warning sign.`, source_ref: refs(lender) });
  const debits = sum(txns, "debit"), cashOut = sum(txns.filter((t) => t.kind === "cash_withdrawal"), "debit");
  if (debits > 0) {
    const share = cashOut / debits;
    const level = share > T.cashWithdrawal.high ? "high" : share > T.cashWithdrawal.medium ? "medium" : null;
    findings.push({ id: "bank.cash_withdrawal", state: level ? "finding" : "clean", severity: level ?? "medium", title: `Cash withdrawals are ${(share * 100).toFixed(1)}% of all debits`, detail: `Rs ${Math.round(cashOut).toLocaleString("en-IN")} of Rs ${Math.round(debits).toLocaleString("en-IN")}.`, source_ref: null, threshold_note: `${STARTING_ASSUMPTION}: above ${T.cashWithdrawal.medium * 100}% medium, above ${T.cashWithdrawal.high * 100}% high` });
  }

  // Month totals for this account.
  const facts: PeriodFact[] = [];
  const months = [...new Set(txns.map((t) => t.date.slice(0, 7)))].sort();
  const first = txns[0].date, last = txns.at(-1)!.date;
  for (const key of months) {
    const [y, m] = key.split("-").map(Number);
    const b = monthBounds(y, m);
    const mt = txns.filter((t) => t.date.startsWith(key));
    const start = first > b.period_start ? first : b.period_start, end = last < b.period_end ? last : b.period_end;
    const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
    const whole = days === Number(b.period_end.slice(8));
    const ref = `rows ${mt[0].row} to ${mt.at(-1)!.row}${whole ? "" : `, ${start} to ${end} only`}`;
    const put = (metric: string, value: number | null, unitName = "INR", confidence: "high" | "medium" = whole ? "high" : "medium") =>
      facts.push({ ...b, grain: "month", metric, dimension_type: "account", dimension_key: acct.key, value, unit: unitName, source_ref: ref, confidence });
    const of = (k: TxnKind) => sum(mt.filter((t) => t.kind === k), k === "cash_withdrawal" ? "debit" : "credit");
    put("bank_credits_total", sum(mt, "credit"));
    put("bank_credits_customers", of("customer"), "INR", "medium");
    put("bank_credits_lender", of("lender"), "INR", "medium");
    put("bank_credits_own", of("own"), "INR", "medium");
    put("bank_credits_other", of("interest") + of("reversal"), "INR", "medium");
    put("bank_cash_deposits", sum(mt.filter((t) => t.credit > 0 && t.cash), "credit"), "INR", "medium");
    put("bank_debits_total", sum(mt, "debit"));
    put("bank_cash_withdrawals", of("cash_withdrawal"), "INR", "medium");
    const lastBal = [...mt].reverse().find((t) => t.balance != null)?.balance ?? null;
    if (whole || key === months.at(-1)) put("bank_closing_balance", lastBal);
    put("bank_bounces_own", mt.filter((t) => t.bounce === "own").length, "count", "medium");
    put("bank_bounces_customer", mt.filter((t) => t.bounce === "customer").length, "count", "medium");
    put("bank_days_on_file", days, "count", "high");
  }
  // Day by day, for the conduct checks.
  const daily: BankDay[] = [];
  for (const t of txns) {
    const last = daily.at(-1);
    const d: BankDay = last && last[0] === t.date ? last : [t.date, null, 0, 0];
    if (d !== last) daily.push(d);
    if (t.balance != null) d[1] = t.balance;
    d[2] += t.credit;
    if (t.debit > 0 && INTEREST_CHARGED.test(t.narration.toLowerCase())) d[3] += t.debit;
  }
  for (const d of daily) { d[2] = Math.round(d[2] * 100) / 100; d[3] = Math.round(d[3] * 100) / 100; }

  const partial = months.filter((k) => facts.some((f) => f.period_start.startsWith(k) && f.metric === "bank_days_on_file" && f.value !== Number(monthBounds(Number(k.slice(0, 4)), Number(k.slice(5))).period_end.slice(8))));
  if (partial.length) notes.push(`Part months: ${partial.join(", ")}. Their totals cover only the days on the statement.`);

  return {
    doc_type: "bank_statement",
    reader_version: BANK_VERSION,
    period_start: first,
    period_end: last,
    facts,
    findings,
    coverage: { periods: months, not_read: partial.map((k) => `${k} (part month)`) },
    notes,
    summary: { bank: bankName(rows), account: acct.key, from: first, to: last, transactions: txns.length, credits: Math.round(sum(txns, "credit")), debits: Math.round(debits), daily },
  };
}

export function sniffBank(file: RawFile): number {
  if (file.kind === "pdf") return file.pages?.length ? sniffBankPdf(file.pages) : 0;
  if (!file.rows?.length) return 0;
  const h = findHeader(file.rows);
  const text = file.rows.slice(0, 20).map((r) => r.join(" ")).join(" ").toLowerCase();
  const words = /account statement|statement of account|bank statement|a\/c no|account no|ifsc|branch/.test(text);
  if (h && h.cols.balance >= 0) return words ? 0.95 : 0.85;
  if (h) return 0.6;
  return words ? 0.2 : 0;
}

export const bankStatementType: DocType = {
  id: "bank_statement",
  label: "Bank account statement (Excel, CSV or text PDF)",
  version: BANK_VERSION,
  accepts: ["xlsx", "csv", "pdf"],
  sniff: sniffBank,
  read: (file) => {
    if (file.kind === "pdf") {
      const pdf = bankPdfToRows(file.pages ?? []);
      const read = readBankRows(pdf.rows, file.filename);
      return { ...read, notes: [...pdf.notes, ...read.notes] };
    }
    if (!file.rows?.length) throw new DocReadError("The bank statement has no rows to read.");
    return readBankRows(file.rows, file.filename);
  },
  checks: [],
  exportMap: [{ table: "FactMonthly", metrics: BANK_METRICS }],
};
