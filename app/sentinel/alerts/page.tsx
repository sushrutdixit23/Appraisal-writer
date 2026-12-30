"use client";
export const dynamic = "force-dynamic";

// Sentinel - the alert desk: every early-warning alert across the companies you own or check, in the order to work them (overdue first), each with
// its 30-day clock, the lender's own indicator code, the evidence page, and the two sign-offs. See lib/alerts.ts.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { OUTCOME_LABEL, STATUS_LABEL, type Alert, type AlertOutcome, type Clock } from "../lib/alerts";
import { useShell } from "../lib/shell/ShellData";
import { SERIF, T } from "../lib/theme";
import { signInHref } from "../lib/session";

type Row = Alert & { company_name: string; role: "maker" | "checker"; clock: Clock | null; next: ("propose" | "approve" | "send_back")[] };
type Company = { id: string; company_name: string; role: "maker" | "checker" };
type Step = { action: string; by: string; from_status: string | null; to_status: string; outcome: string | null; note: string | null; at: string };

const box = { background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "1rem 1.3rem", marginBottom: "1rem" } as const;
const btn = { background: T.positive, color: "#fff", border: "none", borderRadius: 3, padding: "0.35rem 0.8rem", fontSize: "0.82rem", cursor: "pointer" } as const;
const quiet = { ...btn, background: "transparent", color: T.accent, border: `1px solid ${T.rule}` } as const;

async function token(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function call(path: string, init: RequestInit = {}): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  const t = await token();
  if (!t) return { ok: false, body: { error: "Sign in again." } };
  const r = await fetch(path, { ...init, headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${t}` } });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, body };
}

function clockColour(c: Clock | null) {
  if (!c) return T.inkSoft;
  return c.overdue ? T.oxblood : c.due_soon ? T.ochre : T.green;
}

function AlertCard({ a, onDone }: { a: Row; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState<AlertOutcome>("monitor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Step[] | null>(null);

  const act = async (action: "propose" | "approve" | "send_back") => {
    setBusy(true); setError(null);
    const r = await call("/api/sentinel/alerts", { method: "PATCH", body: JSON.stringify({ alert_id: a.id, action, outcome, note }) });
    setBusy(false);
    if (!r.ok) { setError(String(r.body.error ?? "That did not go through.")); return; }
    setNote(""); onDone();
  };
  const showHistory = async () => {
    if (history) { setHistory(null); return; }
    const r = await call(`/api/sentinel/alerts?alert_id=${a.id}`);
    setHistory(r.ok ? ((r.body.events ?? []) as Step[]) : []);
  };

  return (
    <li data-testid="alert-row" style={{ padding: "0.8rem 0", borderTop: `1px solid ${T.rule}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <Link href={`/sentinel/projects/${a.workspace_id}`} style={{ color: T.inkSoft, fontSize: "0.78rem", textDecoration: "none" }}>{a.company_name}</Link>
          <p style={{ margin: "0.1rem 0 0 0", fontWeight: 500, fontSize: "0.94rem" }}>{a.title}</p>
          <p style={{ margin: "0.2rem 0 0 0", fontSize: "0.8rem", color: T.inkSoft }}>
            {a.indicator_code ? `${a.indicator_code} ${a.indicator_label ?? ""} - ` : "No lender indicator mapped - "}
            Sentinel check {a.check_id}{a.page ? `, page ${a.page}` : ""}{a.severity === "high" ? ", high" : ""}
          </p>
        </div>
        <div style={{ textAlign: "right", fontSize: "0.82rem" }}>
          <span style={{ color: clockColour(a.clock), fontWeight: 600 }} data-testid="alert-clock">{a.clock ? a.clock.label : STATUS_LABEL[a.status]}</span>
          <p style={{ margin: "0.15rem 0 0 0", color: T.inkSoft }}>{STATUS_LABEL[a.status]}{a.role === "checker" ? " (you check)" : ""}</p>
        </div>
      </div>
      {a.detail && <p style={{ margin: "0.4rem 0 0 0", fontSize: "0.84rem", lineHeight: 1.5 }}>{a.detail}</p>}
      {a.maker_outcome && (
        <p style={{ margin: "0.4rem 0 0 0", fontSize: "0.82rem", color: T.inkSoft }}>
          Proposed: <strong style={{ color: T.ink }}>{OUTCOME_LABEL[a.maker_outcome]}</strong>{a.maker_note ? ` - "${a.maker_note}"` : ""}
          {a.checker_note ? ` Checker: "${a.checker_note}"` : ""}
        </p>
      )}
      {a.next.length > 0 && (
        <div style={{ marginTop: "0.5rem", display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
          {a.next.includes("propose") && (
            <select aria-label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as AlertOutcome)} style={{ fontSize: "0.82rem", padding: "0.3rem" }}>
              {(["no_concern", "monitor", "escalate"] as const).map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}
            </select>
          )}
          <input aria-label="Note" placeholder="Note: why (required)" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: "1 1 240px", fontSize: "0.82rem", padding: "0.3rem 0.5rem", border: `1px solid ${T.rule}` }} />
          {a.next.includes("propose") && <button style={btn} disabled={busy} onClick={() => act("propose")}>Send to checker</button>}
          {a.next.includes("approve") && <button style={btn} disabled={busy} onClick={() => act("approve")}>Agree and sign</button>}
          {a.next.includes("send_back") && <button style={quiet} disabled={busy} onClick={() => act("send_back")}>Send back</button>}
        </div>
      )}
      {error && <p role="alert" style={{ margin: "0.3rem 0 0 0", color: T.oxblood, fontSize: "0.8rem" }}>{error}</p>}
      <button style={{ ...quiet, border: "none", padding: "0.3rem 0", marginTop: "0.3rem" }} onClick={showHistory}>{history ? "Hide history" : "History"}</button>
      {history && (
        <ol style={{ margin: "0.2rem 0 0 1.2rem", fontSize: "0.78rem", color: T.inkSoft }}>
          {history.map((h, i) => <li key={i}>{h.at.slice(0, 16).replace("T", " ")} - {h.by} - {h.action}{h.outcome ? ` (${h.outcome})` : ""}{h.note ? `: ${h.note}` : ""}</li>)}
        </ol>
      )}
    </li>
  );
}

