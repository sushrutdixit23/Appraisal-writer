// Sentinel - raise a company's document alerts (see reviewAlerts.ts candidatesFromDocuments) on the alert desk. Server only. Used by the
// alert desk's Raise button and by the daily filings run, so a stale stock statement or a drawing power shortfall reaches the morning digest
// without anyone opening the company first.

import type { SupabaseClient } from "@supabase/supabase-js";
import { raiseAlerts } from "./alertsServer";
import { loadOwnFacilities } from "./exportLoad";
import { loadDocSet } from "./performance/docSet";
import { candidatesFromDocuments } from "./reviewAlerts";
import type { FinancialStatement, Workspace } from "./types";

export const DOCUMENT_ALERTS_NOT_SET_UP = "Alerts from documents need supabase/migrations/20261216000000_sentinel_document_alerts.sql. Run it in the Supabase SQL editor.";

type Ws = Pick<Workspace, "id" | "owner_id" | "currency_unit" | "fiscal_year_start_month" | "comparison_basis">;

export async function raiseDocumentAlerts(admin: SupabaseClient, ws: Ws, now: Date): Promise<{ raised: number; already: number; found: number; error?: string; not_set_up?: boolean }> {
  if (!ws.owner_id) return { raised: 0, already: 0, found: 0 };
  const st = await admin.from("sentinel_statements").select("*").eq("workspace_id", ws.id);
  if (st.error) return { raised: 0, already: 0, found: 0, error: st.error.message };
  const fac = await loadOwnFacilities(admin, ws.owner_id, ws.id);
  if ("error" in fac) return { raised: 0, already: 0, found: 0, error: fac.error };
  const set = await loadDocSet(admin, ws, (st.data ?? []) as FinancialStatement[], fac.facilities);
  const candidates = candidatesFromDocuments(set, now.toISOString().slice(0, 10));
  const r = await raiseAlerts(admin, ws, candidates, now);
  // Before the migration the source check refuses 'document': say which file to run rather than pass on the database's words.
  if (r.error && /sentinel_alerts_source_check|check constraint/i.test(r.error)) return { ...r, found: candidates.length, error: DOCUMENT_ALERTS_NOT_SET_UP, not_set_up: true };
  return { ...r, found: candidates.length };
}
