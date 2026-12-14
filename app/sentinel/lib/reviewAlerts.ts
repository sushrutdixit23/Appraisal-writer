// Sentinel - the monitoring checks that need today's date: how old the latest stock statement is, when each working capital limit is
// due for review, and which findings in the monthly documents go on the alert desk. Pure: the caller passes today (YYYY-MM-DD).
//
// The rules are read from the RBI's Prudential Norms on Income Recognition, Asset Classification and Provisioning (Commercial Banks)
// Directions, 2025 (RBI/DOR/2025-26/164):
//   para 15(3)-(4)  drawing power from a stock statement; for large borrowers the statement should not be older than three months, and
//                   outstanding based on drawing power from an older statement is deemed irregular.
//   para 42(5)      a working capital account whose limits are not reviewed or renewed within 180 days of the due date is an NPA.
// Which borrowers are "large", and any tighter house rule, is the lender's to apply. The two-month line is Sentinel's early warning, not a rule.

import type { Candidate } from "./alerts";
import type { DocFinding } from "./docs/types";
import { monthEnd, termsOn, type FacilityRow } from "./facilities";
import type { DocSet } from "./performance/docSet";
import type { StockMonthly } from "./performance/stock";

/** Days after the as-at date of the latest stock statement. Past WARN it is late; past LIMIT drawing power from it is deemed irregular (para 15(4)). */
export const STOCK_AGE = { warn: 60, limit: 90 } as const;
/** Review lines start this many days before the due date. */
export const REVIEW_SOON_DAYS = 60;
/** Para 42(5): a working capital account not reviewed within this many days of the due date is an NPA. */
export const REVIEW_LAPSE_DAYS = 180;

const dayMs = 86_400_000;
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);

export type StockAge = { month: string; label: string; as_at: string; days: number; band: "current" | "late" | "irregular" };

/** The age of the latest stock statement on file, counted from its as-at date (the month end). */
export function stockAge(stock: StockMonthly | null, today: string): StockAge | null {
  const latest = stock?.rows.filter((r) => r.stock_total != null || r.drawing_power != null).at(-1);
  if (!latest) return null;
  const as_at = monthEnd(latest.month);
  const days = Math.round((at(today) - at(as_at)) / dayMs);
  const band = days > STOCK_AGE.limit ? "irregular" : days > STOCK_AGE.warn ? "late" : "current";
  return { month: latest.month, label: latest.label, as_at, days, band };
}

/** The finding the stock statement's age supports: clean while current, medium once late, high once past three months. */
export function stockAgeFinding(age: StockAge | null): DocFinding | null {
  if (!age) return null;
  const src = "stock statements; RBI IRACP Directions 2025, para 15(3)-(4)";
  if (age.band === "current")
    return { id: "stock.age", state: "clean", severity: "info", title: `The latest stock statement is ${age.days} days old`, detail: `As at ${age.as_at} (${age.label}).`, source_ref: src };
  if (age.band === "late")
    return { id: "stock.age", state: "finding", severity: "medium", title: `No stock statement since ${age.label}: the latest is ${age.days} days old`, detail: `As at ${age.as_at}. The next one is late. At ${STOCK_AGE.limit} days, outstanding based on drawing power from it is deemed irregular under para 15(4) for a large borrower.`, source_ref: src, threshold_note: `Sentinel's early warning: older than ${STOCK_AGE.warn} days.` };
  return { id: "stock.age", state: "finding", severity: "high", title: `Drawing power rests on a stock statement ${age.days} days old`, detail: `The latest statement is as at ${age.as_at} (${age.label}), more than three months ago. For a large borrower, para 15(4) deems outstanding based on drawing power from it irregular. Get a current statement and work drawing power out again.`, source_ref: src };
}

/** The latest month (or year) a view covers, so a finding is raised once per new month of documents, not once ever and not on every look. */
function latestOf(set: DocSet): Record<string, string | null> {
  return {
    gst: set.gst?.rows.at(-1)?.month ?? null,
    bridge: set.bridge?.years.at(-1)?.label ?? null,
    stock: set.stock?.rows.at(-1)?.month ?? null,
    bank: set.bank?.rows.at(-1)?.month ?? null,
    gstr1: set.gstr1?.rows.at(-1)?.month ?? null,
    stores: set.stores?.months.at(-1)?.month ?? null,
  };
}