type Waiting = { workspace_id: string; company_name: string; finding_key: string; title: string; reason: string | null; decided_at: string };

/** Findings an owner proposed to dismiss on a company this person checks. A dismissal counts only once a second person agrees (lib/findingDecisions.ts). */
function DismissalChecks() {
  const [rows, setRows] = useState<Waiting[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await call("/api/sentinel/decisions?review=1");
    setRows(r.ok ? ((r.body.waiting ?? []) as Waiting[]) : []);
  }, []);
  useEffect(() => { load(); }, [load]);
  if (rows.length === 0) return null;
  const act = async (w: Waiting, action: "agree" | "send_back") => {
    const k = `${w.workspace_id}|${w.finding_key}`;
    const r = await call("/api/sentinel/decisions", { method: "PATCH", body: JSON.stringify({ workspace_id: w.workspace_id, finding_key: w.finding_key, action, note: notes[k] ?? "" }) });
    setMsg(r.ok ? (action === "agree" ? `Agreed: "${w.title}" now counts as dismissed.` : `Sent back: "${w.title}" stands as a finding.`) : String(r.body.error ?? "That did not go through."));
    if (r.ok) load();
  };
  return (
    <section style={box} data-testid="dismissals-waiting">
      <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.3rem 0" }}>Dismissals waiting for you</h2>
      <p style={{ margin: "0 0 0.4rem 0", fontSize: "0.82rem", color: T.inkSoft }}>The owner wants to dismiss these findings. Each stands as a finding until you agree.</p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {rows.map((w) => {
          const k = `${w.workspace_id}|${w.finding_key}`;
          return (
            <li key={k} style={{ padding: "0.6rem 0", borderTop: `1px solid ${T.rule}`, fontSize: "0.84rem" }}>
              <span style={{ color: T.inkSoft, fontSize: "0.78rem" }}>{w.company_name}</span>
              <p style={{ margin: "0.1rem 0", fontWeight: 500 }}>{w.title}</p>
              <p style={{ margin: "0.1rem 0 0.4rem 0", color: T.inkSoft }}>Reason given on {w.decided_at.slice(0, 10)}: {w.reason ?? "none"}</p>
              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                <input aria-label="Note for the owner" placeholder="Note (required to send back)" value={notes[k] ?? ""} onChange={(e) => setNotes({ ...notes, [k]: e.target.value })} style={{ flex: "1 1 220px", fontSize: "0.82rem", padding: "0.3rem 0.5rem", border: `1px solid ${T.rule}` }} />
                <button style={btn} data-testid="dismissal-agree" onClick={() => act(w, "agree")}>Agree to dismiss</button>
                <button style={{ ...quiet, color: T.negative, border: `1px solid ${T.negative}` }} data-testid="dismissal-send-back" onClick={() => act(w, "send_back")}>Send back</button>
              </div>
            </li>
          );
        })}
      </ul>
      {msg && <p style={{ margin: "0.3rem 0 0 0", fontSize: "0.8rem", color: T.inkSoft }}>{msg}</p>}
    </section>
  );
}

