// Sentinel - the alert desk (see lib/alerts.ts and lib/alertsServer.ts).
//   GET    the caller's alerts across every company they own or check, in work order, each with its clock, the caller's role and next steps.
//          ?workspace_id= narrows to one company; ?alert_id= returns that alert's history instead.
//   POST   { workspace_id, action: "raise" }   raise alerts from the latest annual report on file (owner only; a second call raises nothing new)
//          { workspace_id, action: "manual", title, detail?, check_id? }   raise one the analyst typed in (owner only)
//   PATCH  { alert_id, action: "propose" | "approve" | "send_back", outcome?, note }   one step of the maker-checker sign-off

import { NextResponse } from "next/server";
import { applyAction, candidatesFromAnnualReport, clockOf, manualCandidate, nextSteps, parseAction, toRow, workOrder, type Alert, type Indicator } from "../../../sentinel/lib/alerts";
import { ALERTS_NOT_SET_UP, claimInvitations, companiesFor, notSetUp, roleOn } from "../../../sentinel/lib/alertsServer";
import { isUuid } from "../../../sentinel/lib/access";
import { authenticate, getAdmin, isFailure, loadWorkspaceFor, rateLimitShared } from "../../../sentinel/lib/server";
import type { FinancialStatement } from "../../../sentinel/lib/types";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const MAX_ALERTS = 2000;

export async function GET(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const claimed = await claimInvitations(a.admin, who.userId, who.email);
  if (claimed.not_set_up) return NextResponse.json({ alerts: [], companies: [], set_up: false });
  const url = new URL(req.url);

  const alertId = url.searchParams.get("alert_id");
  if (alertId) {
    if (!isUuid(alertId)) return fail("Alert not found.", 404);
    const { data: al, error } = await a.admin.from("sentinel_alerts").select("id,workspace_id").eq("id", alertId).maybeSingle();
    if (error) return notSetUp(error) ? fail(ALERTS_NOT_SET_UP, 501) : fail(error.message, 500);
    if (!al) return fail("Alert not found.", 404);
    const r = await roleOn(a.admin, who.userId, al.workspace_id);
    if (!r.role) return r.error ? fail(r.error, 500) : fail("Alert not found.", 404);
    const ev = await a.admin.from("sentinel_alert_events").select("action,actor_id,from_status,to_status,outcome,note,at").eq("alert_id", alertId).order("at", { ascending: true });
    if (ev.error) return fail(ev.error.message, 500);
    return NextResponse.json({ events: (ev.data ?? []).map((e: { actor_id: string | null }) => ({ ...e, by: e.actor_id == null ? "Sentinel" : e.actor_id === who.userId ? "you" : r.role === "maker" ? "the checker" : "the owner" })) });
  }

  const cs = await companiesFor(a.admin, who.userId);
  if (!cs.ok) return cs.not_set_up ? NextResponse.json({ alerts: [], companies: [], set_up: false }) : fail(cs.error, 500);
  const only = url.searchParams.get("workspace_id");
  const companies = only ? cs.companies.filter((c) => c.id === only) : cs.companies;
  if (only && companies.length === 0) return fail("Workspace not found.", 404);
  if (companies.length === 0) return NextResponse.json({ alerts: [], companies: [], set_up: true });
  const { data, error } = await a.admin.from("sentinel_alerts").select("*").in("workspace_id", companies.map((c) => c.id)).limit(MAX_ALERTS);
  if (error) return notSetUp(error) ? NextResponse.json({ alerts: [], companies: [], set_up: false }) : fail(error.message, 500);
  const now = new Date();
  const byId = new Map(companies.map((c) => [c.id, c]));
  const alerts = workOrder((data ?? []) as Alert[]).map((x) => {
    const c = byId.get(x.workspace_id)!;
    return { ...x, company_name: c.company_name, role: c.role, clock: clockOf(x, now), next: nextSteps(x, c.role, who.userId) };
  });
  return NextResponse.json({ alerts, companies: companies.map((c) => ({ id: c.id, company_name: c.company_name, role: c.role })), set_up: true });
}

export async function POST(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "alerts", 120, 10 * 60_000);
  if (limited) return limited.error;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  const loaded = await loadWorkspaceFor(a.admin, who.userId, body.workspace_id, "write");
  if (isFailure(loaded)) return loaded.error;
  const ws = loaded.workspace;
  const now = new Date();

  let candidates;
  if (body.action === "raise") {
    const st = await a.admin.from("sentinel_statements").select("*").eq("workspace_id", ws.id);
    if (st.error) return fail(st.error.message, 500);
    candidates = candidatesFromAnnualReport(ws, (st.data ?? []) as FinancialStatement[]);
  } else if (body.action === "manual") {
    const m = manualCandidate(body, now.toISOString().slice(0, 10));
    if (!m.ok) return fail(m.error, 400);
    candidates = [m.candidate];
  } else return fail("The action must be raise or manual.", 400);

  const ind = await a.admin.from("sentinel_ews_indicators").select("code,label,checks,tat_days,active").eq("owner_id", who.userId);
  if (ind.error) return notSetUp(ind.error) ? fail(ALERTS_NOT_SET_UP, 501) : fail(ind.error.message, 500);
  const have = await a.admin.from("sentinel_alerts").select("alert_key").eq("workspace_id", ws.id);
  if (have.error) return notSetUp(have.error) ? fail(ALERTS_NOT_SET_UP, 501) : fail(have.error.message, 500);
  const seen = new Set((have.data ?? []).map((r: { alert_key: string }) => r.alert_key));
  const fresh = candidates.filter((c) => !seen.has(c.alert_key)).map((c) => toRow(c, ws, (ind.data ?? []) as Indicator[], now));
  let raised = 0;
  for (const row of fresh) {
    const { error } = await a.admin.from("sentinel_alerts").insert(row);
    if (!error) raised++;
    else if (error.code !== "23505") return fail(error.message, 500); // a second request racing this one raised it already: that is the goal
  }
  return NextResponse.json({ raised, already: candidates.length - fresh.length, found: candidates.length }, { status: raised ? 201 : 200 });
}

export async function PATCH(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "alerts", 120, 10 * 60_000);
  if (limited) return limited.error;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  if (!isUuid(body.alert_id)) return fail("Alert not found.", 404);
  const parsed = parseAction(body);
  if (!parsed.ok) return fail(parsed.error, 400);
  await claimInvitations(a.admin, who.userId, who.email);
  const { data: al, error } = await a.admin.from("sentinel_alerts").select("*").eq("id", body.alert_id).maybeSingle();
  if (error) return notSetUp(error) ? fail(ALERTS_NOT_SET_UP, 501) : fail(error.message, 500);
  if (!al) return fail("Alert not found.", 404);
  const r = await roleOn(a.admin, who.userId, (al as Alert).workspace_id);
  if (!r.role) return r.error ? fail(r.error, 500) : fail("Alert not found.", 404);
  const step = applyAction(al as Alert, parsed.action, who.userId, r.role, new Date());
  if (!step.ok) return fail(step.error, step.status);
  // Only if it is still in the state this step was decided on: two people pressing at once cannot both win.
  const up = await a.admin.from("sentinel_alerts").update(step.patch).eq("id", (al as Alert).id).eq("status", step.from).select("*");
  if (up.error) return fail(up.error.message, up.error.code === "P0001" || up.error.code === "23514" ? 409 : 500); // the database refused the step (its own rules)
  if ((up.data ?? []).length === 0) return fail("Someone else acted on this alert first. Reload to see where it stands.", 409);
  return NextResponse.json({ alert: up.data![0] });
}
