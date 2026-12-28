"use client";

// Sentinel - the shared parts of every document tab on the Performance page (stock statements, bank statements, GSTR-1,
// store MIS): load the saved documents and their facts, read new files as a preview, save only on the person's confirm,
// delete, and list findings. Each tab passes its document type and draws its own tables and charts from the facts.

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { DocFinding, PeriodFact } from "../lib/docs/types";
import type { StoredFact } from "../lib/performance/monthly";
import { T, SERIF } from "../lib/theme";

export type SavedDoc = { id: string; file_name: string; doc_type: string; period_start: string | null; period_end: string | null; created_at: string; read_summary?: { summary?: unknown } | null };
export type DocPreview = { file: string; ok: boolean; error?: string; body?: Record<string, unknown> & { facts: PeriodFact[]; findings: DocFinding[]; summary: Record<string, unknown>; notes?: string[]; coverage?: { periods?: string[] } } };

async function token() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? "";
}

export function useDocuments(workspaceId: string, docType: string) {
  const [docs, setDocs] = useState<SavedDoc[]>([]);
  const [facts, setFacts] = useState<StoredFact[]>([]);
  const [setUp, setSetUp] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<DocPreview[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const d = await supabase.from("sentinel_documents").select("id, file_name, doc_type, period_start, period_end, created_at, read_summary").eq("workspace_id", workspaceId).eq("doc_type", docType).order("period_start");
    if (d.error) {
      if (/sentinel_documents|PGRST205|42P01/.test(`${d.error.code} ${d.error.message}`)) setSetUp(false);
      else setError(d.error.message);
      return;
    }
    const list = (d.data ?? []) as SavedDoc[];
    setDocs(list);
    if (!list.length) { setFacts([]); return; }
    const saved = new Map(list.map((x) => [x.id, x.created_at]));
    const f = await supabase.from("sentinel_period_facts").select("*").eq("workspace_id", workspaceId).in("document_id", list.map((x) => x.id));
    if (f.error) { setError(f.error.message); return; }
    setFacts(((f.data ?? []) as StoredFact[]).map((x) => ({ ...x, value: x.value == null ? null : Number(x.value), saved_at: saved.get(x.document_id) })));
  }, [workspaceId, docType]);

  useEffect(() => { void load(); }, [load]);

  const readFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const out: DocPreview[] = [];
    for (const file of Array.from(files).slice(0, 36)) {
      const form = new FormData();
      form.set("workspace_id", workspaceId);
      form.set("file", file);
      form.set("doc_type", docType);
      const res = await fetch("/api/sentinel/documents", { method: "POST", headers: { Authorization: `Bearer ${await token()}` }, body: form });
      const body = await res.json().catch(() => ({}));
      out.push(res.ok ? { file: file.name, ok: true, body } : { file: file.name, ok: false, error: body.error ?? `Could not read (${res.status})` });
    }
    setPreviews(out);
    setBusy(false);
  };

  const saveAll = async () => {
    setBusy(true);
    const left: DocPreview[] = [];
    for (const p of previews) {
      if (!p.ok || !p.body) continue;
      const res = await fetch("/api/sentinel/documents", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ workspace_id: workspaceId, save: { ...p.body, doc_type: docType } }) });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        left.push({ ...p, ok: false, error: body.error ?? `Could not save (${res.status})` });
      }
    }
    setPreviews(left);
    setBusy(false);
    await load();
  };

  const remove = async (id: string) => {
    setBusy(true);
    const res = await fetch(`/api/sentinel/documents?workspace_id=${encodeURIComponent(workspaceId)}&document_id=${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${await token()}` } });
    if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "Could not delete");
    setBusy(false);
    await load();
  };

  return { docs, facts, setUp, error, previews, busy, readFiles, saveAll, remove, discard: () => setPreviews([]) };
}

export function NotSetUp({ what }: { what: string }) {
  return <p style={{ color: T.inkSoft, maxWidth: 720 }}>{what} are not set up on this database yet. Run supabase/migrations/20261118000000_sentinel_documents.sql in the Supabase SQL editor, then come back.</p>;
}

/** The upload box: pick files, see what each one read as, then Save or Discard. Nothing is saved before Save. */
export function DocUploader({ label, accept, testid, noun, describe, state }: { label: string; accept: string; testid: string; noun: string; describe: (p: NonNullable<DocPreview["body"]>) => string; state: ReturnType<typeof useDocuments> }) {
  const { busy, previews, readFiles, saveAll, discard } = state;
  const okCount = previews.filter((p) => p.ok).length;
  return (
    <div style={{ border: `1px solid ${T.rule}`, background: T.card, padding: "1rem", marginTop: "1rem" }}>
      <label style={{ fontSize: "0.9rem", color: T.ink }}>
        {label} <input type="file" multiple accept={accept} disabled={busy} onChange={(e) => void readFiles(e.target.files)} data-testid={`${testid}-upload`} />
      </label>
      {busy && <p style={{ color: T.inkSoft, fontSize: "0.85rem" }}>Working...</p>}
      {previews.length > 0 && (
        <>
          <ul style={{ fontSize: "0.88rem", paddingLeft: "1.1rem" }}>
            {previews.map((p) => (
              <li key={p.file} style={{ color: p.ok ? T.ink : T.oxblood }}>
                {p.file}: {p.ok && p.body ? describe(p.body) : p.error}
                {p.ok && p.body?.notes?.length ? <div style={{ color: T.inkSoft, fontSize: "0.82rem" }}>{p.body.notes.join(" ")}</div> : null}
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy || !okCount} onClick={() => void saveAll()} style={{ background: T.positive, color: "#fff", border: 0, padding: "0.45rem 0.9rem", cursor: "pointer" }} data-testid={`${testid}-save`}>
            Save {okCount} {noun}{okCount === 1 ? "" : "s"}
          </button>{" "}
          <button type="button" disabled={busy} onClick={discard} style={{ background: "transparent", border: `1px solid ${T.rule}`, padding: "0.45rem 0.9rem", cursor: "pointer" }}>Discard</button>
        </>
      )}
    </div>
  );
}

export function FindingsList({ title, findings }: { title: string; findings: DocFinding[] }) {
  if (!findings.length) return null;
  return (
    <>
      <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>{title}</h2>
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
  );
}

export function SavedDocs({ noun, state, canWrite }: { noun: string; state: ReturnType<typeof useDocuments>; canWrite: boolean }) {
  const { docs, busy, remove } = state;
  if (!docs.length) return null;
  return (
    <details style={{ marginTop: "1.5rem" }}>
      <summary style={{ cursor: "pointer", color: T.ink }}>{noun} saved ({docs.length})</summary>
      <ul style={{ fontSize: "0.86rem", paddingLeft: "1.1rem" }}>
        {docs.map((d) => (
          <li key={d.id}>
            {d.file_name}, {d.period_start?.slice(0, 7)}{d.period_end && d.period_end.slice(0, 7) !== d.period_start?.slice(0, 7) ? ` to ${d.period_end.slice(0, 7)}` : ""}
            {canWrite && <button type="button" disabled={busy} onClick={() => void remove(d.id)} style={{ marginLeft: 8, background: "transparent", border: `1px solid ${T.rule}`, cursor: "pointer", fontSize: "0.8rem" }}>Delete</button>}
          </li>
        ))}
      </ul>
    </details>
  );
}
