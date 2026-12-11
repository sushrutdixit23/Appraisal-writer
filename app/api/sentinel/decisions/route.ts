// Sentinel - finding decisions (see lib/findingDecisions.ts). GET lists the caller's own decisions on a company; POST records or replaces one; DELETE clears one.
// Only a company the caller created can carry decisions, and nobody else's are ever returned.

import { NextResponse } from "next/server";
import { validateDecision } from "../../../sentinel/lib/findingDecisions";
import { authenticate, getAdmin, isFailure, loadWorkspaceFor, rateLimitShared } from "../../../sentinel/lib/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const notSetUp = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
const NOT_SET_UP = "Decisions are not set up on this database yet. Run supabase/migrations/20261115000000_sentinel_finding_decisions.sql in the Supabase SQL editor.";
const COLUMNS = "finding_key,title,decision,reason,decided_at";
const MAX_PER_COMPANY = 500;

export async function GET(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const loaded = await loadWorkspaceFor(a.admin, who.userId, new URL(req.url).searchParams.get("workspace_id"), "read");
  if (isFailure(loaded)) return loaded.error;
  const { data, error } = await a.admin.from("sentinel_finding_decisions").select(COLUMNS).eq("workspace_id", loaded.workspace.id).eq("owner_id", who.userId).limit(MAX_PER_COMPANY);
  if (error) return notSetUp(error) ? NextResponse.json({ decisions: [], set_up: false }) : fail(error.message, 500);
  return NextResponse.json({ decisions: data ?? [], set_up: true });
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
  const { error } = exists
    ? await a.admin.from("sentinel_finding_decisions").update({ ...v.row, decided_at: now }).eq("workspace_id", loaded.workspace.id).eq("owner_id", who.userId).eq("finding_key", v.row.finding_key)
    : await a.admin.from("sentinel_finding_decisions").insert({ workspace_id: loaded.workspace.id, owner_id: who.userId, ...v.row, decided_at: now });
  if (error) return notSetUp(error) ? fail(NOT_SET_UP, 501) : fail(error.message, 500);
  return NextResponse.json({ saved: 1, decision: { ...v.row, decided_at: now } }, { status: exists ? 200 : 201 });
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