/** The alerts the monthly documents on file support: every high or medium finding, plus the stock statement's age. One alert per finding per
 * latest month on file: a new month that still shows the same finding raises it again, because it is a fresh observation the lender should act on. */
export function candidatesFromDocuments(set: DocSet, today: string): Candidate[] {
  const latest = latestOf(set);
  const views: [keyof DocSet, DocFinding[]][] = [
    ["gst", set.gst?.findings ?? []], ["bridge", set.bridge?.findings ?? []], ["stock", set.stock?.findings ?? []],
    ["bank", set.bank?.findings ?? []], ["gstr1", set.gstr1?.findings ?? []], ["stores", set.stores?.findings ?? []],
  ];
  const age = stockAgeFinding(stockAge(set.stock, today));
  if (age) views.push(["stock", [age]]);
  const out: Candidate[] = [];
  for (const [view, findings] of views) {
    for (const f of findings) {
      if (f.state !== "finding" || f.severity === "info") continue;
      // The age and conduct status findings are keyed by their band as well, so a late statement that then passes three months, or an
      // account that moves from SMA-1 to SMA-2 or out of order, is raised again as high.
      const band = f.id === "stock.age" ? `|${f.severity}` : f.id === "bank.conduct.status" ? `|${f.title.split(" by ")[0]}` : "";
      out.push({
        alert_key: `doc|${f.id}|${latest[view] ?? "-"}${band}`, source: "document", check_id: `doc:${f.id}`, title: f.title.slice(0, 400),
        detail: [f.detail, f.source_ref ? `Source: ${f.source_ref}.` : "", f.threshold_note ?? ""].filter(Boolean).join(" ").slice(0, 2000),
        page: null, evidence_url: null, severity: f.severity,
      });
    }
  }
  return out;
}

export type ReviewLine = { facility: FacilityRow; due: string; days_left: number; state: "soon" | "overdue" | "lapsed" };

/** Working capital limits whose review is due within REVIEW_SOON_DAYS, past due, or past due by REVIEW_LAPSE_DAYS or more. The terms in force today
 * decide the due date, so a renewal entered as a new row with a later review date clears the line. The nearest or most overdue first. */
export function reviewLines(facilities: FacilityRow[], today: string): ReviewLine[] {
  const byWorkspace = new Map<string, FacilityRow[]>();
  for (const f of facilities) byWorkspace.set(f.workspace_id ?? "", [...(byWorkspace.get(f.workspace_id ?? "") ?? []), f]);
  const out: ReviewLine[] = [];
  for (const rows of byWorkspace.values()) {
    for (const f of termsOn(today, rows)) {
      if (f.kind !== "working_capital" || !f.review_due_date) continue;
      const days_left = Math.round((at(f.review_due_date) - at(today)) / dayMs);
      if (days_left > REVIEW_SOON_DAYS) continue;
      out.push({ facility: f, due: f.review_due_date, days_left, state: days_left >= 0 ? "soon" : -days_left >= REVIEW_LAPSE_DAYS ? "lapsed" : "overdue" });
    }
  }
  return out.sort((a, b) => a.days_left - b.days_left);
}

/** One plain line for a review, as the digest shows it. */
export function reviewText(r: ReviewLine): string {
  if (r.state === "soon") return r.days_left === 0 ? `The review is due today (${r.due}).` : `The review is due on ${r.due}, in ${r.days_left} day${r.days_left === 1 ? "" : "s"}.`;
  const late = -r.days_left;
  if (r.state === "overdue") return `The review was due on ${r.due}, ${late} day${late === 1 ? "" : "s"} ago. Under para 42(5) of the RBI IRACP Directions 2025 the account is an NPA if it is not reviewed within ${REVIEW_LAPSE_DAYS} days of that date, which is in ${REVIEW_LAPSE_DAYS - late} days.`;
  return `The review was due on ${r.due}, ${late} days ago. Under para 42(5) of the RBI IRACP Directions 2025 a working capital account not reviewed within ${REVIEW_LAPSE_DAYS} days of the due date is an NPA. If it has been renewed, enter the new terms on the facility.`;
}
