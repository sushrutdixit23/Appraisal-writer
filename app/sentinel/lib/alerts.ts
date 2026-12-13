// Sentinel - the early-warning alert desk. Each warning sign found on a borrower becomes an alert with a turnaround clock, and an alert closes only when two
// different people have signed it: the maker (the company's owner) proposes an outcome with a note, and a checker the owner named agrees or sends it back.
// The same rules are enforced in the database (supabase/migrations/20261116000000_sentinel_alerts.sql); this file is the app's copy, so the page can say what
// is allowed before it asks, and the route can answer with a reason instead of a database error.
//
// Where alerts come from:
//   annual_report  every hit on the early-warning checklist (lib/ews.ts) and every other high finding in the stored annual-report notes
//   filing         a risk event the filing watcher found on the exchange (auditor resignation, rating downgrade, default, pledge, insolvency): see lib/filings.ts
//   manual         a sign only the lender can see (a cheque returned, an overdue limit, a stock statement not submitted), typed in by the analyst
//
// Each alert is mapped to the lender's own indicator when the lender has set up its list (sentinel_ews_indicators): the indicator's code and wording travel
// with the alert, and its turnaround replaces the default of 30 days. A lender with no list gets Sentinel's checks under their own names.
//
// Pure: no database, no clock of its own (the caller passes "now").

import { buildEws } from "./ews";
import { parseNotes } from "./autofill/notes";
import { isRiskKind, KIND_LABEL, RISK_SEVERITY } from "./filings";
import type { FinancialStatement, Workspace } from "./types";

export type AlertStatus = "open" | "proposed" | "closed" | "escalated";
export type AlertOutcome = "no_concern" | "monitor" | "escalate";
export type AlertSource = "annual_report" | "filing" | "manual" | "document";

export type Alert = {
  id: string;
  workspace_id: string;
  owner_id: string;
  alert_key: string;
  source: AlertSource;
  check_id: string;
  indicator_code: string | null;
  indicator_label: string | null;
  title: string;
  detail: string | null;
  page: number | null;
  evidence_url: string | null;
  severity: "high" | "medium";
  status: AlertStatus;
  raised_at: string;
  due_at: string;
  maker_id: string | null;
  maker_outcome: AlertOutcome | null;
  maker_note: string | null;
  made_at: string | null;
  checker_id: string | null;
  checker_note: string | null;
  checked_at: string | null;
};

export type Indicator = { code: string; label: string; checks: string[]; tat_days: number; active: boolean };

/** RBI's Fraud Risk Management Directions, 2026 (commercial banks, para 14): an EWS alert should be examined in preferably not more than 30 days. */
export const DEFAULT_TAT_DAYS = 30;
/** An alert this close to its due date is shown as due soon. */
export const DUE_SOON_DAYS = 7;

export const OUTCOME_LABEL: Record<AlertOutcome, string> = {
  no_concern: "No concern: close it",
  monitor: "Keep watching: close it and watch the account",
  escalate: "Escalate to the red-flag review",
};
export const STATUS_LABEL: Record<AlertStatus, string> = { open: "Open", proposed: "Waiting for the checker", closed: "Closed", escalated: "Escalated" };

// ---- the lender's own list ------------------------------------------------------------------------------------------------

/** The lender's indicator that a Sentinel check feeds: the first active one whose checks name it exactly, or by a prefix ending in "*" ("filing:*"). */
export function indicatorFor(checkId: string, indicators: Indicator[]): Indicator | null {
  for (const i of indicators) {
    if (!i.active) continue;
    if (i.checks.some((c) => (c.endsWith("*") ? checkId.startsWith(c.slice(0, -1)) : c === checkId))) return i;
  }
  return null;
}

const CODE = /^[A-Za-z0-9][A-Za-z0-9._\-/]{0,39}$/;
const CHECK = /^[a-z0-9_:]+\*?$/;

/** A lender's list pasted as CSV: code, wording, the Sentinel checks it covers (separated by "|"), turnaround in days. A header row is skipped.
 * Returns every problem, by line, rather than the first. */
