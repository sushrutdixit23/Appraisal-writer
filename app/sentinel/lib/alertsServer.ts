// Sentinel - the alert desk's server half: who may act on a company's alerts, and the checker claim. Server only.
//
//   maker    the company's owner (the analyst who raised and proposes)
//   checker  a person the owner named by email, not revoked, who has signed in with that email at least once
//
// A checker sees only the alerts of the companies they were named on, and nothing else of the company: not its statements, not its notes. What
// they check is the alert's own evidence (the page and words it quotes). If that is not enough to sign, they send it back and ask.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "./access";
import type { Role } from "./alerts";

export const notSetUp = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
export const ALERTS_NOT_SET_UP = "The alert desk is not set up on this database yet. Run supabase/migrations/20261116000000_sentinel_alerts.sql in the Supabase SQL editor.";

/** Fill in checker_id on every invitation to this email that has not been claimed yet, so a checker's first visit links them. Never claims an
 * invitation on the caller's own company (the owner cannot be their own checker; the database refuses it too). */
export async function claimInvitations(admin: SupabaseClient, userId: string, email: string | null): Promise<{ not_set_up?: boolean }> {
  if (!email) return {};
  const { error } = await admin.from("sentinel_workspace_checkers").update({ checker_id: userId }).eq("checker_email", email).is("checker_id", null).neq("owner_id", userId);
  if (error && notSetUp(error)) return { not_set_up: true };
  return {};
}

/** The caller's role on a company's alerts, or null when they have none (answered as "not found" by the routes). */
export async function roleOn(admin: SupabaseClient, userId: string, workspaceId: unknown): Promise<{ role: Role; workspace: { id: string; owner_id: string; company_name: string } } | { role: null; error?: string }> {
  if (!isUuid(workspaceId)) return { role: null };
  const { data: ws, error } = await admin.from("sentinel_workspaces").select("id,owner_id,company_name").eq("id", workspaceId).maybeSingle();
  if (error) return { role: null, error: error.message };
  if (!ws || !ws.owner_id) return { role: null };
  if (ws.owner_id === userId) return { role: "maker", workspace: ws as { id: string; owner_id: string; company_name: string } };
  const { data: c, error: e2 } = await admin.from("sentinel_workspace_checkers").select("id").eq("workspace_id", ws.id).eq("checker_id", userId).is("revoked_at", null).limit(1);
  if (e2) return { role: null, error: notSetUp(e2) ? ALERTS_NOT_SET_UP : e2.message };
  return (c ?? []).length ? { role: "checker", workspace: ws as { id: string; owner_id: string; company_name: string } } : { role: null };
}

/** Every company the caller may see alerts on, with their role there. */
export async function companiesFor(admin: SupabaseClient, userId: string): Promise<{ ok: true; companies: { id: string; owner_id: string; company_name: string; role: Role }[] } | { ok: false; error: string; not_set_up?: boolean }> {
  const own = await admin.from("sentinel_workspaces").select("id,owner_id,company_name").eq("owner_id", userId);
  if (own.error) return { ok: false, error: own.error.message };
  const checks = await admin.from("sentinel_workspace_checkers").select("workspace_id").eq("checker_id", userId).is("revoked_at", null);
  if (checks.error) return notSetUp(checks.error) ? { ok: false, error: ALERTS_NOT_SET_UP, not_set_up: true } : { ok: false, error: checks.error.message };
  const ids = [...new Set((checks.data ?? []).map((r: { workspace_id: string }) => r.workspace_id))];
  const theirs = ids.length ? await admin.from("sentinel_workspaces").select("id,owner_id,company_name").in("id", ids) : { data: [], error: null };
  if (theirs.error) return { ok: false, error: theirs.error.message };
  return {
    ok: true,
    companies: [
      ...((own.data ?? []) as { id: string; owner_id: string; company_name: string }[]).map((w) => ({ ...w, role: "maker" as const })),
      ...((theirs.data ?? []) as { id: string; owner_id: string; company_name: string }[]).filter((w) => w.owner_id !== userId).map((w) => ({ ...w, role: "checker" as const })),
    ],
  };
}
