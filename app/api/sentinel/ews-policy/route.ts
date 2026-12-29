// Sentinel - the caller's own early-warning list (lib/ewsPolicy.ts). GET returns it (an empty list, meaning the template as shipped, if none is saved);
// PUT replaces it. Private to the caller: the table is closed to the browser and every query here is scoped to the caller.

import { NextResponse } from "next/server";
import { EMPTY_POLICY, validatePolicy } from "../../../sentinel/lib/ewsPolicy";
import { authenticate, getAdmin, isFailure, rateLimitShared } from "../../../sentinel/lib/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const notSetUp = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
const NOT_SET_UP = "The warning list is not set up on this database yet. Run supabase/migrations/20261230000000_sentinel_ews_policy.sql in the Supabase SQL editor.";

export async function GET(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const { data, error } = await a.admin.from("sentinel_ews_policies").select("rows,approved_by,approved_on").eq("owner_id", who.userId).maybeSingle();
  if (error) return notSetUp(error) ? NextResponse.json({ policy: EMPTY_POLICY, set_up: false }) : fail(error.message, 500);
  const checked = validatePolicy(data ?? EMPTY_POLICY);
  return NextResponse.json({ policy: "policy" in checked ? checked.policy : EMPTY_POLICY, set_up: true });
}

export async function PUT(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "ews-policy", 30, 10 * 60_000);
  if (limited) return limited.error;
  let body: unknown;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  const checked = validatePolicy(body);
  if ("error" in checked) return fail(checked.error, 400);
  const { policy } = checked;
  const { error } = await a.admin.from("sentinel_ews_policies").upsert({ owner_id: who.userId, rows: policy.rows, approved_by: policy.approved_by, approved_on: policy.approved_on, updated_at: new Date().toISOString() }, { onConflict: "owner_id" });
  if (error) return notSetUp(error) ? fail(NOT_SET_UP, 501) : fail(error.message, 500);
  return NextResponse.json({ policy });
}