export function parseIndicatorCsv(text: string): { ok: true; indicators: Indicator[] } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const out: Indicator[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  lines.forEach((line, n) => {
    const cells = splitCsv(line).map((c) => c.trim());
    if (n === 0 && /^code$/i.test(cells[0] ?? "")) return;
    const [code, label, checks = "", tat = ""] = cells;
    const at = `Line ${n + 1}`;
    if (!code || !CODE.test(code)) { errors.push(`${at}: the code "${code ?? ""}" must be 1 to 40 letters, digits or . _ - /`); return; }
    if (seen.has(code)) { errors.push(`${at}: the code ${code} is used twice`); return; }
    if (!label || label.length < 3 || label.length > 400) { errors.push(`${at}: the wording must be 3 to 400 characters`); return; }
    const list = checks.split("|").map((c) => c.trim()).filter(Boolean);
    const bad = list.filter((c) => !CHECK.test(c));
    if (bad.length) { errors.push(`${at}: these are not Sentinel check names: ${bad.join(", ")}`); return; }
    const days = tat === "" ? DEFAULT_TAT_DAYS : Number(tat);
    if (!Number.isInteger(days) || days < 1 || days > 180) { errors.push(`${at}: the turnaround must be a whole number of days from 1 to 180`); return; }
    seen.add(code);
    out.push({ code, label, checks: list, tat_days: days, active: true });
  });
  if (lines.length === 0) errors.push("The list is empty.");
  if (out.length > 200) errors.push("At most 200 indicators.");
  return errors.length ? { ok: false, errors } : { ok: true, indicators: out };
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur);
  return out;
}

// ---- raising ---------------------------------------------------------------------------------------------------------------

export type Candidate = {
  alert_key: string;
  source: AlertSource;
  check_id: string;
  title: string;
  detail: string | null;
  page: number | null;
  evidence_url: string | null;
  severity: "high" | "medium";
};

/** CARO note findings the checklist already turns into an alert of its own, so the same answer is not raised twice. */
const COVERED_BY_EWS = new Set(["caro:caro_vii", "caro:caro16_vii", "caro:caro_xi", "caro:caro16_x", "caro:caro_ix", "caro:caro16_viii", "caro:caro_xvii", "caro:caro_xix"]);

/** The alerts the latest annual report on file supports: every checklist hit, and every other high finding in the notes. */
export function candidatesFromAnnualReport(workspace: Workspace, statements: FinancialStatement[]): Candidate[] {
  const ews = buildEws(workspace, statements);
  if (ews.empty || !ews.period_label) return [];
  const period = `${ews.period_label}|${ews.basis ?? "-"}`;
  const out: Candidate[] = [];
  for (const i of ews.items.filter((x) => x.status === "hit")) {
    const ev = i.evidence[0];
    out.push({ alert_key: `ar|${period}|ews:${i.id}`, source: "annual_report", check_id: `ews:${i.id}`, title: i.wording, detail: [i.reason, ...i.evidence.map((e) => `${e.page != null ? `p.${e.page}: ` : ""}${e.text}`)].join(" ").slice(0, 2000), page: ev?.page ?? null, evidence_url: null, severity: "high" });
  }
  const fy = statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY" && s.period_label === ews.period_label);
  const notes = fy.map((s) => parseNotes(s.annual_report_notes)).find(Boolean) ?? null;
  const covered = ews.items.some((i) => i.id === "inconsistency" && i.status === "hit");
  for (const f of notes?.findings ?? []) {
    if (f.severity !== "high") continue;
    const check = `${f.note}:${f.id}`;
    if (COVERED_BY_EWS.has(check) || (covered && f.id.startsWith("ratio_check_"))) continue;
    out.push({ alert_key: `ar|${period}|${check}|${f.page}`, source: "annual_report", check_id: check, title: f.title, detail: f.detail.slice(0, 2000), page: f.page, evidence_url: null, severity: "high" });
  }
  return out;
}

/** A risk event the filing watcher read on the exchange (see filings.ts classifyRisk), or null for results and annual reports, which are new figures, not a
 * warning sign. The key is the exchange's own announcement id, so the same announcement is raised once however often it is seen. */
export function candidateFromFiling(f: { external_id: string; kind: string; headline: string; filed_at: string | null; url: string | null }, source = "bse"): Candidate | null {
  if (!isRiskKind(f.kind)) return null;
  return {
    alert_key: `filing|${source}|${f.external_id}`, source: "filing", check_id: `filing:${f.kind}`, title: `${KIND_LABEL[f.kind]}: ${f.headline}`.slice(0, 400),
    detail: `Filed on the exchange${f.filed_at ? ` on ${f.filed_at.slice(0, 10)}` : ""}. Read the filing before proposing an outcome: the kind is read from the headline, not the document.`,
    page: null, evidence_url: f.url && /^https:\/\//.test(f.url) ? f.url : null, severity: RISK_SEVERITY[f.kind],
  };
}

