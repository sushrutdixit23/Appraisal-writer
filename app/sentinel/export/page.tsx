"use client";
export const dynamic = "force-dynamic";

// Sentinel - Export and share. Every download Sentinel can make for a company, in one place, so none of them depends on knowing which page happens to hold its
// button. The buttons on Statements, KPIs and the Results brief stay where they are; this page is the same files from one front door.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { sortWorkspaces, workspaceOptionLabel } from "../lib/access";
import { useDisplayUnit } from "../lib/displayUnit";
import { exportSections, runExport, type ExportEntry } from "../lib/exportClient";
import { useSelectedWorkspace } from "../lib/useSelectedWorkspace";
import { SANS, SERIF, T } from "../lib/theme";
import type { Workspace } from "../lib/types";

const selectStyle: React.CSSProperties = { fontFamily: "inherit", fontSize: "0.85rem", padding: "0.4rem 0.6rem", border: `1px solid ${T.rule}`, borderRadius: 3, background: T.card, color: T.ink };

export default function ExportPage() {
  const router = useRouter();
  const du = useDisplayUnit();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [userId, setUserId] = useState("");
  const [subjectId, setSubjectId] = useSelectedWorkspace(workspaces.map((w) => w.id));
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { router.push("/login"); return; }
      const { data: ws, error: e } = await supabase.from("sentinel_workspaces").select("*");
      if (e) { setError(e.message); setLoading(false); return; }
      setUserId(data.session.user.id);
      setWorkspaces(sortWorkspaces((ws ?? []) as Workspace[], data.session.user.id));
      setLoading(false);
    })();
  }, [router]);

  if (loading) return <p style={{ color: T.inkSoft }}>Loading Sentinel…</p>;
  if (error) return <p style={{ color: T.ink }}>Could not load data: {error}</p>;
  const workspace = workspaces.find((w) => w.id === subjectId);
  if (!workspace) return <p style={{ color: T.inkSoft }}>No company selected yet. <Link href="/sentinel/projects" style={{ color: T.accent }}>Open Projects</Link> and pick one.</p>;

  const unitLabel = du.unit === "as_reported" ? "as reported" : du.unit.replace("INR_", "").toLowerCase();
  const sections = exportSections(workspace.id, workspace.company_name, du.unit);
  const w = `?workspace=${workspace.id}`;

  async function run(entry: ExportEntry) {
    setBusy(entry.id); setFailed(null); setDone(null);
    try { await runExport(entry.job); setDone(entry.id); } catch (e) { setFailed({ id: entry.id, message: e instanceof Error ? e.message : "The export failed." }); } finally { setBusy(null); }
  }

  return (
    <div data-testid="export-page">
      <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0 }}>Export and share</h1>
      <p style={{ fontSize: "0.7rem", fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", color: T.inkSoft, margin: "0.45rem 0 1.4rem 0" }}>{workspace.company_name}</p>
      <div style={{ marginBottom: "1.6rem" }}>
        <select aria-label="Company" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} style={selectStyle}>
          {workspaces.map((x) => <option key={x.id} value={x.id}>{workspaceOptionLabel(x, userId)}</option>)}
        </select>
      </div>

      {sections.map((sec) => (
        <section key={sec.title} aria-label={sec.title} style={{ background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "1.2rem 1.4rem", marginBottom: "1.2rem" }}>
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.35rem", margin: "0 0 0.25rem 0", color: T.accent }}>{sec.title}</h2>
          <p style={{ fontSize: "0.82rem", color: T.inkSoft, margin: "0 0 1rem 0", lineHeight: 1.55 }}>{sec.note.replace("(" + du.unit + ")", `(${unitLabel})`)}</p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "0.7rem" }}>
            {sec.entries.map((en) => (
              <li key={en.id}>
                <button
                  type="button"
                  data-testid={en.testid}
                  onClick={() => run(en)}
                  disabled={busy !== null}
                  style={{ width: "100%", textAlign: "left", fontFamily: SANS, cursor: busy ? "default" : "pointer", opacity: busy && busy !== en.id ? 0.55 : 1, background: T.background, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "0.75rem 0.9rem", color: T.ink }}
                >
                  <span style={{ display: "block", fontSize: "0.9rem", fontWeight: 600, color: T.accent }}>{busy === en.id ? "Preparing…" : en.label}</span>
                  <span style={{ display: "block", fontSize: "0.76rem", color: T.inkSoft, lineHeight: 1.5, marginTop: 3 }}>{en.hint}</span>
                </button>
                {failed?.id === en.id && <p role="alert" style={{ fontSize: "0.78rem", color: T.oxblood, margin: "0.35rem 0 0 0" }}>{failed.message}</p>}
                {done === en.id && <p role="status" style={{ fontSize: "0.78rem", color: T.green, margin: "0.35rem 0 0 0" }}>Downloaded.</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section aria-label="Share with others" style={{ background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "1.2rem 1.4rem" }}>
        <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.35rem", margin: "0 0 0.25rem 0", color: T.accent }}>Share with others</h2>
        <p style={{ fontSize: "0.82rem", color: T.inkSoft, margin: "0 0 0.9rem 0", lineHeight: 1.55 }}>These send a link, not a file. The other person sees only what the link was made for.</p>
        <ul style={{ margin: 0, padding: "0 0 0 1.1rem", fontSize: "0.88rem", lineHeight: 1.9 }}>
          <li><Link href={`/sentinel/projects/${workspace.id}/import`} style={{ color: T.accent }}>Ask the company or its CA for figures</Link> — makes an upload link they can use without an account.</li>
          <li><Link href={`/sentinel${w}`} style={{ color: T.accent }}>Share an investigation for outside review</Link> — open a flag and use Discussion to make a review link.</li>
          <li><Link href={`/sentinel/reviews${w}`} style={{ color: T.accent }}>Start a review cycle</Link> — for sign-off on a period.</li>
        </ul>
      </section>
    </div>
  );
}
