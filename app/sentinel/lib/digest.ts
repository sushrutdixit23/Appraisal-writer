// Sentinel - the coverage digest: what needs an analyst's attention today, in one ranked list, instead of a
// tool they have to remember to open and hunt through. Pure: it takes what the pages already load and returns
// sections of items, each with a link to where the work is done. Only the caller's OWN companies are listed -
// reference companies are context for the checks, never an item on someone's to-do list.

import { groupFlagsByWorkspace, runAllChecks } from "./anomaly";
import { parseChecks } from "./autofill/annualChecks";
import { NOTE_LABEL, parseNotes } from "./autofill/notes";
import { attentionLine, evaluateAll, rankResults, type CovenantRow } from "./covenants";
import { buildPeerTable } from "./engine";
import { peerGroups } from "./peers";
import { isRiskKind, KIND_LABEL } from "./filings";
import { buildPortfolio, exposureLines, type HoldingRow } from "./portfolio";
import { buildResultsCalendar, describeRow } from "./resultsCalendar";
import { isOverdue, linkExpired, type RequestLike } from "./requestDates";
import { reviewLines, reviewText } from "./reviewAlerts";
import type { FacilityRow } from "./facilities";
import type { AnomalyFlag, FinancialStatement, Investigation, Recommendation, Workspace } from "./types";

export type DigestItem = {
  workspace_id: string;
  company_name: string;
  title: string;
  detail: string;
  href: string;
};

export type DigestSection = { id: "exposures" | "alerts" | "filings" | "results" | "audit" | "notes" | "covenants" | "reviews" | "decide" | "discussion" | "investigate" | "recommendations" | "requests" | "data"; title: string; empty: string; items: DigestItem[] };

export type Digest = { sections: DigestSection[]; total: number };

export type DigestInput = {
  workspaces: Workspace[];
  statements: FinancialStatement[];
  investigations: Investigation[];
  recommendations: Recommendation[];
  requests?: (RequestLike & { workspace_id: string })[];
  /** New (not yet dismissed) results / annual-report filings found by the filing watcher. */
  filings?: { id: string; workspace_id: string; kind: string; headline: string; filed_at: string; url: string | null }[];
  /** Alerts on the alert desk (see alerts.ts) on companies the caller owns or checks: the morning queue. Each carries its company name, because a checker's companies are not theirs. */
  alerts?: DigestAlert[];
  /** The owner's covenant limits (see covenants.ts); tested here against the latest annual statement on file. */
  covenants?: CovenantRow[];
  /** The owner's facility terms (see facilities.ts): working capital limits due for review, past due, or past the 180 days of para 42(5). */
  facilities?: FacilityRow[];
  /** The caller's holdings (see portfolio.ts). With them the digest opens with the findings that sit under the biggest positions. */
  holdings?: HoldingRow[];
  /** Reviewer comments the owner has not read yet, one row per investigation. */
  discussion?: { workspace_id: string; period_label: string; unread: number }[];
  userId: string;
  /** YYYY-MM-DD. */
  today: string;
};

export type DigestAlert = { id: string; workspace_id: string; company_name?: string; title: string; status: string; due_at: string; severity: "high" | "medium"; indicator_code: string | null; role?: "maker" | "checker"; next?: string[] };

/** The alert queue, in the order to work it: past the due date first, then the companies that carry the most of the book (holding weight), then the nearest
 * due date. An alert is listed when it waits on this person, or is past or within a week of its due date whoever it waits on. */
export function alertQueue(alerts: DigestAlert[], weightOf: (workspaceId: string) => number, today: string): (DigestAlert & { overdue: boolean; days_left: number; weight: number })[] {
  const now = Date.parse(`${today}T00:00:00Z`);
  return alerts
    .filter((a) => a.status === "open" || a.status === "proposed")
    .map((a) => ({ ...a, overdue: Date.parse(a.due_at) < now, days_left: Math.floor((Date.parse(a.due_at) - now) / 86_400_000), weight: weightOf(a.workspace_id) }))
    .filter((a) => (a.next?.length ?? 0) > 0 || a.overdue || a.days_left <= 7)
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.weight - a.weight || a.due_at.localeCompare(b.due_at) || (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1));
}

