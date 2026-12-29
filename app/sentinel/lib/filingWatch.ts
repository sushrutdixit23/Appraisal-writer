// Sentinel - the filing watcher's database half: check each company that has a BSE scrip code and store the results and
// annual-report announcements it has not seen. Shared by the daily cron and the "check now" button.

import type { SupabaseClient } from "@supabase/supabase-js";
import { candidateFromFiling, type Candidate } from "./alerts";
import { raiseAlerts } from "./alertsServer";
import { fetchFilings, type Filing } from "./filings";

export type WatchTarget = { id: string; bse_code: string | null; /** With it, a risk event (a default, an auditor resigning...) is also raised on the owner's alert desk. */ owner_id?: string | null };
export type NewFiling = { workspace_id: string; kind: string; headline: string; filed_at: string | null; url: string | null };
export type WatchResult = { checked: number; stored: number; failed: string[]; not_set_up?: boolean; /** What was stored on this run, for the alert email. */ fresh?: NewFiling[]; /** Risk events raised on the alert desk this run. */ alerts_raised?: number };

const notSetUp = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));

/** Kinds the database accepts only after 20261226000000_sentinel_filing_risk_kinds.sql. */
const NEWEST_KINDS = new Set<string>(["results_delayed", "investigation"]);

export async function watchFilings(admin: SupabaseClient, targets: WatchTarget[], deps: { now?: Date; fetchFn?: typeof fetch } = {}): Promise<WatchResult> {
  const result: WatchResult = { checked: 0, stored: 0, failed: [], fresh: [], alerts_raised: 0 };
  for (const t of targets) {
    if (!t.bse_code) continue;
    result.checked++;
    const found = await fetchFilings(t.bse_code, deps.now, 10, deps.fetchFn);
    if (!found.ok) { result.failed.push(`${t.id}: ${found.error}`); continue; }
    if (found.filings.length === 0) continue;
    const stored = await storeFilings(admin, t, found.filings, "bse", deps.now ?? new Date());
    if (stored.not_set_up) return { ...result, not_set_up: true };
    result.stored += stored.stored;
    result.fresh!.push(...stored.fresh);
    result.alerts_raised! += stored.alerts_raised;
    result.failed.push(...stored.failed);
  }
  return result;
}

/** Store the filings a company does not have yet, once each, and raise its risk events on the owner's alert desk. Shared by the watcher (source "bse") and a
 * file the analyst loads (source "upload"). */
export async function storeFilings(admin: SupabaseClient, t: { id: string; owner_id?: string | null }, filings: Filing[], source: string, now: Date): Promise<{ stored: number; fresh: NewFiling[]; alerts_raised: number; failed: string[]; not_set_up?: boolean }> {
  const out = { stored: 0, fresh: [] as NewFiling[], alerts_raised: 0, failed: [] as string[] };
  if (filings.length === 0) return out;
  const have = await admin.from("sentinel_filings").select("external_id").eq("workspace_id", t.id);
  if (have.error) {
    if (notSetUp(have.error)) return { ...out, not_set_up: true };
    out.failed.push(`${t.id}: ${have.error.message}`);
    return out;
  }
  const seen = new Set((have.data ?? []).map((r: { external_id: string }) => r.external_id));
  let fresh = filings.filter((f) => !seen.has(f.external_id));
  if (fresh.length === 0) return out;
  const insert = (rows: typeof fresh) => admin.from("sentinel_filings").insert(rows.map((f) => ({ workspace_id: t.id, source, external_id: f.external_id, kind: f.kind, headline: f.headline, filed_at: f.filed_at, url: f.url, status: "new" })));
  let { error } = await insert(fresh);
  // A database without the newest kinds (20261226000000_sentinel_filing_risk_kinds.sql) refuses the whole batch. Keep the rest and say what was left out.
  if (error?.code === "23514") {
    const held = fresh.filter((f) => NEWEST_KINDS.has(f.kind));
    fresh = fresh.filter((f) => !NEWEST_KINDS.has(f.kind));
    if (held.length) out.failed.push(`${t.id}: ${held.length} announcement(s) not stored until 20261226000000_sentinel_filing_risk_kinds.sql is run: ${held.map((f) => f.headline.slice(0, 80)).join("; ")}`);
    if (fresh.length === 0) return out;
    ({ error } = await insert(fresh));
  }
  // A second run racing the first hits the unique key: the rows are already there, which is the goal.
  if (error && error.code !== "23505") { out.failed.push(`${t.id}: ${error.message}`); return out; }
  out.stored += fresh.length;
  for (const f of fresh) out.fresh.push({ workspace_id: t.id, kind: f.kind, headline: f.headline, filed_at: f.filed_at ?? null, url: f.url ?? null });
  // Risk events go on the alert desk too, with their clock. Before the alert desk's migration is run this does nothing; the filing is still stored.
  const risky = fresh.map((f) => candidateFromFiling(f)).filter((c): c is Candidate => c !== null);
  if (risky.length && t.owner_id) {
    const raised = await raiseAlerts(admin, { id: t.id, owner_id: t.owner_id }, risky, now);
    out.alerts_raised += raised.raised;
    if (raised.error && !raised.not_set_up) out.failed.push(`${t.id}: alerts: ${raised.error}`);
  }
  return out;
}