/** A manual alert typed by the analyst: a sign only the lender can see. The key is unique per company and day and title, so a double click raises it once. */
export function manualCandidate(body: Record<string, unknown>, today: string): { ok: true; candidate: Candidate } | { ok: false; error: string } {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (title.length < 3 || title.length > 300) return { ok: false, error: "Say what the warning sign is, in 3 to 300 characters." };
  const detail = typeof body.detail === "string" ? body.detail.trim().slice(0, 2000) : "";
  const check = typeof body.check_id === "string" && /^[a-z0-9_]{2,40}$/.test(body.check_id) ? `manual:${body.check_id}` : "manual:other";
  return { ok: true, candidate: { alert_key: `manual|${today}|${title.toLowerCase().replace(/\s+/g, " ")}`, source: "manual", check_id: check, title, detail: detail || null, page: null, evidence_url: null, severity: "high" } };
}

/** The row to insert for a candidate: mapped to the lender's indicator and given its clock. */
export function toRow(c: Candidate, workspace: Pick<Workspace, "id" | "owner_id">, indicators: Indicator[], now: Date) {
  const ind = indicatorFor(c.check_id, indicators);
  const days = ind?.tat_days ?? DEFAULT_TAT_DAYS;
  return {
    workspace_id: workspace.id, owner_id: workspace.owner_id as string, alert_key: c.alert_key, source: c.source, check_id: c.check_id,
    indicator_code: ind?.code ?? null, indicator_label: ind?.label ?? null, title: c.title.slice(0, 400), detail: c.detail, page: c.page, evidence_url: c.evidence_url,
    severity: c.severity, status: "open" as const, raised_at: now.toISOString(), due_at: new Date(now.getTime() + days * 86_400_000).toISOString(),
  };
}

// ---- the clock --------------------------------------------------------------------------------------------------------------

export type Clock = { days_left: number; overdue: boolean; due_soon: boolean; label: string };

/** Whole days to the due date (negative once past it). A closed or escalated alert has no running clock. */
export function clockOf(a: Pick<Alert, "status" | "due_at" | "checked_at">, now: Date): Clock | null {
  if (a.status === "closed" || a.status === "escalated") return null;
  const left = Math.floor((Date.parse(a.due_at) - now.getTime()) / 86_400_000);
  const overdue = Date.parse(a.due_at) < now.getTime();
  const label = overdue ? `${Math.max(1, -left)} day${-left === 1 ? "" : "s"} past the due date` : left === 0 ? "due today" : `${left} day${left === 1 ? "" : "s"} left`;
  return { days_left: left, overdue, due_soon: !overdue && left <= DUE_SOON_DAYS, label };
}

/** Was it closed in time? For the turnaround report: closed or escalated alerts, with the days they took against the days they had. */
export function turnaround(a: Pick<Alert, "status" | "raised_at" | "due_at" | "checked_at">): { took_days: number; allowed_days: number; in_time: boolean } | null {
  if ((a.status !== "closed" && a.status !== "escalated") || !a.checked_at) return null;
  const took = (Date.parse(a.checked_at) - Date.parse(a.raised_at)) / 86_400_000;
  const allowed = (Date.parse(a.due_at) - Date.parse(a.raised_at)) / 86_400_000;
  return { took_days: Math.ceil(took), allowed_days: Math.round(allowed), in_time: Date.parse(a.checked_at) <= Date.parse(a.due_at) };
}

/** Open alerts in the order a desk works them: past due first (longest past first), then the nearest due date, high before medium. */
export function workOrder<T extends Pick<Alert, "status" | "due_at" | "severity">>(alerts: T[]): T[] {
  const live = (a: T) => (a.status === "open" || a.status === "proposed" ? 0 : 1);
  return [...alerts].sort((a, b) => live(a) - live(b) || a.due_at.localeCompare(b.due_at) || (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1));
}

// ---- who may do what --------------------------------------------------------------------------------------------------------

