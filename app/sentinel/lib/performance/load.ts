// Sentinel - read the GST facts on file for one company, server side. The caller has already checked the person may read the
// company. Returns set_up false when the documents migration has not been run, so an export can still be made without them.

import type { SupabaseClient } from "@supabase/supabase-js";
import { statementDays, type StatementDays } from "./conduct";
import type { StoredFact } from "./monthly";

export async function loadDocFacts(admin: SupabaseClient, workspaceId: string, docType: string): Promise<{ set_up: boolean; facts: StoredFact[] }> {
  const docs = await admin.from("sentinel_documents").select("id, created_at").eq("workspace_id", workspaceId).eq("doc_type", docType);
  if (docs.error) return { set_up: false, facts: [] };
  const list = (docs.data ?? []) as { id: string; created_at: string }[];
  if (!list.length) return { set_up: true, facts: [] };
  const saved = new Map(list.map((d) => [d.id, d.created_at]));
  const out: StoredFact[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await admin.from("sentinel_period_facts").select("*").eq("workspace_id", workspaceId).in("document_id", list.map((d) => d.id)).order("id").range(from, from + 999);
    if (page.error) return { set_up: false, facts: [] };
    const rows = (page.data ?? []) as StoredFact[];
    out.push(...rows.map((r) => ({ ...r, value: r.value == null ? null : Number(r.value), saved_at: saved.get(r.document_id) })));
    if (rows.length < 1000) break;
  }
  return { set_up: true, facts: out };
}

/** The daily balances each saved bank statement keeps in its summary (reader version 3 on), for the account conduct checks. */
export async function loadBankDays(admin: SupabaseClient, workspaceId: string): Promise<StatementDays[]> {
  const docs = await admin.from("sentinel_documents").select("id, created_at, read_summary").eq("workspace_id", workspaceId).eq("doc_type", "bank_statement");
  if (docs.error) return [];
  const out: StatementDays[] = [];
  for (const d of (docs.data ?? []) as { created_at: string; read_summary: { summary?: unknown } | null }[]) {
    const s = statementDays(d.read_summary?.summary, d.created_at);
    if (s) out.push(s);
  }
  return out;
}
