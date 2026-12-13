// Sentinel - server-side loading shared by the exports that print covenants (memo, PDF credit pack, committee deck). The covenants are the caller's own.
// The table may not exist yet (migrations are run by hand): the export is then written without them, and says so.

import type { FacilityRow } from "./facilities";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CovenantRow } from "./covenants";

export async function loadOwnCovenants(admin: SupabaseClient, userId: string, workspaceId: string): Promise<{ covenants: CovenantRow[] } | { error: string }> {
  const cov = await admin.from("sentinel_covenants").select("id,workspace_id,name,metric,comparator,limit_value,next_test_date,notes").eq("workspace_id", workspaceId).eq("owner_id", userId);
  const missing = !!cov.error && (cov.error.code === "42P01" || cov.error.code === "PGRST205" || /does not exist|schema cache/i.test(cov.error.message ?? ""));
  if (cov.error && !missing) return { error: cov.error.message };
  return { covenants: ((cov.data ?? []) as Record<string, unknown>[]).map((r) => ({ ...r, limit_value: Number(r.limit_value) })) as unknown as CovenantRow[] };
}

export const FACILITY_COLUMNS = "id,workspace_id,name,lender,kind,sanctioned_limit,effective_from,review_due_date,margin_stock,margin_receivables,deduct_creditors,notes";
const num = (v: unknown) => (v == null ? null : Number(v));
export const facilityFromDb = (r: Record<string, unknown>): FacilityRow => ({
  id: r.id as string, workspace_id: r.workspace_id as string, name: r.name as string, lender: (r.lender as string) ?? null, kind: r.kind as FacilityRow["kind"],
  sanctioned_limit: Number(r.sanctioned_limit), effective_from: r.effective_from as string, review_due_date: (r.review_due_date as string) ?? null,
  margin_stock: num(r.margin_stock), margin_receivables: num(r.margin_receivables), deduct_creditors: r.deduct_creditors !== false, notes: (r.notes as string) ?? null,
});

/** The caller's own facility terms for a company. A database without the facilities table yet reads as none. */
export async function loadOwnFacilities(admin: SupabaseClient, userId: string, workspaceId: string): Promise<{ facilities: FacilityRow[] } | { error: string }> {
  const res = await admin.from("sentinel_facilities").select(FACILITY_COLUMNS).eq("workspace_id", workspaceId).eq("owner_id", userId).order("effective_from", { ascending: true });
  const missing = !!res.error && (res.error.code === "42P01" || res.error.code === "PGRST205" || /does not exist|schema cache/i.test(res.error.message ?? ""));
  if (res.error && !missing) return { error: res.error.message };
  return { facilities: ((res.data ?? []) as Record<string, unknown>[]).map(facilityFromDb) };
}
