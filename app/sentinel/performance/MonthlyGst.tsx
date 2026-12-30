"use client";

// Sentinel - the Monthly tab of Borrower performance: GSTR-3B returns in, monthly sales and books against GST out. Files are
// read first and shown; nothing is saved until the person presses Save. Amounts are shown in the display unit, worked from
// rupees. A month without every GSTIN's return is blank, never a smaller number.

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useDisplayUnit } from "../lib/displayUnit";
import type { DocFinding, PeriodFact } from "../lib/docs/types";
import { buildGstBridge } from "../lib/performance/gstBridge";
import { ownFromCrore } from "../lib/performance/display";
import { buildGstMonthly, type MonthRow, type StoredFact } from "../lib/performance/monthly";
import { ColumnChart } from "../lib/viz/ColumnChart";
import { DataTable } from "../lib/viz/DataTable";
import { StatTile } from "../lib/viz/StatTile";
import { Waterfall } from "../lib/viz/Waterfall";
import { SERIF, T } from "../lib/theme";
import type { FinancialStatement, Workspace } from "../lib/types";

type Doc = { id: string; file_name: string; doc_type: string; period_start: string | null; period_end: string | null; created_at: string };
type Preview = { file: string; ok: boolean; error?: string; body?: Record<string, unknown> & { facts: PeriodFact[]; findings: DocFinding[]; summary: Record<string, unknown>; period_start: string | null } };

const pct = (v: number | null) => (v == null ? "not read" : `${(v * 100).toFixed(1)}%`);

async function token() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? "";
}

