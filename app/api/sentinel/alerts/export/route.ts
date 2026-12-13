// Sentinel - the alert history as CSV, every step with who and when, for an internal auditor or an RBI inspection.
//   GET ?workspace_id=  (optional) one company; without it, every company the caller owns or checks.
// The people column names the caller as "you", the owner as "maker" and the checker by the email they were named with.

import { NextResponse } from "next/server";
import { historyCsv, type Alert, type AlertEvent } from "../../../../sentinel/lib/alerts";
import { claimInvitations, companiesFor } from "../../../../sentinel/lib/alertsServer";
import { authenticate, getAdmin, isFailure, safeFilename } from "../../../../sentinel/lib/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  await claimInvitations(a.admin, who.userId, who.email);
  const cs = await companiesFor(a.admin, who.userId);
  if (!cs.ok) return fail(cs.error, cs.not_set_up ? 501 : 500);
  const only = new URL(req.url).searchParams.get("workspace_id");
  const companies = only ? cs.companies.filter((c) => c.id === only) : cs.companies;
  if (only && companies.length === 0) return fail("Workspace not found.", 404);
  const ids = companies.map((c) => c.id);
  const al = ids.length ? await a.admin.from("sentinel_alerts").select("id,workspace_id,owner_id,title,check_id,indicator_code,raised_at,due_at").in("workspace_id", ids) : { data: [], error: null };
  if (al.error) return fail(al.error.message, 500);
  const alerts = (al.data ?? []) as (Pick<Alert, "id" | "workspace_id" | "owner_id" | "title" | "check_id" | "indicator_code" | "raised_at" | "due_at">)[];
  const ev = alerts.length ? await a.admin.from("sentinel_alert_events").select("alert_id,actor_id,action,from_status,to_status,outcome,note,at").in("workspace_id", ids) : { data: [], error: null };
  if (ev.error) return fail(ev.error.message, 500);
  const ch = ids.length ? await a.admin.from("sentinel_workspace_checkers").select("checker_id,checker_email").in("workspace_id", ids) : { data: [], error: null };
  if (ch.error) return fail(ch.error.message, 500);
  const emails = new Map(((ch.data ?? []) as { checker_id: string | null; checker_email: string }[]).filter((c) => c.checker_id).map((c) => [c.checker_id as string, c.checker_email]));
  const owners = new Set(alerts.map((x) => x.owner_id));
  const names = (id: string | null) => (id == null ? "Sentinel" : id === who.userId ? "you" : owners.has(id) ? "maker" : emails.get(id) ?? "checker");
  const companyOf = new Map(alerts.map((x) => [x.id, companies.find((c) => c.id === x.workspace_id)?.company_name ?? ""]));
  const csv = historyCsv(alerts, (ev.data ?? []) as AlertEvent[], names, (id) => companyOf.get(id) ?? "");
  const name = only && companies[0] ? safeFilename(companies[0].company_name) : "all-companies";
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="sentinel-alert-history-${name}.csv"`, "Cache-Control": "no-store" } });
}