export type Role = "maker" | "checker";
export type Action = { kind: "propose"; outcome: AlertOutcome; note: string } | { kind: "approve"; note: string } | { kind: "send_back"; note: string };

export function parseAction(body: Record<string, unknown>): { ok: true; action: Action } | { ok: false; error: string } {
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) : "";
  if (note.length < 3) return { ok: false, error: "Every step on an alert needs a note of at least 3 characters, so the next reader can see why." };
  if (body.action === "propose") {
    if (body.outcome !== "no_concern" && body.outcome !== "monitor" && body.outcome !== "escalate") return { ok: false, error: "Propose one outcome: no_concern, monitor or escalate." };
    return { ok: true, action: { kind: "propose", outcome: body.outcome, note } };
  }
  if (body.action === "approve" || body.action === "send_back") return { ok: true, action: { kind: body.action, note } };
  return { ok: false, error: "The action must be propose, approve or send_back." };
}

/** The change an action makes, or why it is not allowed. Mirrors the database trigger. */
export function applyAction(alert: Pick<Alert, "status" | "maker_id" | "maker_outcome">, action: Action, actorId: string, role: Role, now: Date):
  { ok: true; patch: Partial<Alert>; from: AlertStatus } | { ok: false; error: string; status: number } {
  const at = now.toISOString();
  if (alert.status === "closed" || alert.status === "escalated") return { ok: false, error: `This alert is already ${alert.status}.`, status: 409 };
  if (action.kind === "propose") {
    if (role !== "maker") return { ok: false, error: "Only the company's owner proposes an outcome; the checker agrees or sends it back.", status: 403 };
    if (alert.status !== "open") return { ok: false, error: "This alert is already waiting for the checker.", status: 409 };
    return { ok: true, from: "open", patch: { status: "proposed", maker_id: actorId, maker_outcome: action.outcome, maker_note: action.note, made_at: at } };
  }
  if (role !== "checker") return { ok: false, error: "Only a checker the owner named can agree with a proposal or send it back. The person who proposed it cannot also check it.", status: 403 };
  if (alert.status !== "proposed") return { ok: false, error: "There is no proposal on this alert to check yet.", status: 409 };
  if (alert.maker_id === actorId) return { ok: false, error: "The person who proposed the outcome cannot also check it.", status: 403 };
  if (action.kind === "send_back") return { ok: true, from: "proposed", patch: { status: "open", checker_id: actorId, checker_note: action.note, checked_at: at } };
  return { ok: true, from: "proposed", patch: { status: alert.maker_outcome === "escalate" ? "escalated" : "closed", checker_id: actorId, checker_note: action.note, checked_at: at } };
}

/** What the person looking may do next on an alert, for the page's buttons. */
export function nextSteps(a: Pick<Alert, "status" | "maker_id">, role: Role, userId: string): Action["kind"][] {
  if (a.status === "open" && role === "maker") return ["propose"];
  if (a.status === "proposed" && role === "checker" && a.maker_id !== userId) return ["approve", "send_back"];
  return [];
}

// ---- export -------------------------------------------------------------------------------------------------------------------

export type AlertEvent = { alert_id: string; actor_id: string | null; action: string; from_status: string | null; to_status: string; outcome: string | null; note: string | null; at: string };

const csvCell = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s; };

/** The full history as CSV, one row per step, for an auditor or an inspection. Cells that a spreadsheet would run as a formula are quoted and prefixed. */
export function historyCsv(alerts: Pick<Alert, "id" | "title" | "check_id" | "indicator_code" | "raised_at" | "due_at">[], events: AlertEvent[], names: (id: string | null) => string, company: (alertId: string) => string): string {
  const byId = new Map(alerts.map((a) => [a.id, a]));
  const rows = [["company", "alert", "sentinel_check", "lender_indicator", "raised_at", "due_at", "step", "from", "to", "outcome", "by", "at", "note"]];
  for (const e of [...events].sort((x, y) => x.at.localeCompare(y.at))) {
    const a = byId.get(e.alert_id);
    if (!a) continue;
    rows.push([company(e.alert_id), a.title, a.check_id, a.indicator_code ?? "", a.raised_at, a.due_at, e.action, e.from_status ?? "", e.to_status, e.outcome ?? "", names(e.actor_id), e.at, e.note ?? ""]);
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
