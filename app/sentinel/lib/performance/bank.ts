// Sentinel - bank statements over time: credits and debits per month across every account on file, sales routing
// (receipts from customers against GST sales including tax) and cash withdrawals, from docs/performance/METRICS.md
// "Cash and routing". Routing can only see the accounts on file, so a low ratio may mean another account, not
// missing sales; the finding says so. With the statements' daily balances and the facility terms, each month also carries
// the account conduct status from conduct.ts (SMA and out of order).

import { fiscalYearOfMonth, monthLabel } from "../docs/facts";
import type { DocFinding } from "../docs/types";
import { buildConduct, type Conduct, type ConductInput, type ConductStatus } from "./conduct";
import type { StoredFact } from "./monthly";
import type { Monthly } from "./series";
import { PERF_THRESHOLDS as T, STARTING_ASSUMPTION } from "./thresholds";

export type BankRow = {
  month: string;
  label: string;
  accounts: string[];
  credits: number | null; // rupees, all accounts
  customer_credits: number | null;
  lender_credits: number | null;
  own_credits: number | null;
  cash_deposits: number | null;
  debits: number | null;
  cash_withdrawals: number | null;
  cash_pct: number | null; // cash withdrawals / debits
  closing_balance: number | null;
  bounces_own: number;
  bounces_customer: number;
  part_month: boolean;
  gst_sales_incl_tax: number | null;
  routing: number | null; // customer credits / GST sales incl. tax
  // Account conduct (conduct.ts), null when not worked out for the month.
  peak_drawn: number | null; // rupees, the drawn accounts added together
  conduct_line: number | null; // the lower of the limits and drawing power on the month's last day
  days_over_line: number | null;
  longest_over_line: number | null; // days running, as RBI counts them
  interest_charged: number | null;
  conduct_status: ConductStatus | null;
};

export type BankYear = { fy: number; label: string; months: number; debits: number; cash_withdrawals: number; cash_pct: number | null };
export type BankMonthly = { rows: BankRow[]; years: BankYear[]; accounts: { key: string; first: string; last: string; gaps: string[] }[]; findings: DocFinding[]; conduct: Conduct | null };

