// Sentinel - the morning digest, pushed. For every person who owns a company, build their coverage digest and post it
// to DIGEST_WEBHOOK_URL (a Slack incoming webhook, a Discord webhook, or anything that accepts { text } / { content }
// - n8n and Zapier included). One webhook for the deployment: per-person delivery needs per-person settings, which
// this does not pretend to have. With no webhook set it does nothing and says so.

import { NextResponse } from "next/server";
import { cronAuthorised, cronRefusal, digestMessage } from "../../../../sentinel/lib/cron";
import { buildDigest, type DigestInput } from "../../../../sentinel/lib/digest";
import { FACILITY_COLUMNS, facilityFromDb } from "../../../../sentinel/lib/exportLoad";
import { getAdmin, isFailure } from "../../../../sentinel/lib/server";
import type { FinancialStatement, Investigation, Recommendation, Workspace } from "../../../../sentinel/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(req: Request) {
  if (!cronAuthorised(req)) return cronRefusal();
  const hook = process.env.DIGEST_WEBHOOK_URL;
  if (!hook) return NextResponse.json({ sent: 0, note: "DIGEST_WEBHOOK_URL is not set, so there is nowhere to send the digest." });
  const a = getAdmin();
  if (isFailure(a)) return a.error;

  const { data: wsData, error } = await a.admin.from("sentinel_workspaces").select("*");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const workspaces = (wsData ?? []) as Workspace[];
  const ids = workspaces.map((w) => w.id);
  const [st, inv, rec, req2, fil, com, al, chk, hol] = await Promise.all([
    ids.length ? a.admin.from("sentinel_statements").select("*").in("workspace_id", ids) : Promise.resolve({ data: [] }),
    a.admin.from("sentinel_investigations").select("*"),
    a.admin.from("sentinel_recommendations").select("*"),
    a.admin.from("sentinel_data_requests").select("*"), // "*" so the digest still runs before the expiry column exists
    a.admin.from("sentinel_filings").select("id,workspace_id,kind,headline,filed_at,url").eq("status", "new"),
    a.admin.from("sentinel_comments").select("investigation_id,workspace_id,author_kind,read_at").eq("author_kind", "reviewer").is("read_at", null),
    a.admin.from("sentinel_alerts").select("id,workspace_id,owner_id,title,status,due_at,severity,indicator_code,maker_id").in("status", ["open", "proposed"]),
    a.admin.from("sentinel_workspace_checkers").select("workspace_id,checker_id").is("revoked_at", null),
    a.admin.from("sentinel_holdings").select("workspace_id,quantity,avg_cost,owner_id"),
  ]);
  const statements = (st.data ?? []) as FinancialStatement[];
  const investigations = (inv.data ?? []) as Investigation[];
  const recommendations = (rec.data ?? []) as Recommendation[];
  const requests = req2.error ? [] : ((req2.data ?? []) as { workspace_id: string; period_end_date: string; due_date: string | null; status: string; expires_at?: string | null }[]);

  // Each table comes from a hand-run migration; before it, that part of the digest is simply empty.
  const filings = fil.error ? [] : ((fil.data ?? []) as NonNullable<DigestInput["filings"]>);
  const periodOf = new Map(investigations.map((i) => [i.id, i.period_label]));
  const unread = new Map<string, { workspace_id: string; period_label: string; unread: number }>();
  for (const c of com.error ? [] : ((com.data ?? []) as { investigation_id: string; workspace_id: string }[])) {
    const row = unread.get(c.investigation_id) ?? { workspace_id: c.workspace_id, period_label: periodOf.get(c.investigation_id) ?? "this period", unread: 0 };
    row.unread++;
    unread.set(c.investigation_id, row);
  }
  const discussion = [...unread.values()];
  // The alert desk and holdings come from their own migrations; before them, those parts are empty.
  const openAlerts = al.error ? null : ((al.data ?? []) as { id: string; workspace_id: string; owner_id: string; title: string; status: string; due_at: string; severity: "high" | "medium"; indicator_code: string | null; maker_id: string | null }[]);
  const checkers = chk.error ? [] : ((chk.data ?? []) as { workspace_id: string; checker_id: string | null }[]);
  const allHoldings = hol.error ? [] : ((hol.data ?? []) as (NonNullable<DigestInput["holdings"]>[number] & { owner_id: string })[]);
  const companyName = new Map(workspaces.map((w) => [w.id, w.company_name]));
  const alertsFor = (userId: string): DigestInput["alerts"] => {
    if (!openAlerts) return undefined;
    const checks = new Set(checkers.filter((c) => c.checker_id === userId).map((c) => c.workspace_id));
    return openAlerts.flatMap((x) => {
      const role = x.owner_id === userId ? ("maker" as const) : checks.has(x.workspace_id) ? ("checker" as const) : null;
      if (!role) return [];
      const next = role === "maker" && x.status === "open" ? ["propose"] : role === "checker" && x.status === "proposed" && x.maker_id !== userId ? ["approve", "send_back"] : [];
      return [{ ...x, company_name: companyName.get(x.workspace_id), role, next }];
    });
  };

  // Facility terms come from their own migration; before it, no review lines.
  const fac = await a.admin.from("sentinel_facilities").select(`${FACILITY_COLUMNS},owner_id`);
  const allFacilities = fac.error ? [] : ((fac.data ?? []) as Record<string, unknown>[]).map((r) => ({ owner_id: r.owner_id as string, row: facilityFromDb(r) }));

  const today = new Date().toISOString().slice(0, 10);
  const owners = [...new Set([...workspaces.filter((w) => w.owner_id && !w.is_public_reference).map((w) => w.owner_id as string), ...checkers.flatMap((c) => (c.checker_id ? [c.checker_id] : []))])];
  let sent = 0;
  const failed: string[] = [];
  for (const userId of owners) {
    const mine = workspaces.filter((w) => w.owner_id === userId);
    const holdings = allHoldings.filter((h) => h.owner_id === userId);
    const digest = buildDigest({ workspaces, statements, investigations, recommendations, requests, filings, discussion, holdings, facilities: allFacilities.filter((f) => f.owner_id === userId).map((f) => f.row), alerts: alertsFor(userId), userId, today });
    const text = digestMessage(mine.length === 1 ? mine[0].company_name : mine.length ? `${mine.length} companies` : "the companies you check", digest, process.env.NEXT_PUBLIC_APP_URL ?? null);
    try {
      const res = await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(15_000) });
      if (res.ok) sent++;
      else failed.push(`${userId}: ${res.status}`);
    } catch (e) {
      failed.push(`${userId}: ${e instanceof Error ? e.message : "failed"}`);
    }
  }
  return NextResponse.json({ sent, failed });
}
