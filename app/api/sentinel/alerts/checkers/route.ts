// Sentinel - who checks a company's alerts. Owner only.
//   GET     ?workspace_id=   the checkers named on the company, with whether each has signed in yet
//   POST    { workspace_id, email }   name a checker (the second sign-off). They are linked the first time they sign in with that email.
//   DELETE  ?workspace_id=&email=     revoke a checker. Their past sign-offs stay in the history.

import { NextResponse } from "next/server";
import { ALERTS_NOT_SET_UP, notSetUp } from "../../../../sentinel/lib/alertsServer";
import { authenticate, getAdmin, isFailure, loadWorkspaceFor, rateLimitShared } from "../../../../sentinel/lib/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const EMAIL = /^[^\s@,;<>"]{1,64}@[^\s@,;<>"]{1,190}\.[a-z]{2,}$/i;
const MAX_CHECKERS = 20;

export async function GET(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const loaded = await loadWorkspaceFor(a.admin, who.userId, new URL(req.url).searchParams.get("workspace_id"), "write");
  if (isFailure(loaded)) return loaded.error;
  const { data, error } = await a.admin.from("sentinel_workspace_checkers").select("checker_email,checker_id,added_at,revoked_at").eq("workspace_id", loaded.workspace.id).is("revoked_at", null);
  if (error) return notSetUp(error) ? NextResponse.json({ checkers: [], set_up: false }) : fail(error.message, 500);
  return NextResponse.json({ checkers: (data ?? []).map((c: { checker_email: string; checker_id: string | null; added_at: string }) => ({ email: c.checker_email, signed_in: !!c.checker_id, added_at: c.added_at })), set_up: true });
}

export async function POST(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "alert-checkers", 30, 10 * 60_000);
  if (limited) return limited.error;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  const loaded = await loadWorkspaceFor(a.admin, who.userId, body.workspace_id, "write");
  if (isFailure(loaded)) return loaded.error;
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email)) return fail("Give the checker's email address.", 400);
  if (who.email && email === who.email) return fail("You cannot check your own proposals. Name a colleague as the checker.", 400);
  const have = await a.admin.from("sentinel_workspace_checkers").select("id,checker_email,revoked_at").eq("workspace_id", loaded.workspace.id);
  if (have.error) return notSetUp(have.error) ? fail(ALERTS_NOT_SET_UP, 501) : fail(have.error.message, 500);
  const rows = (have.data ?? []) as { id: string; checker_email: string; revoked_at: string | null }[];
  const same = rows.find((r) => r.checker_email === email);
  if (same && !same.revoked_at) return NextResponse.json({ added: 0, email });
  if (!same && rows.filter((r) => !r.revoked_at).length >= MAX_CHECKERS) return fail(`At most ${MAX_CHECKERS} checkers per company.`, 400);
  const { error } = same
    ? await a.admin.from("sentinel_workspace_checkers").update({ revoked_at: null, added_at: new Date().toISOString() }).eq("id", same.id)
    : await a.admin.from("sentinel_workspace_checkers").insert({ workspace_id: loaded.workspace.id, owner_id: who.userId, checker_email: email });
  if (error && error.code !== "23505") return fail(error.message, 500);
  return NextResponse.json({ added: 1, email }, { status: 201 });
}

export async function DELETE(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const url = new URL(req.url);
  const loaded = await loadWorkspaceFor(a.admin, who.userId, url.searchParams.get("workspace_id"), "write");
  if (isFailure(loaded)) return loaded.error;
  const email = (url.searchParams.get("email") ?? "").trim().toLowerCase();
  if (!email) return fail("Say which checker to remove.", 400);
  const { error } = await a.admin.from("sentinel_workspace_checkers").update({ revoked_at: new Date().toISOString() }).eq("workspace_id", loaded.workspace.id).eq("checker_email", email).is("revoked_at", null);
  if (error) return notSetUp(error) ? fail(ALERTS_NOT_SET_UP, 501) : fail(error.message, 500);
  return NextResponse.json({ ok: true });
}