function CompanySetup({ c, onRaised }: { c: Company; onRaised: () => void }) {
  const [checkers, setCheckers] = useState<{ email: string; signed_in: boolean }[]>([]);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await call(`/api/sentinel/alerts/checkers?workspace_id=${c.id}`);
    if (r.ok) setCheckers((r.body.checkers ?? []) as { email: string; signed_in: boolean }[]);
  }, [c.id]);
  useEffect(() => { load(); }, [load]);
  const raise = async () => {
    const r = await call("/api/sentinel/alerts", { method: "POST", body: JSON.stringify({ workspace_id: c.id, action: "raise" }) });
    setMsg(r.ok ? `${r.body.raised} new alert(s) raised; ${r.body.already} already on the desk.${r.body.documents_note ? ` ${String(r.body.documents_note)}` : ""}` : String(r.body.error ?? "Could not raise alerts."));
    onRaised();
  };
  const add = async () => {
    const r = await call("/api/sentinel/alerts/checkers", { method: "POST", body: JSON.stringify({ workspace_id: c.id, email }) });
    setMsg(r.ok ? `${email} can now check this company's alerts once they sign in with that email.` : String(r.body.error ?? "Could not add the checker."));
    if (r.ok) { setEmail(""); load(); }
  };
  const remove = async (e: string) => {
    await call(`/api/sentinel/alerts/checkers?workspace_id=${c.id}&email=${encodeURIComponent(e)}`, { method: "DELETE" });
    load();
  };
  return (
    <li style={{ padding: "0.6rem 0", borderTop: `1px solid ${T.rule}`, fontSize: "0.84rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "0.6rem", flexWrap: "wrap" }}>
        <strong>{c.company_name}</strong>
        <button style={quiet} onClick={raise}>Raise alerts from the annual report and monthly documents</button>
      </div>
      <p style={{ margin: "0.3rem 0", color: T.inkSoft }}>
        Checkers: {checkers.length === 0 ? "none yet - an alert cannot close until someone else checks it." : checkers.map((k) => `${k.email}${k.signed_in ? "" : " (not signed in yet)"}`).join(", ")}
      </p>
      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
        <input aria-label="Checker email" placeholder="colleague@bank.example" value={email} onChange={(e) => setEmail(e.target.value)} style={{ fontSize: "0.82rem", padding: "0.3rem 0.5rem", border: `1px solid ${T.rule}` }} />
        <button style={quiet} onClick={add}>Add checker</button>
        {checkers.map((k) => <button key={k.email} style={{ ...quiet, border: "none" }} onClick={() => remove(k.email)}>Remove {k.email}</button>)}
      </div>
      {msg && <p style={{ margin: "0.3rem 0 0 0", color: T.inkSoft }}>{msg}</p>}
    </li>
  );
}

function IndicatorList() {
  const [csv, setCsv] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    call("/api/sentinel/alerts/indicators").then((r) => {
      const list = (r.body.indicators ?? []) as { code: string; label: string; checks: string[]; tat_days: number }[];
      setCount(list.length);
      if (list.length) setCsv(["code,label,checks,tat_days", ...list.map((i) => `${i.code},"${i.label.replace(/"/g, '""')}",${i.checks.join("|")},${i.tat_days}`)].join("\n"));
    });
  }, []);
  const save = async () => {
    const r = await call("/api/sentinel/alerts/indicators", { method: "PUT", body: JSON.stringify({ csv }) });
    if (r.ok) { setCount(Number(r.body.saved)); setMsg("Saved. New alerts carry these codes and turnaround days."); }
    else setMsg([String(r.body.error ?? "Not saved."), ...((r.body.problems ?? []) as string[])].join(" "));
  };
  return (
    <section style={box}>
      <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.1rem", margin: "0 0 0.4rem 0" }}>Your bank&apos;s indicator list {count != null && <span style={{ fontSize: "0.8rem", color: T.inkSoft }}>({count})</span>}</h2>
      <p style={{ margin: "0 0 0.5rem 0", fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.5 }}>
        One row per indicator in your board-approved EWS policy: code, label, the Sentinel checks it covers (separated by |, a trailing * covers a family) and the days allowed. Without a list, every alert gets 30 days.
      </p>
      <textarea aria-label="Indicator list CSV" value={csv} onChange={(e) => setCsv(e.target.value)} rows={6} placeholder={"code,label,checks,tat_days\nEWS-07,Auditor opinion,ews:opinion|ews:going_concern,21"} style={{ width: "100%", fontFamily: "monospace", fontSize: "0.78rem", border: `1px solid ${T.rule}`, padding: "0.4rem" }} />
      <button style={{ ...btn, marginTop: "0.4rem" }} onClick={save}>Save list</button>
      {msg && <p style={{ margin: "0.4rem 0 0 0", fontSize: "0.8rem", color: T.inkSoft }}>{msg}</p>}
    </section>
  );
}

