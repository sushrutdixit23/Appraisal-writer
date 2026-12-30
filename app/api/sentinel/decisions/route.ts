// Sentinel - finding decisions (see lib/findingDecisions.ts). GET lists the caller's own decisions on a company; POST records or replaces one; DELETE clears one.
// Only a company the caller created can carry decisions, and nobody else's are ever returned, except to a checker the owner named on the alert desk:
//   GET   ?review=1                                         the dismissals waiting for the caller, on every company they check
//   PATCH { workspace_id, finding_key, action: "agree" | "send_back", note }   a checker's step on one of them
// A dismissal starts as proposed and counts as dismissed only once a checker agrees; the person who dismissed it cannot agree with it.

import { NextResponse } from "next/server";
import { applyReview, parseReview, startingReview, validateDecision, type ReviewStatus } from "../../../sentinel/lib/findingDecisions";
import { companiesFor, roleOn } from "../../../sentinel/lib/alertsServer";
import { authenticate, getAdmin, isFailure, loadWorkspaceFor, rateLimitShared } from "../../../sentinel/lib/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const notSetUp = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
const NOT_SET_UP = "Decisions are not set up on this database yet. Run supabase/migrations/20261115000000_sentinel_finding_decisions.sql in the Supabase SQL editor.";
const COLUMNS = "finding_key,title,decision,reason,decided_at,review_status,checker_note,checked_at";
const OLD_COLUMNS = "finding_key,title,decision,reason,decided_at";
// The review columns come with migration 20261230100000_sentinel_dismissal_checks.sql. Without them decisions still read, but no dismissal is saved.
const noReview = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42703" || /review_status|checker_note|checked_at|checker_id/.test(e.message ?? ""));
const NO_REVIEW = "Dismissals need a second person, and the database is not set up for that yet. Run supabase/migrations/20261230100000_sentinel_dismissal_checks.sql in the Supabase SQL editor.";
const MAX_PER_COMPANY = 500;

export async function GET(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const url = new URL(req.url);
  if (url.searchParams.get("review")) {
    // The dismissals waiting for this person, on the companies whose owners named them a checker.
    const cs = await companiesFor(a.admin, who.userId);
    if (!cs.ok) return cs.not_set_up ? NextResponse.json({ waiting: [], set_up: false }) : fail(cs.error, 500);
    const mine = cs.companies.filter((c) => c.role === "checker");
    if (mine.length === 0) return NextResponse.json({ waiting: [], set_up: true });
    const { data, error } = await a.admin.from("sentinel_finding_decisions").select(`workspace_id,owner_id,${COLUMNS}`).in("workspace_id", mine.map((c) => c.id)).eq("decision", "dismiss").eq("review_status", "proposed").limit(MAX_PER_COMPANY);
    if (error) return notSetUp(error) || noReview(error) ? NextResponse.json({ waiting: [], set_up: false }) : fail(error.message, 500);
    const byId = new Map(mine.map((c) => [c.id, c]));
    // Only the owner's own dismissals: a row belongs to the person who made it, and only the owner proposes on a company.
    const waiting = ((data ?? []) as { workspace_id: string; owner_id: string }[]).filter((r) => byId.get(r.workspace_id)?.owner_id === r.owner_id && r.owner_id !== who.userId)
      .map((r) => { const { owner_id: _o, ...rest } = r; void _o; return { ...rest, company_name: byId.get(r.workspace_id)!.company_name }; });
    return NextResponse.json({ waiting, set_up: true });
  }
  const loaded = await loadWorkspaceFor(a.admin, who.userId, url.searchParams.get("workspace_id"), "read");
  if (isFailure(loaded)) return loaded.error;
  let res: { data: unknown[] | null; error: { code?: string; message: string } | null } = await a.admin.from("sentinel_finding_decisions").select(COLUMNS).eq("workspace_id", loaded.workspace.id).eq("owner_id", who.userId).limit(MAX_PER_COMPANY);
  let review = true;
  if (res.error && noReview(res.error)) { review = false; res = await a.admin.from("sentinel_finding_decisions").select(OLD_COLUMNS).eq("workspace_id", loaded.workspace.id).eq("owner_id", who.userId).limit(MAX_PER_COMPANY); }
  const { data, error } = res;
  if (error) return notSetUp(error) ? NextResponse.json({ decisions: [], set_up: false }) : fail(error.message, 500);
  return NextResponse.json({ decisions: data ?? [], set_up: true, review_set_up: review });
}