const rs = (v: number) => `Rs ${Math.round(v).toLocaleString("en-IN")}`;
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const addMonth = (key: string, n: number) => { const d = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

/** `conduct` adds the account conduct checks: the statements' daily balances, the facility terms and drawing power. */
export function buildBankMonthly(facts: StoredFact[], fyStartMonth: number, gstSalesInclTax: Monthly | null, conductInput: ConductInput | null = null): BankMonthly {
  // Per account and month, the later save wins (a fresh export replaces an older one for the same months).
  const cell = new Map<string, Map<string, Map<string, { value: number | null; saved: string; confidence: string }>>>(); // month -> account -> metric
  for (const f of facts) {
    if (f.grain !== "month" || f.dimension_type !== "account" || !f.metric.startsWith("bank_")) continue;
    const month = f.period_start.slice(0, 7);
    const byAcct = cell.get(month) ?? new Map();
    const m = byAcct.get(f.dimension_key) ?? new Map();
    const saved = f.saved_at ?? "";
    const prev = m.get(f.metric);
    if (!prev || saved >= prev.saved) m.set(f.metric, { value: f.value, saved, confidence: f.confidence });
    byAcct.set(f.dimension_key, m);
    cell.set(month, byAcct);
  }
  const rows: BankRow[] = [...cell.keys()].sort().map((month) => {
    const byAcct = cell.get(month)!;
    const total = (k: string) => {
      let s = 0, any = false;
      for (const m of byAcct.values()) { const v = m.get(k)?.value; if (v != null) { s += v; any = true; } }
      return any ? s : null;
    };
    const days = [...byAcct.values()].map((m) => m.get("bank_days_on_file")?.value ?? null);
    const full = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
    const part = days.some((d) => d != null && d < full);
    const debits = total("bank_debits_total"), cashOut = total("bank_cash_withdrawals"), cust = total("bank_credits_customers");
    const gst = gstSalesInclTax?.get(month) ?? null;
    return {
      month, label: monthLabel(month), accounts: [...byAcct.keys()].sort(),
      credits: total("bank_credits_total"), customer_credits: cust, lender_credits: total("bank_credits_lender"), own_credits: total("bank_credits_own"),
      cash_deposits: total("bank_cash_deposits"), debits, cash_withdrawals: cashOut, cash_pct: debits && cashOut != null && debits > 0 ? cashOut / debits : null,
      closing_balance: total("bank_closing_balance"), bounces_own: total("bank_bounces_own") ?? 0, bounces_customer: total("bank_bounces_customer") ?? 0,
      part_month: part, gst_sales_incl_tax: gst, routing: !part && cust != null && gst && gst > 0 ? cust / gst : null,
      peak_drawn: null, conduct_line: null, days_over_line: null, longest_over_line: null, interest_charged: null, conduct_status: null,
    };
  });
  const conduct = conductInput ? buildConduct(conductInput) : null;
  for (const c of conduct?.months ?? []) {
    const r = rows.find((x) => x.month === c.month);
    if (!r || !c.days_known) continue;
    Object.assign(r, { peak_drawn: c.peak_drawn, conduct_line: c.line_at_end, days_over_line: c.line_at_end == null ? null : c.days_over, longest_over_line: c.line_at_end == null ? null : c.longest_over, interest_charged: c.interest, conduct_status: c.status });
  }

  // Accounts and the months missing between each one's first and last.
  const accounts = [...new Set(rows.flatMap((r) => r.accounts))].sort().map((key) => {
    const ms = rows.filter((r) => r.accounts.includes(key)).map((r) => r.month);
    const gaps: string[] = [];
    for (let k = ms[0]; k < ms.at(-1)!; k = addMonth(k, 1)) if (!ms.includes(k)) gaps.push(k);
    return { key, first: ms[0], last: ms.at(-1)!, gaps };
  });

  const findings: DocFinding[] = [];
  for (const a of accounts.filter((x) => x.gaps.length)) {
    findings.push({ id: `bank.gaps.${a.key}`, state: "finding", severity: "medium", title: `Account ${a.key}: ${a.gaps.length} month${a.gaps.length > 1 ? "s" : ""} missing between statements`, detail: `No statement on file for ${a.gaps.map(monthLabel).join(", ")}. Totals for those months leave this account out.`, source_ref: null });
  }

  // Routing: months running below the bands. Needs GSTR-3B; part months are left out.
  const note = `${STARTING_ASSUMPTION}: below ${pct(T.routing.medium)} for ${T.routing.months} months running medium, below ${pct(T.routing.high)} high`;
  const withRouting = rows.filter((r) => r.routing != null);
  if (!gstSalesInclTax || !withRouting.length) {
    findings.push({ id: "bank.routing", state: "not_read", severity: "info", title: "Sales routing not worked out", detail: !gstSalesInclTax ? "Routing compares receipts from customers with GST sales, and no GSTR-3B is on file." : "No whole month has both a bank statement and a GSTR-3B.", source_ref: null });
  } else {
    const run = (limit: number) => {
      let best: BankRow[] = [], cur: BankRow[] = [];
      for (const r of withRouting) {
        const next = cur.length && addMonth(cur.at(-1)!.month, 1) === r.month;
        if (r.routing! < limit) cur = next || !cur.length ? [...cur, r] : [r]; else cur = [];
        if (cur.length > best.length) best = cur;
      }
      return best;
    };
    const high = run(T.routing.high), med = run(T.routing.medium);
    const hit = high.length >= T.routing.months ? { level: "high" as const, r: high } : med.length >= T.routing.months ? { level: "medium" as const, r: med } : null;
    const all = withRouting.reduce((s, r) => s + r.customer_credits!, 0) / withRouting.reduce((s, r) => s + r.gst_sales_incl_tax!, 0);
    findings.push(hit
      ? { id: "bank.routing", state: "finding", severity: hit.level, title: `Receipts from customers were ${pct(Math.max(...hit.r.map((r) => r.routing!)))} or less of GST sales for ${hit.r.length} months running`, detail: `${hit.r[0].label} to ${hit.r.at(-1)!.label}. Over all ${withRouting.length} months with both, receipts were ${pct(all)} of GST sales including tax. Only the accounts on file are counted (${accounts.map((a) => a.key).join(", ")}); ask whether sales are collected in another account.`, source_ref: "bank statements; GSTR-3B 3.1", threshold_note: note }
      : { id: "bank.routing", state: "clean", severity: "info", title: `Receipts from customers were ${pct(all)} of GST sales including tax`, detail: `${withRouting.length} whole months with both; never below ${pct(T.routing.medium)} for ${T.routing.months} months running.`, source_ref: "bank statements; GSTR-3B 3.1", threshold_note: note });
  }

  // Cash withdrawals by financial year.
  const years: BankYear[] = [];
  for (const fy of [...new Set(rows.map((r) => fiscalYearOfMonth(r.month, fyStartMonth)))].sort()) {
    const ms = rows.filter((r) => fiscalYearOfMonth(r.month, fyStartMonth) === fy && r.debits != null);
    const debits = ms.reduce((s, r) => s + r.debits!, 0), cash = ms.reduce((s, r) => s + (r.cash_withdrawals ?? 0), 0);
    const share = debits > 0 ? cash / debits : null;
    const label = `FY${String(fy % 100).padStart(2, "0")}`;
    years.push({ fy, label, months: ms.length, debits, cash_withdrawals: cash, cash_pct: share });
    if (share == null) continue;
    const level = share > T.cashWithdrawal.high ? "high" : share > T.cashWithdrawal.medium ? "medium" : null;
    findings.push({ id: `bank.cash_withdrawal.${label}`, state: level ? "finding" : "clean", severity: level ?? "info", title: `${label}: cash withdrawals ${pct(share)} of debits`, detail: `${rs(cash)} of ${rs(debits)} over ${ms.length} month${ms.length === 1 ? "" : "s"} on file.`, source_ref: "bank statements", threshold_note: `${STARTING_ASSUMPTION}: above ${pct(T.cashWithdrawal.medium)} medium, above ${pct(T.cashWithdrawal.high)} high` });
  }

  const bounced = rows.filter((r) => r.bounces_own > 0);
  if (rows.length) {
    findings.push(bounced.length
      ? { id: "bank.bounces_own", state: "finding", severity: "high", title: `The borrower's own cheques or mandates returned in ${bounced.length} month${bounced.length > 1 ? "s" : ""}`, detail: bounced.map((r) => `${r.label}: ${r.bounces_own}`).join("; ") + ".", source_ref: "bank statements" }
      : { id: "bank.bounces_own", state: "clean", severity: "info", title: "No returned cheques or mandates of the borrower's own in any month on file", detail: `${rows.length} months.`, source_ref: "bank statements" });
  }
  const lender = rows.filter((r) => (r.lender_credits ?? 0) > 0);
  if (lender.length) findings.push({ id: "bank.lender_credits", state: "finding", severity: "medium", title: `Credits read as from lenders in ${lender.length} month${lender.length > 1 ? "s" : ""}`, detail: `${rs(lender.reduce((s, r) => s + r.lender_credits!, 0))} in all. Check them against the borrowings on record.`, source_ref: "bank statements" });
  findings.push(...(conduct?.findings ?? []));
  return { rows, years, accounts, findings, conduct };
}