/** A price older than this makes market cap, P/E and the EV multiples a statement about last month. */
export const PRICE_STALE_DAYS = 7;
/** A year's statements are expected within this many days of the year end (a listed company files within 60; a private one is slower). */
export const STATEMENTS_GRACE_DAYS = 120;

const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const PRIORITY_RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2 };

export function buildDigest(input: DigestInput): Digest {
  const { workspaces, statements, investigations, recommendations, today, userId } = input;
  const own = new Map(workspaces.filter((w) => w.owner_id === userId).map((w) => [w.id, w]));
  const name = (id: string) => workspaces.find((w) => w.id === id)?.company_name ?? "Unknown company";

  // 0. Something new was filed: the highest-value item a push can carry, because the next step is to import it.
  const filings = (input.filings ?? [])
    .filter((f) => own.has(f.workspace_id))
    .sort((a, b) => b.filed_at.localeCompare(a.filed_at))
    .map<DigestItem>((f) => ({
      workspace_id: f.workspace_id,
      company_name: name(f.workspace_id),
      title: `${name(f.workspace_id)} - ${(KIND_LABEL[f.kind as keyof typeof KIND_LABEL] ?? f.kind).toLowerCase()} filed ${f.filed_at.slice(0, 10)}`,
      detail: `${f.headline}${f.url ? ` Open on BSE: ${f.url}` : ""}${isRiskKind(f.kind) ? " On the alert desk with its clock." : " Import the figures once you have the file."}`,
      href: isRiskKind(f.kind) ? "/sentinel/alerts" : `/sentinel/projects/${f.workspace_id}/import`,
    }));

  // 0b. Results due this week, or past the statutory deadline with nothing imported (see resultsCalendar.ts).
  const results = buildResultsCalendar(workspaces, statements, today, userId)
    .filter((r) => r.status === "due_soon" || r.status === "overdue")
    .map<DigestItem>((r) => ({
      workspace_id: r.workspace_id,
      company_name: r.company_name,
      title: `${r.company_name} - ${r.period_label} results ${r.status === "overdue" ? "past the deadline" : "due this week"}`,
      detail: describeRow(r),
      href: `/sentinel/projects/${r.workspace_id}/import`,
    }));

  // 0c. What an auditor's report raised on the latest audited year: a qualification, an emphasis of matter, a going-concern uncertainty.
  const audit: DigestItem[] = [];
  for (const w of own.values()) {
    const latest = statements.filter((s) => s.workspace_id === w.id && s.period_type === "FY" && s.annual_report_checks).sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0];
    const checks = latest ? parseChecks(latest.annual_report_checks) : null;
    const notable = checks?.findings.filter((f) => f.severity !== "info").sort((a, b) => (a.severity === "high" ? 0 : 1) - (b.severity === "high" ? 0 : 1)) ?? [];
    if (!latest || notable.length === 0) continue;
    audit.push({ workspace_id: w.id, company_name: w.company_name, title: `${w.company_name} - ${latest.period_label}: ${notable[0].title.charAt(0).toLowerCase()}${notable[0].title.slice(1)}`, detail: notable[0].detail.slice(0, 220) + (notable[0].detail.length > 220 ? "..." : ""), href: `/sentinel/projects/${w.id}` });
  }
  audit.sort((a, b) => a.title.localeCompare(b.title));

  // 0c2. The most serious thing the notes to the latest audited year say: a CARO answer that is not the clean one, a long receivables tail, borrowings all due within a year.
  const noteItems: DigestItem[] = [];
  for (const w of own.values()) {
    const latest = statements.filter((s) => s.workspace_id === w.id && s.period_type === "FY" && s.annual_report_notes).sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0];
    const notes = latest ? parseNotes(latest.annual_report_notes) : null;
    const top = notes?.findings.filter((f) => f.severity === "high")[0] ?? notes?.findings.filter((f) => f.severity === "medium")[0];
    if (!latest || !notes || !top) continue;
    const more = notes.findings.filter((f) => f.severity !== "info").length - 1;
    noteItems.push({ workspace_id: w.id, company_name: w.company_name, title: `${w.company_name} - ${latest.period_label}: ${top.title}`, detail: `${NOTE_LABEL[top.note]}, p.${top.page}. ${top.detail.slice(0, 200)}${top.detail.length > 200 ? "..." : ""}${more > 0 ? ` ${more} more in the notes.` : ""}`, href: `/sentinel/projects/${w.id}` });
  }
  noteItems.sort((a, b) => a.title.localeCompare(b.title));

  // 0d. A covenant that is breached, tight or about to be tested.
  const covenantItems = rankResults(evaluateAll((input.covenants ?? []).filter((c) => c.workspace_id && own.has(c.workspace_id)), statements, workspaces, today))
    .flatMap<DigestItem>((r) => {
      const line = attentionLine(r);
      if (!line || !r.covenant.workspace_id) return [];
      const state = r.status === "breach" ? "covenant breached" : r.status === "tight" ? "covenant tight" : r.status === "unknown" ? "covenant cannot be tested" : "covenant test coming up";
      return [{ workspace_id: r.covenant.workspace_id, company_name: name(r.covenant.workspace_id), title: `${name(r.covenant.workspace_id)} - ${r.covenant.name}: ${state}`, detail: line, href: `/sentinel/covenants?workspace=${r.covenant.workspace_id}` }];
    });

  // 0e. A working capital limit due for review, past due, or past the point where the account is an NPA (see reviewAlerts.ts).
  const reviewItems = reviewLines((input.facilities ?? []).filter((f) => f.workspace_id && own.has(f.workspace_id)), today).map<DigestItem>((r) => {
    const id = r.facility.workspace_id as string;
    const state = r.state === "soon" ? "review due" : r.state === "overdue" ? "review past due" : "review lapsed";
    return { workspace_id: id, company_name: name(id), title: `${name(id)} - ${r.facility.name}: ${state}`, detail: reviewText(r), href: "/sentinel/performance" };
  });

  // 1. Drafts waiting for a decision, the most confident first.
  const decide = investigations
    .filter((i) => i.status === "pending" && own.has(i.workspace_id))
    .sort((a, b) => (b.confidence_score ?? -1) - (a.confidence_score ?? -1))
    .map<DigestItem>((i) => {
      const warnings = i.grounding_warnings?.length ?? 0;
      const first = i.observation?.[0]?.description;
      return {
        workspace_id: i.workspace_id,
        company_name: name(i.workspace_id),
        title: `${name(i.workspace_id)} - ${i.period_label}`,
        detail:
          `${i.confidence_score != null ? `Confidence ${i.confidence_score}%. ` : ""}${first ?? "Draft ready for review."}` +
          (warnings > 0 ? ` ${warnings} figure${warnings > 1 ? "s" : ""} in the narrative could not be traced to the data.` : ""),
        href: "/sentinel",
      };
    });

  // 1b. Someone commented on a shared investigation and the owner has not read it.
  const discussion = (input.discussion ?? [])
    .filter((d) => own.has(d.workspace_id) && d.unread > 0)
    .map<DigestItem>((d) => ({
      workspace_id: d.workspace_id,
      company_name: name(d.workspace_id),
      title: `${name(d.workspace_id)} - ${d.unread} new comment${d.unread > 1 ? "s" : ""} on ${d.period_label}`,
      detail: "A reviewer replied on the shared investigation.",
      href: "/sentinel",
    }));

  // 2. Flags nobody has investigated yet, the furthest past their threshold first.
  const bySector = peerGroups(workspaces);
  const flags: AnomalyFlag[] = [];
  for (const [, ws] of bySector) {
    const members = new Set(ws.map((w) => w.id));
    flags.push(...runAllChecks(buildPeerTable(workspaces, statements, ws[0].id, "FY"), ws[0].sector).filter((f) => members.has(f.workspace_id)));
  }
  const investigated = new Set(investigations.map((i) => `${i.workspace_id}|${i.period_label}`));
  const investigate = groupFlagsByWorkspace(flags.filter((f) => own.has(f.workspace_id)))
    .filter((g) => !investigated.has(`${g[0].workspace_id}|${g[0].period_label}`))
    .map((g) => ({ g, severity: Math.max(...g.map((f) => f.severity)) }))
    .sort((a, b) => b.severity - a.severity)
    .map<DigestItem>(({ g }) => ({
      workspace_id: g[0].workspace_id,
      company_name: g[0].company_name,
      title: `${g[0].company_name} - ${g[0].period_label}: ${g.length} flag${g.length > 1 ? "s" : ""}`,
      detail: g[0].description,
      href: "/sentinel",
    }));

  // 3. Recommendations still waiting, highest priority first.
  const recs = recommendations
    .filter((r) => r.status === "pending" && own.has(r.workspace_id))
    .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3))
    .map<DigestItem>((r) => ({
      workspace_id: r.workspace_id,
      company_name: name(r.workspace_id),
      title: `${r.priority}: ${r.title}`,
      detail: `${name(r.workspace_id)} - ${r.owner}, ${r.timeline}. ${r.business_value}`,
      href: "/sentinel/reviews",
    }));

  // 4. Data the company owes: requests past their due date.
  const requests = (input.requests ?? [])
    .filter((r) => own.has(r.workspace_id) && isOverdue(r, today))
    .map<DigestItem>((r) => ({
      workspace_id: r.workspace_id,
      company_name: name(r.workspace_id),
      title: `${name(r.workspace_id)} - figures for ${r.period_end_date} not received`,
      detail: `Due ${r.due_date ?? "15 days after the period end"}. ${linkExpired(r, new Date(`${today}T00:00:00Z`)) ? "The upload link has run out; reopen the request to send it again." : "The upload link is still open."}`,
      href: `/sentinel/projects/${r.workspace_id}/import`,
    }));

  // 5. Stale or missing inputs.
  const data: DigestItem[] = [];
  for (const w of own.values()) {
    const annual = statements.filter((s) => s.workspace_id === w.id && s.period_type === "FY").sort((a, b) => b.period_end_date.localeCompare(a.period_end_date));
    const latest = annual[0];
    if (!latest) {
      data.push({ workspace_id: w.id, company_name: w.company_name, title: `${w.company_name} - no annual statements`, detail: "Nothing to analyse yet. Import a filing or a trial balance.", href: `/sentinel/projects/${w.id}/import` });
      continue;
    }
    const nextEnd = new Date(Date.parse(`${latest.period_end_date}T00:00:00Z`) + 365 * 86_400_000).toISOString().slice(0, 10);
    if (days(nextEnd, today) > STATEMENTS_GRACE_DAYS) {
      data.push({ workspace_id: w.id, company_name: w.company_name, title: `${w.company_name} - the year to ${nextEnd} is not on file`, detail: `The latest annual statement is ${latest.period_label}; the next one was due about ${days(nextEnd, today) - STATEMENTS_GRACE_DAYS} days ago.`, href: `/sentinel/projects/${w.id}/import` });
    }
    if (latest.shares_outstanding != null) {
      const asOf = w.market_price_as_of ?? null;
      if (w.market_price == null || !asOf) {
        data.push({ workspace_id: w.id, company_name: w.company_name, title: `${w.company_name} - no share price`, detail: "Shares outstanding are on file but there is no price, so market cap and the valuation multiples cannot be computed.", href: `/sentinel/projects/${w.id}/settings` });
      } else if (days(asOf, today) > PRICE_STALE_DAYS) {
        data.push({ workspace_id: w.id, company_name: w.company_name, title: `${w.company_name} - share price is ${days(asOf, today)} days old`, detail: `Last priced ${asOf}. Valuation multiples are using it.`, href: `/sentinel/projects/${w.id}/settings` });
      }
    }
  }

  // The same findings as the audit, notes and covenant sections, re-ranked by how much of the book sits under each: a view of them, so it is not added to the count.
  const exposures: DigestItem[] = input.holdings && input.holdings.length
    ? exposureLines(buildPortfolio(input.holdings, workspaces, statements, input.covenants ?? [], today)).map((l) => ({ ...l, href: "/sentinel/portfolio" }))
    : [];

  // The alert desk's queue, ranked by how late and how much of the book sits under each.
  const weights = new Map<string, number>();
  if (input.holdings && input.holdings.length) for (const p of buildPortfolio(input.holdings, workspaces, statements, input.covenants ?? [], today).positions) weights.set(p.workspace.id, p.weight);
  const alertItems = alertQueue(input.alerts ?? [], (id) => weights.get(id) ?? 0, today).map<DigestItem>((a) => {
    const company = a.company_name ?? name(a.workspace_id);
    const clock = a.overdue ? `${Math.max(1, -a.days_left)} day${-a.days_left === 1 ? "" : "s"} past the due date` : a.days_left <= 0 ? "due today" : `${a.days_left} day${a.days_left === 1 ? "" : "s"} left`;
    const waits = (a.next?.length ?? 0) > 0 ? (a.role === "checker" ? "Waiting for your check." : "Waiting for your proposal.") : a.status === "proposed" ? "Waiting for the checker." : "Waiting for the owner's proposal.";
    return { workspace_id: a.workspace_id, company_name: company, title: `${company} - ${a.title}`, detail: `${clock}${a.indicator_code ? `, ${a.indicator_code}` : ""}${a.weight > 0 ? `, ${Math.round(a.weight * 100)}% of the book` : ""}. ${waits}`, href: "/sentinel/alerts" };
  });

  const sections: DigestSection[] = [
    ...(input.holdings && input.holdings.length ? [{ id: "exposures" as const, title: "Your book under a finding", empty: "No holding has a high or medium finding in the notes, the auditor's report or a covenant.", items: exposures }] : []),
    ...(input.alerts ? [{ id: "alerts" as const, title: "Alerts on the clock", empty: "No alert waits on you or is near its due date.", items: alertItems }] : []),
    { id: "filings", title: "New filings", empty: "No new results, annual reports or risk events.", items: filings },
    { id: "results", title: "Results due", empty: "No results due this week.", items: results },
    { id: "audit", title: "Auditor's report", empty: "No qualification, emphasis of matter or going-concern paragraph on file.", items: audit },
    { id: "notes", title: "From the notes to the accounts", empty: "Nothing high or medium in the notes read.", items: noteItems },
    { id: "covenants", title: "Covenants", empty: "No covenant is breached, tight or about to be tested.", items: covenantItems },
    ...(input.facilities && input.facilities.length ? [{ id: "reviews" as const, title: "Limits due for review", empty: "No working capital limit is due for review in the next 60 days or past due.", items: reviewItems }] : []),
    { id: "decide", title: "Waiting for your decision", empty: "No drafts waiting.", items: decide },
    { id: "discussion", title: "Reviewer comments", empty: "No unread comments.", items: discussion },
    { id: "investigate", title: "Flagged, not yet investigated", empty: "Every flag has been investigated.", items: investigate },
    { id: "recommendations", title: "Recommendations to act on", empty: "No pending recommendations.", items: recs },
    { id: "requests", title: "Figures not received", empty: "No data requests are overdue.", items: requests },
    { id: "data", title: "Data that has gone stale", empty: "Statements and prices are current.", items: data },
  ];
  return { sections, total: sections.filter((s) => s.id !== "exposures").reduce((n, s) => n + s.items.length, 0) };
}