export async function POST(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "decisions", 120, 10 * 60_000);
  if (limited) return limited.error;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  const loaded = await loadWorkspaceFor(a.admin, who.userId, body.workspace_id, "write");
  if (isFailure(loaded)) return loaded.error;
  const v = validateDecision(body);
  if (!v.ok) return fail(v.error, 400);
  const have = await a.admin.from("sentinel_finding_decisions").select("finding_key").eq("workspace_id", loaded.workspace.id).eq("owner_id", who.userId);
  if (have.error) return notSetUp(have.error) ? fail(NOT_SET_UP, 501) : fail(have.error.message, 500);
  const exists = (have.data ?? []).some((r: { finding_key: string }) => r.finding_key === v.row.finding_key);
  if (!exists && (have.data ?? []).length >= MAX_PER_COMPANY) return fail(`At most ${MAX_PER_COMPANY} decisions per company.`, 400);
  const now = new Date().toISOString();
  // Every save starts the review again: a changed reason is a new proposal, and a kept finding needs no second person.
  const review = { review_status: startingReview(v.row.decision) as ReviewStatus, checker_id: null, checker_note: null, checked_at: null };
  const { error } = exists
    ? await a.admin.from("sentinel_finding_decisions").update({ ...v.row, ...review, decided_at: now }).eq("workspace_id", loaded.workspace.id).eq("owner_id", who.userId).eq("finding_key", v.row.finding_key)
    : await a.admin.from("sentinel_finding_decisions").insert({ workspace_id: loaded.workspace.id, owner_id: who.userId, ...v.row, ...review, decided_at: now });
  if (error) return notSetUp(error) ? fail(NOT_SET_UP, 501) : noReview(error) ? fail(NO_REVIEW, 501) : fail(error.message, 500);
  return NextResponse.json({ saved: 1, decision: { ...v.row, review_status: review.review_status, checker_note: null, checked_at: null, decided_at: now } }, { status: exists ? 200 : 201 });
}

export async function PATCH(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "decisions", 120, 10 * 60_000);
  if (limited) return limited.error;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  const r = await roleOn(a.admin, who.userId, body.workspace_id);
  if (!r.role) return r.error ? fail(r.error, 500) : fail("Workspace not found.", 404);
  const parsed = parseReview(body);
  if (!parsed.ok) return fail(parsed.error, 400);
  const key = typeof body.finding_key === "string" ? body.finding_key : "";
  if (!key) return fail("Say which finding's dismissal this is about.", 400);
  // The decision on the table is the owner's: only the owner proposes a dismissal on a company.
  const owner = r.workspace.owner_id;
  const { data: row, error } = await a.admin.from("sentinel_finding_decisions").select("decision,review_status,owner_id").eq("workspace_id", r.workspace.id).eq("owner_id", owner).eq("finding_key", key).maybeSingle();
  if (error) return notSetUp(error) ? fail(NOT_SET_UP, 501) : noReview(error) ? fail(NO_REVIEW, 501) : fail(error.message, 500);
  if (!row) return fail("No dismissal of that finding was found.", 404);
  const step = applyReview(row as { decision: string; review_status: ReviewStatus | null; owner_id: string }, parsed.action, who.userId, r.role);
  if (!step.ok) return fail(step.error, step.status);
  const upd = await a.admin.from("sentinel_finding_decisions").update(step.patch).eq("workspace_id", r.workspace.id).eq("owner_id", owner).eq("finding_key", key).eq("review_status", "proposed");
  if (upd.error) return fail(upd.error.message, 500);
  return NextResponse.json({ ok: true, review_status: step.patch.review_status });
}

export async function DELETE(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const url = new URL(req.url);
  const loaded = await loadWorkspaceFor(a.admin, who.userId, url.searchParams.get("workspace_id"), "write");
  if (isFailure(loaded)) return loaded.error;
  const key = url.searchParams.get("finding_key");
  if (!key) return fail("Say which finding's decision to clear.", 400);
  const { error } = await a.admin.from("sentinel_finding_decisions").delete().eq("workspace_id", loaded.workspace.id).eq("owner_id", who.userId).eq("finding_key", key);
  if (error) return fail(error.message, 500);
  return NextResponse.json({ ok: true });
}
