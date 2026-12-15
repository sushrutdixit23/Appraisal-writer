// Sentinel - account conduct of the cash credit and overdraft accounts on file, day by day, against RBI's tests.
//
// RBI (Commercial Banks - Resolution of Stressed Assets) Directions, 2025, para 15: for cash credit and overdraft, SMA-1 is the
// outstanding balance "continuously in excess of the sanctioned limit or drawing power, whichever is lower" for more than 30 days
// and up to 60, SMA-2 for more than 60 days and up to 90.
// RBI (Commercial Banks - Income Recognition, Asset Classification and Provisioning) Directions, 2025, para 5(7): a CC / OD account
// is "out of order" when (i) the balance stays continuously above the sanctioned limit / drawing power for 90 days, (ii) the balance
// is below it but there are no credits continuously for 90 days, or (iii) the balance is below it but credits do not cover the
// interest debited during the previous 90 days (Explanation 1: that period includes the day being run). Para 42(2) makes an
// account that remains out of order an NPA.
//
// Days are counted as para 31's Illustration I counts them: an account first over the line on 31 March reaches 30 days on
// 30 April, 60 on 30 May and 90 on 29 June.
//
// What Sentinel can and cannot see. It works from the statements on file, not the bank's own day-end run, so the status is "by the
// statements on file". An account counts as a cash credit or overdraft account when its balance runs in debit on some day; every
// such account is added together and set against all working capital limits in force, because a statement does not say which
// facility it belongs to. Drawing power for a day is Sentinel's working from the previous month's stock statement
// (lib/facilities.ts); with none, the sanctioned limit alone is the line. A day with no statement for an account breaks every run.

import { termsOn, type FacilityRow } from "../facilities";
import { monthLabel } from "../docs/facts";
import type { BankDay } from "../docs/bankStatement";
import type { DocFinding } from "../docs/types";

/** One saved statement's days, as the bank statement reader keeps them in its summary. */
export type StatementDays = { account: string; from: string; to: string; saved: string; days: BankDay[] };

export type ConductInput = {
  statements: StatementDays[];
  facilities: FacilityRow[];
  /** Drawing power to use worked out from each month's stock statement (rupees), keyed by YYYY-MM. */
  dp: Map<string, number | null>;
  /** Bank statements on file, counting those saved before the reader kept days, so the result can say they need adding again. */
  bank_docs: number;
};

export const CONDUCT_STATUSES = ["Regular", "SMA-1", "SMA-2", "Out of order"] as const;
export type ConductStatus = (typeof CONDUCT_STATUSES)[number];

export type ConductDay = {
  date: string;
  known: boolean;
  drawn: number | null; // rupees outstanding across the drawn accounts
  line: number | null; // the lower of the limits in force and drawing power
  line_basis: "limit" | "limit and drawing power" | null;
  credits: number;
  interest: number;
  over_days: number; // days continuously above the line, as RBI counts them (0 = not above it)
  no_credit_days: number;
  interest_short: boolean; // test (iii) on this day
  status: ConductStatus | null;
};

export type ConductMonth = {
  month: string;
  label: string;
  days_known: number;
  peak_drawn: number | null;
  line_at_end: number | null;
  days_over: number;
  longest_over: number;
  credits: number;
  interest: number;
  status: ConductStatus | null; // the worst status on any day of the month
};

export type Conduct = { accounts: string[]; days: ConductDay[]; months: ConductMonth[]; findings: DocFinding[] };

const RULES = "RBI Resolution of Stressed Assets Directions 2025 para 15; RBI IRACP Directions 2025 para 5(7) and 42(2)";
const dayMs = 86400000;
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(at(d) + n * dayMs);
const prevMonth = (m: string) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 2, 1)); return d.toISOString().slice(0, 7); };
const rs = (v: number) => `Rs ${Math.round(v).toLocaleString("en-IN")}`;
const rank = (s: ConductStatus | null) => (s == null ? -1 : CONDUCT_STATUSES.indexOf(s));
const worst = (a: ConductStatus | null, b: ConductStatus | null) => (rank(b) > rank(a) ? b : a);

/** The status for a run of days above the line: 30 days counted makes SMA-1, 60 SMA-2, 90 out of order. */
export function overStatus(overDays: number): ConductStatus {
  return overDays >= 90 ? "Out of order" : overDays >= 60 ? "SMA-2" : overDays >= 30 ? "SMA-1" : "Regular";
}

