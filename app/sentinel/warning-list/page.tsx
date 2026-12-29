"use client";
export const dynamic = "force-dynamic";

// Sentinel - your own early-warning list (lib/ewsPolicy.ts): which indicators count, in your committee's words, how serious each is, and who approved the
// list and when. The Overview's checklist and the figure signs follow it for every company you open.

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { EMPTY_POLICY, POLICY_ITEMS, type Policy, type PolicyRow } from "../lib/ewsPolicy";
import { useShell } from "../lib/shell/ShellData";
import { signInHref } from "../lib/session";
import { SANS, SERIF, T } from "../lib/theme";

const GROUPS = ["Template list", "Read from the filing", "Signs in the figures"] as const;
const GROUP_NOTE: Record<(typeof GROUPS)[number], string> = {
  "Template list": "Worded as in Annex II of RBI's 2016 fraud directions, the last list RBI published. It is no longer in force, so treat it as a starting point.",
  "Read from the filing": "What Sentinel reads in the auditor's report and its CARO answers. Sentinel's own wording.",
  "Signs in the figures": "Read from the statements, the year against the one before. Not used for banks and NBFCs.",
};

export default function WarningListPage() {
  const router = useRouter();
  const { loading: shellLoading, signedIn } = useShell();
  const [policy, setPolicy] = useState<Policy>(EMPTY_POLICY);
  const [setUp, setSetUp] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const call = useCallback(async (method: "GET" | "PUT", body?: unknown) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const r = await fetch("/api/sentinel/ews-policy", { method, headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { ok: r.ok, json: (await r.json().catch(() => ({}))) as { policy?: Policy; set_up?: boolean; error?: string } };
  }, []);

  useEffect(() => {
    if (shellLoading) return;
    if (!signedIn) { router.push(signInHref()); return; }
    (async () => {
      const r = await call("GET");
      if (r.json.policy) setPolicy(r.json.policy);
      setSetUp(r.json.set_up !== false);
      setLoaded(true);
    })();
  }, [shellLoading, signedIn, router, call]);

  const rowOf = (id: string): PolicyRow => policy.rows.find((r) => r.item_id === id) ?? { item_id: id, enabled: true, wording: null, severity: null };
  const change = (id: string, patch: Partial<PolicyRow>) =>
    setPolicy((p) => ({ ...p, rows: [...p.rows.filter((r) => r.item_id !== id), { ...rowOf(id), ...patch }] }));

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const r = await call("PUT", policy);
      if (!r.ok) { setMessage({ ok: false, text: r.json.error ?? "The list could not be saved." }); return; }
      if (r.json.policy) setPolicy(r.json.policy);
      setMessage({ ok: true, text: "Saved. Every company's Overview now follows this list." });
    } finally {
      setBusy(false);
    }
  }

  const on = POLICY_ITEMS.filter((i) => rowOf(i.id).enabled).length;
  const input: React.CSSProperties = { fontFamily: SANS, fontSize: "0.84rem", padding: "0.35rem 0.5rem", border: `1px solid ${T.rule}`, borderRadius: 3, background: T.background, color: T.ink };
  return (
    <div style={{ maxWidth: 1040 }}>
      <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0, color: T.accent }}>Warning list</h1>
      <p style={{ fontSize: "0.9rem", color: T.inkSoft, margin: "0.5rem 0 1.2rem 0", lineHeight: 1.6, maxWidth: "72ch" }}>
        RBI&apos;s fraud risk directions in force since 31 July 2026 list no early-warning indicators: each lender&apos;s board committee approves its own. Set yours here.
        An indicator you switch off is still read; it is only left out of the checklist, and the Overview says how many are hidden. Private to you.
      </p>
      {!setUp && (
        <p data-testid="policy-not-set-up" style={{ fontSize: "0.88rem", color: T.ochre, lineHeight: 1.6 }}>
          The warning list is not set up on this database yet. Run <code>supabase/migrations/20261230000000_sentinel_ews_policy.sql</code> in the Supabase SQL editor, then reload.
        </p>
      )}
      {loaded && (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} data-testid="warning-list">
          <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "end", margin: "0 0 1.2rem 0" }}>
            <label style={{ fontSize: "0.82rem", color: T.inkSoft }}>Approved by (the committee or person)<br />
              <input style={{ ...input, minWidth: 280 }} value={policy.approved_by ?? ""} maxLength={120} onChange={(e) => setPolicy({ ...policy, approved_by: e.target.value || null })} placeholder="Risk Management Committee" />
            </label>
            <label style={{ fontSize: "0.82rem", color: T.inkSoft }}>Approved on<br />
              <input type="date" style={input} value={policy.approved_on ?? ""} onChange={(e) => setPolicy({ ...policy, approved_on: e.target.value || null })} />
            </label>
            <span style={{ fontSize: "0.82rem", color: T.inkSoft }} data-testid="policy-count">{on} of {POLICY_ITEMS.length} indicators on</span>
          </div>
          {GROUPS.map((g) => (
            <section key={g} aria-label={g} style={{ marginBottom: "1.4rem" }}>
              <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.1rem", margin: "0 0 0.2rem 0" }}>{g}</h2>
              <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0 0 0.5rem 0" }}>{GROUP_NOTE[g]}</p>
              <div style={{ background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3 }}>
                {POLICY_ITEMS.filter((i) => i.group === g).map((i, n) => {
                  const r = rowOf(i.id);
                  return (
                    <div key={i.id} data-testid="policy-item" data-id={i.id} style={{ display: "grid", gridTemplateColumns: "auto 1fr auto", gap: "0.8rem", alignItems: "center", padding: "0.65rem 0.9rem", borderTop: n ? `1px solid ${T.rule}` : "none", opacity: r.enabled ? 1 : 0.55 }}>
                      <input type="checkbox" aria-label={`Use: ${i.wording}`} checked={r.enabled} onChange={(e) => change(i.id, { enabled: e.target.checked })} />
                      <div style={{ minWidth: 0 }}>
                        <input aria-label={`Your wording for: ${i.wording}`} style={{ ...input, width: "100%" }} value={r.wording ?? ""} maxLength={300} placeholder={i.wording} onChange={(e) => change(i.id, { wording: e.target.value || null })} disabled={!r.enabled} />
                      </div>
                      <select aria-label={`How serious: ${i.wording}`} style={input} value={r.severity ?? ""} onChange={(e) => change(i.id, { severity: (e.target.value || null) as PolicyRow["severity"] })} disabled={!r.enabled}>
                        <option value="">As read</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          {message && <p role={message.ok ? "status" : "alert"} style={{ fontSize: "0.84rem", color: message.ok ? T.inkSoft : T.oxblood }}>{message.text}</p>}
          <button type="submit" disabled={busy || !setUp} data-testid="save-policy" style={{ fontFamily: SANS, fontSize: "0.88rem", fontWeight: 600, padding: "0.5rem 1.1rem", border: "none", borderRadius: 3, background: T.green, color: "#fff", cursor: "pointer" }}>{busy ? "Saving..." : "Save the list"}</button>
        </form>
      )}
    </div>
  );
}
