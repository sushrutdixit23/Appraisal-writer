"use client";

// Sentinel - the facility terms behind the drawing power working on the Stock and drawing power tab: each sanctioned facility, and for
// working capital the margins from the sanction letter. A renewal with new terms is entered as a new row with the date it takes effect
// from, so earlier months keep the terms that applied then. See lib/facilities.ts.

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { FACILITY_KINDS, KIND_LABEL, type FacilityKind, type FacilityRow } from "../lib/facilities";
import { T } from "../lib/theme";

type Stored = FacilityRow & { id: string };
const EMPTY = { name: "Cash credit", lender: "", kind: "working_capital" as FacilityKind, limitCr: "", from: "", review: "", marginStock: "", marginDebtors: "", deduct: true, notes: "" };
const pctText = (v: number | null) => (v == null ? "-" : `${(v * 100).toFixed(1)}%`);
const toShare = (text: string): number | null | "bad" => {
  if (!text.trim()) return null;
  const n = Number(text.trim());
  return Number.isFinite(n) && n >= 0 && n < 100 ? n / 100 : "bad";
};

/** The company's facility terms, read only, for tabs that use them without the editor (the Cash and routing tab's conduct checks). */
export function useFacilities(workspaceId: string): FacilityRow[] {
  const [rows, setRows] = useState<FacilityRow[]>([]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const t = (await supabase.auth.getSession()).data.session?.access_token;
      if (!t) return;
      const res = await fetch(`/api/sentinel/facilities?workspace_id=${workspaceId}`, { headers: { Authorization: `Bearer ${t}` } }).catch(() => null);
      if (!res?.ok || !live) return;
      const body = await res.json();
      if (live) setRows(body.facilities ?? []);
    })();
    return () => { live = false; };
  }, [workspaceId]);
  return rows;
}

