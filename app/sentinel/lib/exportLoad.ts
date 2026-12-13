// Sentinel - server-side loading shared by the exports that print covenants (memo, PDF credit pack, committee deck). The covenants are the caller's own.
// The table may not exist yet (migrations are run by hand): the export is then written without them, and says so.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CovenantRow } from "./covenants";

export async function loadOwnCovenants(admin: SupabaseClient, userId: string, workspaceId: string): Promise<{ covenants: CovenantRow[] } | { error: string }> {
  const cov = await admin.from("sentinel_covenants").select("id,workspace_id,name,metric,comparator,limit_value,next_test_date,notes").eq("workspace_id", workspaceId).eq("owner_id", userId);
  const missing = !!cov.error && (cov.error.code === "42P01" || cov.error.code === "PGRST205" || /does not exist|schema cache/i.test(cov.error.message ?? ""));
  if (cov.error && !missing) return { error: cov.error.message };
  return { covenants: ((cov.data ?? []) as Record<string, unknown>[]).map((r) => ({ ...r, limit_value: Number(r.limit_value) })) as unknown as CovenantRow[] };
}