/** Drawing power for a day: the latest month before the day's month that has a working. */
function dpFor(month: string, dp: Map<string, number | null>, keys: string[]): number | null {
  const before = prevMonth(month);
  for (let i = keys.length - 1; i >= 0; i--) if (keys[i] <= before) { const v = dp.get(keys[i]); if (v != null) return v; }
  return null;
}

export function buildConduct(input: ConductInput): Conduct {
  // Per account: day -> entry, the later save winning; and the days each account's statements cover.
  type Acct = { entries: Map<string, BankDay>; covered: Set<string>; first: string; last: string };
  const accts = new Map<string, Acct>();
  const sorted = [...input.statements].filter((s) => s.days.length && s.from && s.to && s.from <= s.to).sort((a, b) => a.saved.localeCompare(b.saved));
  for (const s of sorted) {
    const a = accts.get(s.account) ?? { entries: new Map(), covered: new Set(), first: s.from, last: s.to };
    for (const d of s.days) a.entries.set(d[0], d);
    for (let d = s.from; d <= s.to; d = addDays(d, 1)) a.covered.add(d);
    if (s.from < a.first) a.first = s.from;
    if (s.to > a.last) a.last = s.to;
    accts.set(s.account, a);
  }

  const findings: DocFinding[] = [];
  const legacy = input.bank_docs - input.statements.length;
  if (!accts.size) {
    findings.push({ id: "bank.conduct.status", state: "not_read", severity: "info", title: "Account conduct not checked", detail: input.bank_docs ? "The bank statements on file were saved before Sentinel kept daily balances. Delete them and add them again to check SMA and out-of-order status." : "No bank statement is on file.", source_ref: null });
    return { accounts: [], days: [], months: [], findings };
  }

  // End-of-day balance per account per day, carried over days with no transaction inside the statements' cover.
  const balances = new Map<string, Map<string, number | null>>();
  for (const [key, a] of accts) {
    const m = new Map<string, number | null>();
    let bal: number | null = null;
    for (let d = a.first; d <= a.last; d = addDays(d, 1)) {
      if (!a.covered.has(d)) { bal = null; continue; }
      const e = a.entries.get(d);
      if (e && e[1] != null) bal = e[1];
      m.set(d, bal);
    }
    balances.set(key, m);
  }
  const drawnAccts = [...accts.keys()].filter((k) => [...balances.get(k)!.values()].some((b) => b != null && b < 0)).sort();
  if (!drawnAccts.length) {
    findings.push({ id: "bank.conduct.status", state: "not_read", severity: "info", title: "No account on file runs in debit", detail: `None of the ${accts.size} account${accts.size === 1 ? "" : "s"} on file (${[...accts.keys()].sort().join(", ")}) shows a debit balance, so there is no cash credit or overdraft account to check. If a cash credit statement prints its balance without Dr or a minus sign, Sentinel reads it as a credit balance.`, source_ref: "bank statements" });
    return { accounts: [], days: [], months: [], findings };
  }

  const first = drawnAccts.map((k) => accts.get(k)!.first).sort()[0];
  const last = drawnAccts.map((k) => accts.get(k)!.last).sort().at(-1)!;
  const dpKeys = [...input.dp.keys()].sort();
  const days: ConductDay[] = [];
  let over = 0, noCredit = 0;
  const window: ConductDay[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    // A day is known when every drawn account whose statements span it has a balance for it.
    const live = drawnAccts.filter((k) => accts.get(k)!.first <= d && d <= accts.get(k)!.last);
    const bals = live.map((k) => balances.get(k)!.get(d) ?? null);
    const known = live.length > 0 && bals.every((b) => b != null);
    let credits = 0, interest = 0;
    for (const k of live) { const e = accts.get(k)!.entries.get(d); if (e) { credits += e[2]; interest += e[3]; } }
    const limits = termsOn(d, input.facilities).filter((f) => f.kind === "working_capital");
    const limit = limits.length ? limits.reduce((s, f) => s + f.sanctioned_limit, 0) : null;
    const dp = limit != null ? dpFor(d.slice(0, 7), input.dp, dpKeys) : null;
    const line = limit == null ? null : dp != null ? Math.min(limit, dp) : limit;
    const drawn = known ? bals.reduce((s: number, b) => s + Math.max(0, -(b as number)), 0) : null;
    const day: ConductDay = { date: d, known, drawn, line, line_basis: limit == null ? null : dp != null ? "limit and drawing power" : "limit", credits, interest, over_days: 0, no_credit_days: 0, interest_short: false, status: null };
    if (!known) { over = 0; noCredit = 0; window.length = 0; days.push(day); continue; }
    const above = line != null && drawn! > line + 1;
    // Para 31's count: the first day above the line is day 0, so 30 days later the account has been over for 30 days.
    over = above ? over + 1 : 0;
    day.over_days = above ? over - 1 : 0;
    noCredit = drawn! > 0 && !above && credits === 0 ? noCredit + 1 : 0;
    day.no_credit_days = noCredit ? noCredit - 1 : 0;
    window.push(day);
    if (window.length > 90) window.shift();
    if (window.length === 90 && drawn! > 0 && !above) {
      const int = window.reduce((s, x) => s + x.interest, 0), cr = window.reduce((s, x) => s + x.credits, 0);
      day.interest_short = int > 0 && cr < int;
    }
    let status: ConductStatus = line == null ? "Regular" : overStatus(day.over_days);
    if (day.no_credit_days >= 90 || day.interest_short) status = "Out of order";
    day.status = line == null && status === "Regular" ? null : status;
    days.push(day);
  }

  // Months.
  const months: ConductMonth[] = [];
  for (const m of [...new Set(days.map((d) => d.date.slice(0, 7)))].sort()) {
    const md = days.filter((d) => d.date.startsWith(m));
    const known = md.filter((d) => d.known);
    let status: ConductStatus | null = null;
    for (const d of known) status = worst(status, d.status);
    const lastKnown = known.at(-1);
    months.push({
      month: m, label: monthLabel(m), days_known: known.length,
      peak_drawn: known.length ? Math.max(...known.map((d) => d.drawn!)) : null,
      line_at_end: lastKnown?.line ?? null,
      days_over: known.filter((d) => d.line != null && d.drawn! > d.line + 1).length,
      longest_over: known.reduce((s, d) => Math.max(s, d.over_days), 0),
      credits: Math.round(known.reduce((s, d) => s + d.credits, 0)), interest: Math.round(known.reduce((s, d) => s + d.interest, 0)),
      status,
    });
  }

  const acctNote = `Accounts that run in debit, added together: ${drawnAccts.join(", ")}.`;
  const gaps = days.filter((d) => !d.known).length;
  const gapNote = gaps ? ` ${gaps} day${gaps === 1 ? "" : "s"} between ${first} and ${last} have no statement for every one of them, and each such day breaks the count.` : "";
  const legacyNote = legacy > 0 ? ` ${legacy} statement${legacy === 1 ? " was" : "s were"} saved before Sentinel kept daily balances and ${legacy === 1 ? "is" : "are"} left out; add ${legacy === 1 ? "it" : "them"} again to count ${legacy === 1 ? "it" : "them"}.` : "";
  const known = days.filter((d) => d.known);
  const latest = known.at(-1);

  // Latest day: where the account stands now, by the statements on file.
  if (latest) {
    const hasLine = latest.line != null;
    const why = latest.status === "Out of order"
      ? latest.over_days >= 90 ? `drawings have been above the ${latest.line_basis === "limit" ? "limit" : "limit or drawing power"} of ${rs(latest.line!)} for ${latest.over_days} days running`
        : latest.no_credit_days >= 90 ? `there has been no credit for ${latest.no_credit_days} days running` : "credits over the last 90 days do not cover the interest charged in them"
      : latest.over_days > 0 ? `drawings of ${rs(latest.drawn!)} have been above the ${latest.line_basis === "limit" ? "limit" : "limit or drawing power"} of ${rs(latest.line!)} for ${latest.over_days} day${latest.over_days === 1 ? "" : "s"}`
        : hasLine ? `drawings of ${rs(latest.drawn!)} are within ${rs(latest.line!)}` : "";
    const sev = latest.status === "Out of order" || latest.status === "SMA-2" ? "high" : latest.status === "SMA-1" ? "medium" : "info";
    findings.push(!hasLine
      ? { id: "bank.conduct.status", state: "not_read", severity: "info", title: "SMA status not worked out: no working capital limit is entered", detail: `Enter the working capital facility with its sanctioned limit to check drawings against it. ${acctNote}${gapNote}${legacyNote}`, source_ref: "bank statements", threshold_note: RULES }
      : { id: "bank.conduct.status", state: sev === "info" ? "clean" : "finding", severity: sev, title: `${latest.status} by the statements on file, as of ${latest.date}`, detail: `On ${latest.date} ${why}. ${latest.line_basis === "limit" ? "No stock statement gives drawing power for that day, so the sanctioned limit alone is the line. " : ""}${acctNote}${gapNote}${legacyNote}`, source_ref: "bank statements; facility terms; stock statements", threshold_note: RULES });
  }

  // History: the longest run above the line.
  if (known.some((d) => d.line != null)) {
    let best: ConductDay | null = null;
    for (const d of known) if (d.over_days > (best?.over_days ?? 0)) best = d;
    if (best && best.over_days >= 30) {
      const start = addDays(best.date, -best.over_days);
      findings.push({ id: "bank.conduct.over_line", state: "finding", severity: best.over_days >= 60 ? "high" : "medium", title: `Drawings stayed above the limit or drawing power for ${best.over_days} days running (${overStatus(best.over_days)})`, detail: `From ${start} to ${best.date}, when ${rs(best.drawn!)} was drawn against ${rs(best.line!)}. ${acctNote}`, source_ref: "bank statements; facility terms; stock statements", threshold_note: RULES });
    } else {
      const longest = best?.over_days ?? 0;
      findings.push({ id: "bank.conduct.over_line", state: "clean", severity: "info", title: "Drawings never stayed above the limit or drawing power for 30 days running", detail: `${known.length} days checked${longest ? `; the longest run above it was ${longest} day${longest === 1 ? "" : "s"}` : ""}. ${acctNote}`, source_ref: "bank statements; facility terms; stock statements", threshold_note: RULES });
    }
  }

  // Tests (ii) and (iii) need no limit to find the days, but only count while the balance is within it.
  const noCreditRun = known.filter((d) => d.no_credit_days >= 90);
  if (noCreditRun.length) findings.push({ id: "bank.conduct.no_credits", state: "finding", severity: "high", title: `No credits for 90 days running into the drawn accounts`, detail: `Out of order under para 5(7)(ii) on ${noCreditRun.length} day${noCreditRun.length === 1 ? "" : "s"}, first on ${noCreditRun[0].date}. ${acctNote}`, source_ref: "bank statements", threshold_note: RULES });
  const short = known.filter((d) => d.interest_short);
  const checkedIII = known.filter((d, i) => i >= 89).length;
  if (short.length) findings.push({ id: "bank.conduct.interest_cover", state: "finding", severity: "high", title: `Credits did not cover the interest charged over the previous 90 days on ${short.length} day${short.length === 1 ? "" : "s"}`, detail: `Out of order under para 5(7)(iii), first on ${short[0].date}, last on ${short.at(-1)!.date}. Interest charged is read from debit narrations that name interest, so check those rows. ${acctNote}`, source_ref: "bank statements", threshold_note: RULES });
  else if (checkedIII && !known.some((d) => d.interest > 0)) findings.push({ id: "bank.conduct.interest_cover", state: "not_read", severity: "info", title: "Interest charged not found in the drawn accounts", detail: "No debit narration names interest, so the test of credits against interest charged was not run. The bank may describe its interest debit another way.", source_ref: "bank statements" });

  return { accounts: drawnAccts, days, months, findings };
}

/** Reads the days a saved bank statement keeps in its summary, or null when it has none (saved before reader version 3) or they do not parse. */
export function statementDays(summary: unknown, saved: string): StatementDays | null {
  if (!summary || typeof summary !== "object") return null;
  const s = summary as Record<string, unknown>;
  if (!Array.isArray(s.daily) || typeof s.account !== "string" || typeof s.from !== "string" || typeof s.to !== "string") return null;
  const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const days: BankDay[] = [];
  for (const d of s.daily) {
    if (!Array.isArray(d) || !isDate(d[0]) || !(d[1] === null || num(d[1])) || !num(d[2]) || !num(d[3])) return null;
    days.push([d[0], d[1], d[2], d[3]]);
  }
  if (!isDate(s.from) || !isDate(s.to)) return null;
  return { account: s.account, from: s.from, to: s.to, saved, days };
}