export function FacilityTerms({ workspaceId, canWrite, onChange }: { workspaceId: string; canWrite: boolean; onChange: (f: FacilityRow[]) => void }) {
  const [rows, setRows] = useState<Stored[]>([]);
  const [setUp, setSetUp] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const token = useCallback(async () => (await supabase.auth.getSession()).data.session?.access_token, []);

  const load = useCallback(async () => {
    const t = await token();
    if (!t) return;
    const res = await fetch(`/api/sentinel/facilities?workspace_id=${workspaceId}`, { headers: { Authorization: `Bearer ${t}` } }).catch(() => null);
    if (!res?.ok) return;
    const body = await res.json();
    setSetUp(body.set_up !== false);
    setRows(body.facilities ?? []);
    onChange(body.facilities ?? []);
  }, [workspaceId, token, onChange]);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    setMessage(null);
    const limit = Number(form.limitCr.replace(/,/g, "").trim());
    if (!Number.isFinite(limit) || limit <= 0) { setMessage({ ok: false, text: "The sanctioned limit must be a positive amount in Rs crore." }); return; }
    const ms = toShare(form.marginStock), mr = toShare(form.marginDebtors);
    if (ms === "bad" || mr === "bad") { setMessage({ ok: false, text: "A margin is a percentage from 0 to under 100, such as 25." }); return; }
    const t = await token();
    const res = await fetch("/api/sentinel/facilities", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
      body: JSON.stringify({ workspace_id: workspaceId, name: form.name, lender: form.lender, kind: form.kind, sanctioned_limit: Math.round(limit * 1e7), effective_from: form.from, review_due_date: form.review || null, margin_stock: ms, margin_receivables: mr, deduct_creditors: form.deduct, notes: form.notes }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { setMessage({ ok: false, text: body.error ?? "The facility could not be saved." }); return; }
    setMessage({ ok: true, text: "Saved. The working below uses it from its effective date." });
    setForm(EMPTY);
    void load();
  };

  const remove = async (id: string) => {
    const t = await token();
    const res = await fetch(`/api/sentinel/facilities?id=${id}`, { method: "DELETE", headers: t ? { Authorization: `Bearer ${t}` } : {} }).catch(() => null);
    if (res?.ok) void load();
  };

  const input = { padding: "0.35rem 0.5rem", border: `1px solid ${T.rule}`, borderRadius: 4, fontSize: "0.85rem" } as const;
  const td = { padding: "0.35rem 0.6rem", borderBottom: `1px solid ${T.rule}`, fontSize: "0.82rem" } as const;
  if (!setUp) return <p style={{ color: T.inkSoft, fontSize: "0.84rem", marginTop: "1rem" }}>Facility terms are not set up on this database yet: run supabase/migrations/20261215000000_sentinel_facilities.sql in the Supabase SQL editor to work drawing power out from the sanction terms.</p>;

  return (
    <section style={{ marginTop: "1.4rem", border: `1px solid ${T.rule}`, borderRadius: 6, padding: "0.8rem 1rem" }} data-testid="facility-terms">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "1rem" }}>
        <strong style={{ fontSize: "0.95rem" }}>Facility terms {rows.length ? `(${rows.length})` : ""}</strong>
        {canWrite && <button type="button" onClick={() => setOpen(!open)} style={{ ...input, cursor: "pointer", background: "transparent" }}>{open ? "Close" : "Add terms"}</button>}
      </div>
      <p style={{ color: T.inkSoft, fontSize: "0.8rem", margin: "0.4rem 0 0.6rem", maxWidth: 760 }}>
        Enter the limits and margins from the sanction letter and Sentinel works drawing power out each month (paid stock x (1 - stock margin) + debtors up to 90 days x (1 - debtors margin), capped at the limit) beside the borrower&apos;s own figure. Sentinel has no default margins; the sanction letter&apos;s terms win.
      </p>
      {rows.length > 0 && (
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr>{["Facility", "Kind", "Limit (Rs crore)", "From", "Review due", "Stock margin", "Debtors margin", "Creditors", ""].map((h) => <th key={h} style={{ ...td, textAlign: "left", color: T.inkSoft }}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={td}>{r.name}{r.lender ? `, ${r.lender}` : ""}</td>
                <td style={td}>{KIND_LABEL[r.kind]}</td>
                <td style={td}>{(r.sanctioned_limit / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                <td style={td}>{r.effective_from}</td>
                <td style={td}>{r.review_due_date ?? "-"}</td>
                <td style={td}>{pctText(r.margin_stock)}</td>
                <td style={td}>{r.kind === "working_capital" && r.margin_stock != null && r.margin_receivables == null ? "not counted" : pctText(r.margin_receivables)}</td>
                <td style={td}>{r.kind === "working_capital" ? (r.deduct_creditors ? "deducted" : "not deducted") : "-"}</td>
                <td style={td}>{canWrite && <button type="button" onClick={() => void remove(r.id)} style={{ ...input, cursor: "pointer", background: "transparent", fontSize: "0.75rem" }}>Remove</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && canWrite && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.6rem", marginTop: "0.8rem" }}>
          <label style={{ fontSize: "0.8rem" }}>Facility<br /><input style={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label style={{ fontSize: "0.8rem" }}>Lender<br /><input style={input} value={form.lender} onChange={(e) => setForm({ ...form, lender: e.target.value })} /></label>
          <label style={{ fontSize: "0.8rem" }}>Kind<br />
            <select style={input} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as FacilityKind })}>{FACILITY_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
          </label>
          <label style={{ fontSize: "0.8rem" }}>Sanctioned limit (Rs crore)<br /><input style={input} inputMode="decimal" value={form.limitCr} onChange={(e) => setForm({ ...form, limitCr: e.target.value })} /></label>
          <label style={{ fontSize: "0.8rem" }}>Terms apply from<br /><input style={input} type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></label>
          <label style={{ fontSize: "0.8rem" }}>Review due<br /><input style={input} type="date" value={form.review} onChange={(e) => setForm({ ...form, review: e.target.value })} /></label>
          {form.kind === "working_capital" && (
            <>
              <label style={{ fontSize: "0.8rem" }}>Stock margin (%)<br /><input style={input} inputMode="decimal" placeholder="from the sanction letter" value={form.marginStock} onChange={(e) => setForm({ ...form, marginStock: e.target.value })} /></label>
              <label style={{ fontSize: "0.8rem" }}>Debtors margin (%; blank if debtors do not count)<br /><input style={input} inputMode="decimal" value={form.marginDebtors} onChange={(e) => setForm({ ...form, marginDebtors: e.target.value })} /></label>
              <label style={{ fontSize: "0.8rem", alignSelf: "end" }}><input type="checkbox" checked={form.deduct} onChange={(e) => setForm({ ...form, deduct: e.target.checked })} /> Deduct creditors from stock</label>
            </>
          )}
          <label style={{ fontSize: "0.8rem", gridColumn: "1 / -1" }}>Notes<br /><input style={{ ...input, width: "100%" }} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <div style={{ gridColumn: "1 / -1" }}><button type="button" onClick={() => void save()} style={{ ...input, cursor: "pointer", background: T.positive, color: "#fff" }}>Save terms</button></div>
        </div>
      )}
      {message && <p style={{ fontSize: "0.82rem", color: message.ok ? T.inkSoft : T.oxblood }}>{message.text}</p>}
    </section>
  );
}