export function MonthlyGst({ workspace, statements, canWrite }: { workspace: Workspace; statements: FinancialStatement[]; canWrite: boolean }) {
  const du = useDisplayUnit();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [facts, setFacts] = useState<StoredFact[]>([]);
  const [setUp, setSetUp] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const d = await supabase.from("sentinel_documents").select("id, file_name, doc_type, period_start, period_end, created_at").eq("workspace_id", workspace.id).eq("doc_type", "gstr3b").order("period_start");
    if (d.error) {
      if (/sentinel_documents|PGRST205|42P01/.test(`${d.error.code} ${d.error.message}`)) setSetUp(false);
      else setError(d.error.message);
      return;
    }
    const list = (d.data ?? []) as Doc[];
    setDocs(list);
    if (!list.length) { setFacts([]); return; }
    const saved = new Map(list.map((x) => [x.id, x.created_at]));
    const f = await supabase.from("sentinel_period_facts").select("*").eq("workspace_id", workspace.id).in("document_id", list.map((x) => x.id));
    if (f.error) { setError(f.error.message); return; }
    setFacts(((f.data ?? []) as StoredFact[]).map((x) => ({ ...x, value: x.value == null ? null : Number(x.value), saved_at: saved.get(x.document_id) })));
  }, [workspace.id]);

  useEffect(() => { void load(); }, [load]);

  async function readFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const out: Preview[] = [];
    for (const file of Array.from(files).slice(0, 36)) {
      const form = new FormData();
      form.set("workspace_id", workspace.id);
      form.set("file", file);
      form.set("doc_type", "gstr3b");
      const res = await fetch("/api/sentinel/documents", { method: "POST", headers: { Authorization: `Bearer ${await token()}` }, body: form });
      const body = await res.json().catch(() => ({}));
      out.push(res.ok ? { file: file.name, ok: true, body } : { file: file.name, ok: false, error: body.error ?? `Could not read (${res.status})` });
    }
    setPreviews(out);
    setBusy(false);
  }

  async function saveAll() {
    setBusy(true);
    const left: Preview[] = [];
    for (const p of previews) {
      if (!p.ok || !p.body) continue;
      const res = await fetch("/api/sentinel/documents", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ workspace_id: workspace.id, save: { ...p.body, doc_type: "gstr3b" } }) });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        left.push({ ...p, ok: false, error: body.error ?? `Could not save (${res.status})` });
      }
    }
    setPreviews(left);
    setBusy(false);
    await load();
  }

  async function remove(id: string) {
    setBusy(true);
    const res = await fetch(`/api/sentinel/documents?workspace_id=${encodeURIComponent(workspace.id)}&document_id=${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${await token()}` } });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "Could not delete");
    setBusy(false);
    await load();
  }

  if (!setUp) {
    return <p style={{ color: T.inkSoft, maxWidth: 720 }}>Monthly returns are not set up on this database yet. Run supabase/migrations/20261118000000_sentinel_documents.sql in the Supabase SQL editor, then come back.</p>;
  }

  const fyStart = workspace.fiscal_year_start_month ?? 4;
  const g = buildGstMonthly(facts, fyStart);
  const bridge = buildGstBridge(workspace, statements, g.series);
  const fromCr = ownFromCrore(du, workspace.currency_unit);
  const amt = (rupees: number | null) => (rupees == null ? null : fromCr(rupees / 1e7));
  const unit = du.ownLabel(workspace.currency_unit);
  const fmt = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const last = [...g.rows].reverse().find((r) => r.turnover != null) ?? null;
  const recent = g.rows.slice(-24);
  const findings = [...g.findings, ...bridge.findings];

  return (
    <div>
      {canWrite && (
        <div style={{ border: `1px solid ${T.rule}`, background: T.card, padding: "1rem", marginTop: "1rem" }}>
          <label style={{ fontSize: "0.9rem", color: T.ink }}>
            Add GSTR-3B returns (portal JSON or filed PDF, one or many){" "}
            <input type="file" multiple accept=".json,.pdf,application/json,application/pdf" disabled={busy} onChange={(e) => void readFiles(e.target.files)} data-testid="gst-upload" />
          </label>
          {busy && <p style={{ color: T.inkSoft, fontSize: "0.85rem" }}>Working...</p>}
          {previews.length > 0 && (
            <>
              <ul style={{ fontSize: "0.88rem", paddingLeft: "1.1rem" }}>
                {previews.map((p) => (
                  <li key={p.file} style={{ color: p.ok ? T.ink : T.oxblood }}>
                    {p.file}:{" "}
                    {p.ok && p.body
                      ? `${String(p.body.summary.gstin ?? "")} ${String(p.body.summary.month ?? (p.body.coverage as { periods?: string[] } | undefined)?.periods?.join(", ") ?? "")}, turnover ${(() => { const t = p.body.facts.filter((f) => f.metric === "gst_turnover").reduce<number | null>((s, f) => (f.value == null || s == null ? null : s + f.value), 0); return t == null ? "not read" : `Rs ${t.toLocaleString("en-IN")}`; })()}${p.body.findings.some((f) => f.state === "finding") ? ", with findings" : ""}`
                      : p.error}
                  </li>
                ))}
              </ul>
              <button type="button" disabled={busy || !previews.some((p) => p.ok)} onClick={() => void saveAll()} style={{ background: T.positive, color: "#fff", border: 0, padding: "0.45rem 0.9rem", cursor: "pointer" }} data-testid="gst-save">
                Save {previews.filter((p) => p.ok).length} return{previews.filter((p) => p.ok).length === 1 ? "" : "s"}
              </button>{" "}
              <button type="button" disabled={busy} onClick={() => setPreviews([])} style={{ background: "transparent", border: `1px solid ${T.rule}`, padding: "0.45rem 0.9rem", cursor: "pointer" }}>Discard</button>
            </>
          )}
        </div>
      )}
      {error && <p style={{ color: T.oxblood }}>{error}</p>}

      {!g.rows.length ? (
        <p style={{ color: T.inkSoft, marginTop: "1rem", maxWidth: 720 }}>No GSTR-3B returns saved yet. Twelve months give trailing and year-to-date figures; twenty-four give same month last year for every month.</p>
      ) : (
        <>
          {last && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.8rem", marginTop: "1.2rem" }}>
              <StatTile ledger index={0} label={`GST turnover, ${last.label}`} value={`${fmt(amt(last.turnover)!)} ${unit}`} formula="Table 3.1 (a)+(b)+(c)+(e), all GSTINs" />
              <StatTile ledger index={1} label="Same month last year" value={pct(last.same_month_ly)} />
              <StatTile ledger index={2} label="Trailing twelve months" value={last.ttm == null ? "not read" : `${fmt(amt(last.ttm)!)} ${unit}`} />
              <StatTile ledger index={3} label={`Year to date (${last.ytd_months} months) vs last year`} value={pct(last.ytd_vs_ly)} />
            </div>
          )}
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Monthly GST turnover</h2>
          <ColumnChart data={recent.map((r) => ({ label: r.label, date: `${r.month}-01`, value: amt(r.turnover) }))} seriesLabel="GST turnover" ariaLabel="GST turnover by month" unitHeader={unit} amountDecimals={2} />
          <DataTable<MonthRow>
            columns={[
              { key: "m", header: "Month", value: (r) => r.label },
              { key: "t", header: "Turnover", unit, value: (r) => amt(r.turnover), format: fmt },
              { key: "y", header: "Same month last year", value: (r) => r.same_month_ly, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
              { key: "ttm", header: "Trailing 12 months", unit, value: (r) => amt(r.ttm), format: fmt },
              { key: "ytd", header: "Year to date", unit, value: (r) => amt(r.ytd), format: fmt },
              { key: "f", header: "Interest or late fee", unit: "Rs", value: (r) => r.interest_or_fee, format: (v) => v.toLocaleString("en-IN") },
            ]}
            rows={g.rows}
            rowKey={(r) => r.month}
            ariaLabel="Monthly GST turnover"
            csvName={`${workspace.company_name}-gst-monthly`}
          />
          {g.festive.length > 0 && (
            <p style={{ fontSize: "0.9rem", color: T.ink }}>
              Festive season (October and November): {g.festive.map((f) => `${f.year} ${f.value == null ? "not read" : `${fmt(amt(f.value)!)} ${unit}`}${f.growth == null ? "" : `, ${(f.growth * 100).toFixed(1)}% on ${f.year - 1}`}`).join("; ")}.
            </p>
          )}
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Books against GST</h2>
          {bridge.years.length === 0 && <p style={{ color: T.inkSoft }}>No financial year has both an annual statement and GST months on file.</p>}
          {bridge.years.map((y) =>
            y.bridge ? (
              <div key={y.fy}>
                <Waterfall bridge={{ ...y.bridge, steps: y.bridge.steps.map((s) => ({ ...s, value: amt(s.value)! })) }} ariaLabel={`${y.label}: revenue from operations to GST turnover`} unitHeader={unit} decimals={2} caption={`${y.label}: books ${pct(y.gap_pct)} ${y.gap! >= 0 ? "above" : "below"} GST`} />
              </div>
            ) : (
              <p key={y.fy} style={{ color: T.inkSoft }}>{y.label}: {y.months_on_file} of 12 months on file, so not compared.</p>
            ),
          )}
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>GSTINs on file</h2>
          <ul style={{ paddingLeft: "1.1rem", fontSize: "0.9rem" }}>
            {g.gstins.map((x) => (
              <li key={x.gstin}>{x.gstin}, {x.state ?? "state not known"}, {x.months.length} months ({x.first} to {x.last}){x.check_ok ? "" : ", fails its check digit"}</li>
            ))}
          </ul>
        </>
      )}

      {findings.length > 0 && (
        <>
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>GST findings</h2>
          <ul style={{ paddingLeft: "1.1rem" }}>
            {findings.map((f) => (
              <li key={f.id} style={{ marginBottom: "0.7rem" }}>
                <strong style={{ color: f.state === "finding" ? (f.severity === "high" ? T.oxblood : T.ochre) : f.state === "clean" ? T.green : T.inkSoft }}>{f.state === "finding" ? (f.severity === "high" ? "High" : f.severity === "medium" ? "Medium" : "Note") : f.state === "clean" ? "Clear" : "Not read"}</strong> {f.title}
                <div style={{ fontSize: "0.86rem", color: T.inkSoft }}>{f.detail}</div>
                {f.threshold_note && <div style={{ fontSize: "0.8rem", color: T.inkSoft }}>{f.threshold_note}</div>}
              </li>
            ))}
          </ul>
        </>
      )}

      {docs.length > 0 && (
        <details style={{ marginTop: "1.5rem" }}>
          <summary style={{ cursor: "pointer", color: T.ink }}>Returns saved ({docs.length})</summary>
          <ul style={{ fontSize: "0.86rem", paddingLeft: "1.1rem" }}>
            {docs.map((d) => (
              <li key={d.id}>
                {d.file_name}, {d.period_start?.slice(0, 7)}
                {canWrite && <button type="button" disabled={busy} onClick={() => void remove(d.id)} style={{ marginLeft: 8, background: "transparent", border: `1px solid ${T.rule}`, cursor: "pointer", fontSize: "0.8rem" }}>Delete</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
