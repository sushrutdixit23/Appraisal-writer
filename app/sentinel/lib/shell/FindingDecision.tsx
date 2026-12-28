"use client";

// Sentinel - keep or dismiss one finding, with a reason for a dismissal. Talks to /api/sentinel/decisions (server-held table, owner only). A dismissal changes
// nothing Sentinel computes; the memo prints it with the reason. If the table is not set up yet the control says so instead of failing silently.

import { useState } from "react";
import { supabase } from "../../../lib/supabase";
import { decisionKey, decisionLine, type Decision } from "../findingDecisions";
import { SANS, T } from "../theme";

type Item = { source: string; page: number | null; title: string };

export default function FindingDecision({ workspaceId, item, current, setUp, onChange }: { workspaceId: string; item: Item; current: Decision | undefined; setUp: boolean; onChange: (d: Decision | null, key: string) => void }) {
  const key = decisionKey(item);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(method: "POST" | "DELETE", body?: Record<string, unknown>) {
    setBusy(true); setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      const url = method === "DELETE" ? `/api/sentinel/decisions?workspace_id=${workspaceId}&finding_key=${encodeURIComponent(key)}` : "/api/sentinel/decisions";
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const out = (await res.json().catch(() => ({}))) as { error?: string; decision?: Decision };
      if (!res.ok) { setError(out.error ?? "The decision was not saved."); return; }
      onChange(method === "DELETE" ? null : (out.decision as Decision), key);
      setOpen(false); setReason("");
    } catch { setError("The decision was not saved."); } finally { setBusy(false); }
  }

  const btn: React.CSSProperties = { fontFamily: SANS, fontSize: "0.74rem", padding: "0.2rem 0.6rem", border: `1px solid ${T.rule}`, borderRadius: 3, background: T.background, color: T.accent, cursor: busy ? "default" : "pointer" };
  if (!setUp) return <p style={{ fontSize: "0.74rem", color: T.inkSoft, margin: "0.4rem 0 0 0" }}>Decisions are not set up on this database yet (run migration 20261115000000_sentinel_finding_decisions.sql).</p>;
  return (
    <div style={{ marginTop: "0.45rem" }} data-testid="finding-decision">
      {current && <p data-testid="decision-line" style={{ fontSize: "0.76rem", color: current.decision === "dismiss" ? T.oxblood : T.green, margin: "0 0 0.3rem 0" }}>{decisionLine(current)}</p>}
      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
        <button type="button" style={{ ...btn, background: T.positive, border: `1px solid ${T.positive}`, color: "#FFFFFF" }} disabled={busy} data-testid="decision-keep" onClick={() => call("POST", { workspace_id: workspaceId, finding_key: key, title: item.title, decision: "keep" })}>Keep</button>
        <button type="button" style={{ ...btn, border: `1px solid ${T.negative}`, color: T.negative }} disabled={busy} data-testid="decision-dismiss" onClick={() => setOpen((v) => !v)} aria-expanded={open}>Dismiss…</button>
        {current && <button type="button" style={btn} disabled={busy} data-testid="decision-clear" onClick={() => call("DELETE")}>Clear</button>}
      </div>
      {open && (
        <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.4rem", flexWrap: "wrap" }}>
          <input aria-label="Reason for dismissing this finding" data-testid="decision-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is it dismissed? (required)" style={{ flex: "1 1 240px", fontFamily: SANS, fontSize: "0.8rem", padding: "0.3rem 0.5rem", border: `1px solid ${T.rule}`, borderRadius: 3, background: T.card, color: T.ink }} />
          <button type="button" style={btn} disabled={busy || reason.trim().length < 3} data-testid="decision-confirm" onClick={() => call("POST", { workspace_id: workspaceId, finding_key: key, title: item.title, decision: "dismiss", reason })}>Save dismissal</button>
        </div>
      )}
      {error && <p role="alert" style={{ fontSize: "0.76rem", color: T.oxblood, margin: "0.3rem 0 0 0" }}>{error}</p>}
    </div>
  );
}