export default function AlertsPage() {
  const router = useRouter();
  const { loading: shellLoading, signedIn } = useShell();
  const [rows, setRows] = useState<Row[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [setUp, setSetUp] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [showClosed, setShowClosed] = useState(false);

  const load = useCallback(async () => {
    const r = await call("/api/sentinel/alerts");
    setRows((r.body.alerts ?? []) as Row[]);
    setCompanies((r.body.companies ?? []) as Company[]);
    setSetUp(r.body.set_up !== false);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (shellLoading) return;
    if (!signedIn) { router.push(signInHref()); return; }
    load();
  }, [shellLoading, signedIn, router, load]);

  const download = async () => {
    const t = await token();
    if (!t) return;
    const r = await fetch("/api/sentinel/alerts/export", { headers: { Authorization: `Bearer ${t}` } });
    if (!r.ok) return;
    const url = URL.createObjectURL(await r.blob());
    const link = document.createElement("a");
    link.href = url; link.download = "sentinel-alert-history.csv"; link.click();
    URL.revokeObjectURL(url);
  };

  if (shellLoading || !loaded) return <p style={{ color: T.inkSoft }}>Loading the alert desk...</p>;
  if (!setUp) return <p style={{ color: T.inkSoft }}>The alert desk is not set up on this database yet. Run supabase/migrations/20261116000000_sentinel_alerts.sql in the Supabase SQL editor.</p>;

  const live = rows.filter((a) => a.status === "open" || a.status === "proposed");
  const done = rows.filter((a) => a.status === "closed" || a.status === "escalated");
  const overdue = live.filter((a) => a.clock?.overdue).length;
  const mine = live.filter((a) => a.next.length > 0).length;

  return (
    <div style={{ maxWidth: 900 }}>
      <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0, color: T.accent }}>Alert desk</h1>
      <p style={{ fontSize: "0.9rem", color: T.inkSoft, margin: "0.5rem 0 1.4rem 0", lineHeight: 1.6 }} data-testid="alerts-summary">
        {live.length === 0 ? "No open alerts." : `${live.length} open alert${live.length > 1 ? "s" : ""}, ${overdue} past the clock, ${mine} waiting on you.`}{" "}
        Every alert closes only with two sign-offs: the owner proposes, a named checker agrees.
        {" "}<button style={{ ...quiet, border: "none", padding: 0 }} onClick={download}>Download the full history (CSV)</button>
      </p>

      <section style={box} data-testid="alerts-open">
        <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.3rem 0" }}>Open, in the order to work them</h2>
        {live.length === 0 ? <p style={{ margin: 0, fontSize: "0.85rem", color: T.inkSoft }}>Nothing on the clock. Raise alerts from a company below.</p> : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{live.map((a) => <AlertCard key={a.id} a={a} onDone={load} />)}</ul>
        )}
      </section>

      <DismissalChecks />

      {done.length > 0 && (
        <section style={box}>
          <button style={{ ...quiet, border: "none", padding: 0, fontSize: "0.9rem" }} onClick={() => setShowClosed(!showClosed)}>{showClosed ? "Hide" : "Show"} {done.length} closed or escalated</button>
          {showClosed && <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{done.map((a) => <AlertCard key={a.id} a={a} onDone={load} />)}</ul>}
        </section>
      )}

      {companies.some((c) => c.role === "maker") && (
        <section style={box}>
          <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.3rem 0" }}>Your companies</h2>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{companies.filter((c) => c.role === "maker").map((c) => <CompanySetup key={c.id} c={c} onRaised={load} />)}</ul>
        </section>
      )}
      <IndicatorList />
    </div>
  );
}
