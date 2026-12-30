"use client";
export const dynamic = "force-dynamic";

// Sentinel - a project's Overview. Where a company opens: what it is, how it stands, and - for a project you own
// that is not finished - the next thing to do. Everything here is read from the same rows the other pages use.
//
// An empty project is a normal state: it shows two ways to start (import a file, or type the figures) and the
// checklist, not an error. A reference company shows the same figures without the setup steps or the edit links.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import { useDisplayUnit } from "../../lib/displayUnit";
import { parseChecks } from "../../lib/autofill/annualChecks";
import { NOTE_KINDS, NOTE_LABEL, parseNotes } from "../../lib/autofill/notes";
import { nothingMeasured, precisionLine } from "../../lib/evaluation/measuredAccuracy";
import { sectorLabel } from "../../lib/config";
import { buildEws, EWS_SOURCE_NOTE, STATUS_LABEL, type EwsStatus } from "../../lib/ews";
import { buildNotesChange, type ChangeStatus } from "../../lib/notesChange";
import { buildNotesTimeline } from "../../lib/notesTimeline";
import { buildPartyGraph } from "../../lib/partyGraph";
import NotesTimeline from "../../lib/shell/NotesTimeline";
import PartyGraph from "../../lib/shell/PartyGraph";
import { creditFileSteps } from "../../lib/creditFile";
import EvidenceViewer from "../../lib/shell/EvidenceViewer";
import FindingDecision from "../../lib/shell/FindingDecision";
import { decisionKey, type Decision } from "../../lib/findingDecisions";
import { concernLine } from "../../lib/memoParts";
import { BRIEF_CAVEAT, buildReadingBrief } from "../../lib/readingBrief";
import { buildCreditRead, verdictChips } from "../../lib/creditRead";
import { BRAND, TONE } from "../../lib/exportBrand";
import { VIZ } from "../../lib/viz/tokens";
import { computeRatios, findPriorYear } from "../../lib/engine";
import { OperatingMetrics } from "../../lib/shell/OperatingMetrics";
import { ChangeHistory } from "../../lib/shell/ChangeHistory";
import type { CovenantRow } from "../../lib/covenants";
import { setupChecklist } from "../../lib/shell/nav";
import { useShell } from "../../lib/shell/ShellData";
import { HEALTH_STYLE, summarise } from "../../lib/shell/summary";
import { makeDelta } from "../../lib/viz/delta";
import { StatTile } from "../../lib/viz/StatTile";
import { SANS, SERIF, T } from "../../lib/theme";
import { unitLabel } from "../../lib/units";

// A finding whose title already names its pages ("A credit rating was downgraded (p. 41)") is not given its page a second time.
const HAS_PAGE = /\(p\.\s?\d/;
import type { FinancialStatement } from "../../lib/types";
import { signInHref } from "../../lib/session";
import { TIMING_LABEL, figureSigns, findingTiming } from "../../lib/earlyWarning";
import { interestCover } from "../../lib/ratios";
import { EMPTY_POLICY, applyPolicy, signEnabled, type Policy } from "../../lib/ewsPolicy";

const card: React.CSSProperties = { background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "1.2rem 1.4rem" };
const eyebrow: React.CSSProperties = { fontSize: "0.8125rem", fontWeight: 500, color: T.inkSoft, margin: 0 };
const btn: React.CSSProperties = {
  display: "inline-block", fontFamily: "inherit", fontSize: "0.85rem", fontWeight: 500, padding: "0.5rem 1.1rem", border: `1px solid ${T.positive}`, borderRadius: 3,
  background: T.positive, color: T.background, textDecoration: "none", cursor: "pointer",
};
const btnGhost: React.CSSProperties = { ...btn, background: "transparent", color: T.ink };

const fmt = (v: number | null | undefined, digits = 0) =>
  v == null ? "—" : v.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const pct = (v: number | null | undefined) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);

export default function ProjectOverviewPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const router = useRouter();
  const du = useDisplayUnit();
  const { workspaces, userId, loading: shellLoading, signedIn } = useShell();
  const workspace = workspaces.find((w) => w.id === id) ?? null;
  const canWrite = !!workspace && workspace.owner_id === userId;

  const [statements, setStatements] = useState<FinancialStatement[]>([]);
  const [investigations, setInvestigations] = useState<{ workspace_id: string; status: string }[]>([]);
  const [covenants, setCovenants] = useState<CovenantRow[]>([]);
  const [filingFile, setFilingFile] = useState<File | null>(null);
  const [evidenceFor, setEvidenceFor] = useState<number | null>(null);
  const [decisions, setDecisions] = useState<Map<string, Decision>>(new Map());
  const [decisionsSetUp, setDecisionsSetUp] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [policy, setPolicy] = useState<Policy>(EMPTY_POLICY);
  // Same-sector peers' annual statements, for the context line beside interest cover (amendment (j): context only, it does not change the count).
  const [peerYears, setPeerYears] = useState<FinancialStatement[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (shellLoading) return;
    if (!signedIn) {
      router.push(signInHref());
      return;
    }
    if (!workspace) {
      setLoaded(true);
      return;
    }
    let cancelled = false;
    (async () => {
      const [s, i] = await Promise.all([
        supabase.from("sentinel_statements").select("*").eq("workspace_id", id).order("period_end_date", { ascending: false }),
        supabase.from("sentinel_investigations").select("workspace_id,status").eq("workspace_id", id),
      ]);
      if (cancelled) return;
      if (s.error) setError(s.error.message);
      setStatements((s.data ?? []) as FinancialStatement[]);
      setInvestigations((i.data ?? []) as { workspace_id: string; status: string }[]);
      // The covenants are a server-held table (closed to the browser) that only the owner can read; absent until its migration is run.
      try {
        const { data: sess } = await supabase.auth.getSession();
        const token = sess.session?.access_token;
        if (token && workspace.owner_id === userId) {
          const r = await fetch(`/api/sentinel/covenants?workspace_id=${id}`, { headers: { Authorization: `Bearer ${token}` } });
          if (r.ok && !cancelled) setCovenants(((await r.json()) as { covenants?: CovenantRow[] }).covenants ?? []);
        }
      } catch { /* the brief simply has no covenants */ }
      try {
        const { data: sess } = await supabase.auth.getSession();
        const token = sess.session?.access_token;
        if (token && workspace.owner_id === userId) {
          const r = await fetch(`/api/sentinel/decisions?workspace_id=${id}`, { headers: { Authorization: `Bearer ${token}` } });
          if (r.ok && !cancelled) {
            const out = (await r.json()) as { decisions?: Decision[]; set_up?: boolean };
            setDecisions(new Map((out.decisions ?? []).map((d) => [d.finding_key, d])));
            setDecisionsSetUp(out.set_up !== false);
          }
        }
      } catch { /* no decisions are shown */ }
      // The reader's own warning list (Warning list page): applies to every company they open, their own or a reference one.
      try {
        const { data: sess } = await supabase.auth.getSession();
        const token = sess.session?.access_token;
        if (token) {
          const r = await fetch("/api/sentinel/ews-policy", { headers: { Authorization: `Bearer ${token}` } });
          if (r.ok && !cancelled) setPolicy(((await r.json()) as { policy?: Policy }).policy ?? EMPTY_POLICY);
        }
      } catch { /* the template list is shown */ }
      try {
        const peers = workspaces.filter((w) => w.id !== id && w.sector === workspace.sector).map((w) => w.id).slice(0, 40);
        if (peers.length) {
          const { data } = await supabase.from("sentinel_statements").select("*").in("workspace_id", peers).eq("period_type", "FY");
          if (!cancelled) setPeerYears((data ?? []) as FinancialStatement[]);
        }
      } catch { /* no peer context is shown */ }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [shellLoading, signedIn, workspace?.id, id, router]); // eslint-disable-line react-hooks/exhaustive-deps

  const summary = useMemo(() => (workspace ? summarise(workspace, statements, investigations) : null), [workspace, statements, investigations]);
  const steps = useMemo(() => setupChecklist({ projectId: id, statements, investigations }), [id, statements, investigations]);

  if (shellLoading || !loaded) return <p style={{ color: T.inkSoft }}>Loading project...</p>;

  if (!workspace || !summary) {
    return (
      <div style={{ maxWidth: 560 }}>
        <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0 }}>Project not found</h1>
        <p style={{ fontSize: "0.9rem", color: T.inkSoft, lineHeight: 1.6, margin: "0.8rem 0 1.2rem 0" }}>
          This project does not exist, or it belongs to someone else. Open one of your own from the list.
        </p>
        <Link href="/sentinel/projects" style={btn}>All projects</Link>
      </div>
    );
  }

  const { latest, prior, health } = summary;
  let ratios: Record<string, number | null> | null = null;
  if (latest) {
    try {
      ratios = computeRatios(latest, prior ?? findPriorYear(latest, statements), workspace.sector);
    } catch {
      ratios = null; // a sector with no configuration: show the figures, not the ratios
    }
  }
  const own = (v: number | null | undefined) => (v == null ? null : du.fromCompany(v, workspace.currency_unit));
  const done = steps.filter((s) => s.done).length;
  const nextStep = steps.find((s) => !s.done) ?? null;
  const showSetup = canWrite && done < steps.length;
  const empty = statements.length === 0;
  const h = health ? HEALTH_STYLE[health.overall] : null;
  const annual = statements.filter((s) => s.period_type === "FY");
  const w = `?workspace=${id}`;

  // The company's own basis, oldest first: the shape of each figure over the years, for the sparklines.
  const sameBasis = latest ? annual.filter((st) => st.basis === latest.basis).sort((x, y) => x.period_end_date.localeCompare(y.period_end_date)) : [];
  const priorMargin = prior && prior.ebitda != null && prior.revenue_from_operations ? prior.ebitda / prior.revenue_from_operations : null;
  const vs = prior?.period_label;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap", marginBottom: "1.6rem" }}>
        <div>
          <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0 }}>{workspace.company_name}</h1>
          <p style={{ fontSize: "0.8rem", color: T.inkSoft, margin: "0.4rem 0 0 0" }}>
            {canWrite ? "Your project" : "Reference company, read-only"} - {sectorLabel(workspace.sector)}
            {workspace.industry ? ` - ${workspace.industry}` : ""} - reports in {unitLabel(workspace.currency_unit)} - compared {workspace.comparison_basis}
          </p>
        </div>
        {canWrite && (
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
            <Link href={`/sentinel/projects/${id}/import`} style={btn}>Import a file</Link>
            <Link href={`/sentinel/add-period${w}`} style={btnGhost}>Edit periods</Link>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" style={{ fontSize: "0.85rem", background: T.accentSoft, border: `1px solid ${T.rule}`, padding: "0.6rem 0.9rem", marginBottom: "1.2rem" }}>
          Could not load every figure: {error}
        </p>
      )}

      {empty && (
        <section aria-label="Start here" style={{ marginBottom: "1.8rem" }} data-testid="start-here">
          {canWrite ? (
            <>
              <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.25rem", margin: "0 0 0.3rem 0" }}>Start with the figures</h2>
              <p style={{ fontSize: "0.86rem", color: T.inkSoft, margin: "0 0 1rem 0", lineHeight: 1.55 }}>
                This project has no periods yet. Sentinel reads a text PDF, a CSV or an Excel file by rules (no AI) and shows the line each figure came from.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem" }}>
                <Link href={`/sentinel/projects/${id}/import`} style={{ ...card, textDecoration: "none", color: T.ink }}>
                  <p style={{ fontFamily: SERIF, fontSize: "1.1rem", fontWeight: 500, margin: 0 }}>Import a file</p>
                  <p style={{ fontSize: "0.82rem", color: T.inkSoft, margin: "0.4rem 0 0 0", lineHeight: 1.5 }}>
                    An annual report or results PDF, or a sheet with several years. Every period it finds is previewed before anything is saved.
                  </p>
                </Link>
                <Link href={`/sentinel/add-period${w}`} style={{ ...card, textDecoration: "none", color: T.ink }}>
                  <p style={{ fontFamily: SERIF, fontSize: "1.1rem", fontWeight: 500, margin: 0 }}>Type the figures</p>
                  <p style={{ fontSize: "0.82rem", color: T.inkSoft, margin: "0.4rem 0 0 0", lineHeight: 1.5 }}>
                    One period at a time, with the same checks. You can also fill the form from a file and correct it by hand.
                  </p>
                </Link>
              </div>
            </>
          ) : (
            <p style={{ fontSize: "0.9rem", color: T.inkSoft }}>This reference company has no periods on file.</p>
          )}
        </section>
      )}

      {!empty && latest && (() => {
        // The verdict first: the same sentence the credit read PDF, deck and CSV open with, so the page and the exports never disagree.
        const read = buildCreditRead(workspace, statements, covenants, new Date().toISOString().slice(0, 10));
        const tone = TONE[read.verdict.tone];
        const colour = BRAND[tone.colour];
        const top = read.read_first.slice(0, 3);
        return (
          <section aria-label="Verdict" data-testid="verdict-strip" data-tone={read.verdict.tone} style={{ ...card, marginBottom: "1.8rem", padding: 0, overflow: "hidden", borderTop: `3px solid ${T.accent}` }}>
            <div style={{ display: "flex", border: `1px solid ${T.rule}`, background: tone.wash }}>
              <div style={{ padding: "1.1rem 1.4rem", minWidth: 0, flex: 1 }}>
                <p style={{ ...eyebrow, margin: 0, display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
                  <span>Credit read{read.period_label ? `, ${read.period_label}` : ""}</span>
                  <span data-testid="verdict-status" style={{ color: colour, fontWeight: 700 }}>{tone.label}</span>
                </p>
                <p data-testid="verdict-headline" style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.45rem", lineHeight: 1.3, margin: "0.45rem 0 0 0", color: T.ink }}>{read.verdict.headline}</p>
                <ul aria-label="Counts" style={{ listStyle: "none", margin: "0.8rem 0 0 0", padding: 0, display: "flex", flexWrap: "wrap", gap: "0.35rem 1.4rem" }}>
                  {verdictChips(read).map((c) => (
                    <li key={c.key} data-testid="verdict-chip" data-key={c.key} style={{ fontSize: "0.875rem", fontWeight: 600, color: BRAND[c.colour] }}>{c.text}</li>
                  ))}
                </ul>
              </div>
            </div>
            {top.length > 0 && (
              <ol aria-label="Read first" style={{ listStyle: "none", margin: 0, padding: "0.3rem 1.4rem 0.2rem 1.4rem" }}>
                {top.map((i) => (
                  <li key={i.rank} data-testid="verdict-item" style={{ display: "flex", gap: "0.8rem", alignItems: "baseline", padding: "0.55rem 0", borderTop: i.rank === top[0].rank ? "none" : `1px solid ${T.rule}` }}>
                    <span aria-hidden="true" style={{ fontFamily: SERIF, fontSize: "1.2rem", color: T.gold, minWidth: "1.1rem" }}>{i.rank}</span>
                    <span style={{ fontSize: "0.86rem", lineHeight: 1.45, minWidth: 0 }}>
                      <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: i.severity === "high" ? T.oxblood : T.ochre, marginRight: "0.5rem" }}>{i.severity === "high" ? "High" : "Medium"}</span>
                      {i.title}
                      {!HAS_PAGE.test(i.title) && <span style={{ color: T.inkSoft }}>{i.page != null ? ` (p.${i.page})` : " (from the statements)"}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <div style={{ display: "flex", gap: "1.2rem", flexWrap: "wrap", alignItems: "center", padding: "0.75rem 1.4rem", borderTop: `1px solid ${T.rule}`, fontSize: "0.82rem" }}>
              {read.read_first.length > 0 && <a href="#read-first" style={{ color: T.accent, fontWeight: 600 }}>See every finding to read first, with the evidence</a>}
              <Link href={`/sentinel/export${w}`} data-testid="verdict-export" style={{ color: T.accent, fontWeight: 600 }}>Download the credit read</Link>
              <span style={{ color: T.inkSoft, fontSize: "0.74rem" }}>Read by rules from the filed report, no AI.</span>
            </div>
          </section>
        );
      })()}

      {!empty && (
        <section aria-label="Key figures" style={{ marginBottom: "1.8rem" }}>
          <p style={{ ...eyebrow, marginBottom: "0.6rem" }}>
            {latest ? `${latest.period_label} (${latest.basis}) - ${du.ownLabel(workspace.currency_unit)}` : "No annual statement yet"}
          </p>
          {latest ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", borderTop: `1px solid ${T.ink}`, borderBottom: `1px solid ${T.rule}` }}>
              <StatTile ledger index={0} label="Revenue" value={fmt(own(latest.revenue_from_operations))} delta={makeDelta("amount", "higher", latest.revenue_from_operations, prior?.revenue_from_operations ?? null, vs)} spark={sameBasis.map((st) => own(st.revenue_from_operations))} sparkTitle="Revenue across the years on file" />
              <StatTile ledger index={1} label="Profit after tax" value={fmt(own(latest.profit_after_tax))} note={ratios?.["pat_margin"] != null ? `${pct(ratios["pat_margin"])} of revenue` : null} delta={makeDelta("amount", "higher", latest.profit_after_tax, prior?.profit_after_tax ?? null, vs)} spark={sameBasis.map((st) => own(st.profit_after_tax))} sparkTitle="Profit after tax across the years on file" />
              {workspace.sector === "nbfc" ? (() => {
                // A lender's interest cost is its cost of goods, so EBITDA margin says little; return on equity is the figure a lender is read by.
                const roe = (st: FinancialStatement | null | undefined) => (st && st.profit_after_tax != null && st.total_equity ? st.profit_after_tax / st.total_equity : null);
                return <StatTile ledger index={2} label="Return on equity" value={pct(roe(latest))} delta={makeDelta("percent", "higher", roe(latest), roe(prior), vs)} spark={sameBasis.map((st) => roe(st))} sparkTitle="Return on equity (profit after tax over closing equity) across the years on file" />;
              })() : (
                <StatTile ledger index={2} label="EBITDA margin" value={pct(ratios?.["ebitda_margin"])} delta={makeDelta("percent", "higher", ratios?.["ebitda_margin"] ?? null, priorMargin, vs)} spark={sameBasis.map((st) => (st.ebitda != null && st.revenue_from_operations ? st.ebitda / st.revenue_from_operations : null))} sparkTitle="EBITDA margin across the years on file" />
              )}
              <StatTile ledger index={3} label="Figures score" value={h ? h.label : "No data"} note={h ? `The figures alone, ${health!.categories.filter((c) => c.status !== "no_data").length} of ${health!.categories.length} checks have data; findings are in the verdict` : null} />
            </div>
          ) : (
            <p style={{ fontSize: "0.86rem", color: T.inkSoft }}>
              Only quarterly figures are on file. The KPIs, health score and peer comparison are built from annual statements.
            </p>
          )}
        </section>
      )}

      {showSetup && (
        <section aria-label="Setup" style={{ ...card, marginBottom: "1.8rem" }} data-testid="setup-checklist">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "1rem", flexWrap: "wrap" }}>
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: 0 }}>Set up this project</h2>
            <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: 0 }} role="status">{done} of {steps.length} done</p>
          </div>
          <div
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={done}
            style={{ height: 4, background: T.rule, borderRadius: 2, margin: "0.7rem 0 0.4rem 0", overflow: "hidden" }}
          >
            <div style={{ width: `${(done / steps.length) * 100}%`, height: "100%", background: T.progress }} />
          </div>
          <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {steps.map((s) => (
              <li key={s.id} style={{ display: "flex", gap: "0.8rem", padding: "0.7rem 0", borderTop: `1px solid ${T.rule}`, alignItems: "flex-start" }}>
                <span
                  aria-hidden="true"
                  style={{ width: 18, height: 18, flexShrink: 0, marginTop: 2, borderRadius: "50%", border: `1.5px solid ${s.done ? T.accent : T.rule}`, background: s.done ? T.accent : "transparent", color: T.card, fontSize: "0.7rem", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  {s.done ? "✓" : ""}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: "0.9rem", fontWeight: 600, color: s.done ? T.inkSoft : T.ink }}>
                    {s.title}
                    <span style={{ position: "absolute", left: -9999 }}>{s.done ? " - done" : " - to do"}</span>
                  </p>
                  {!s.done && <p style={{ margin: "0.2rem 0 0 0", fontSize: "0.8rem", color: T.inkSoft, lineHeight: 1.5 }}>{s.detail}</p>}
                </div>
                {!s.done && s.href && s.cta && (
                  <Link href={s.href} style={s === nextStep ? { ...btn, padding: "0.35rem 0.9rem", fontSize: "0.8rem" } : { ...btnGhost, padding: "0.35rem 0.9rem", fontSize: "0.8rem" }}>
                    {s.cta}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {health && health.categories.length > 0 && (
        <section aria-label="Health checks" style={{ marginBottom: "1.8rem" }}>
          <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Health checks</h2>
          {(() => {
            // One list that raises only the problems; the healthy checks and the ones without data are a line each.
            const problems = health.categories.filter((c) => c.status === "watch" || c.status === "concern" || c.status === "critical");
            const fine = health.categories.filter((c) => c.status === "healthy");
            const noData = health.categories.filter((c) => c.status === "no_data");
            return (
              <div style={{ ...card, padding: "0.4rem 1.1rem" }}>
                {problems.length === 0 ? (
                  <p style={{ margin: "0.6rem 0", fontSize: "0.95rem", fontWeight: 600 }}>No check raises a problem.</p>
                ) : (
                  <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                    {problems.map((c) => {
                      const st = HEALTH_STYLE[c.status];
                      return (
                        <li key={c.key} style={{ display: "flex", gap: "1rem", alignItems: "baseline", padding: "0.65rem 0", borderBottom: `1px solid ${T.rule}` }}>
                          <span style={{ minWidth: 76, color: st.color, fontWeight: 700, fontSize: "0.85rem" }}>{st.label}</span>
                          <span style={{ fontSize: "0.95rem", lineHeight: 1.5 }}><strong style={{ fontWeight: 600 }}>{c.label}:</strong> {c.detail ?? ""}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {fine.length > 0 && <p style={{ margin: "0.6rem 0", fontSize: "0.85rem", color: T.inkSoft, lineHeight: 1.5 }}>Healthy: {fine.map((c) => c.label).join(", ")}.</p>}
                {noData.length > 0 && <p style={{ margin: "0.6rem 0", fontSize: "0.85rem", color: T.inkSoft, lineHeight: 1.5 }}>No figures yet for {noData.map((c) => c.label).join(", ")}.</p>}
              </div>
            );
          })()}
        </section>
      )}

      {!empty && workspace.owner_id === userId && (() => {
        const brief = buildReadingBrief(workspace, statements, covenants);
        const steps = creditFileSteps({ workspaceId: workspace.id, statements, findings: { listed: brief?.items.length ?? 0, decided: (brief?.items ?? []).filter((i) => decisions.has(decisionKey(i))).length }, covenants: covenants.length });
        const mark = { done: "Done", partial: "In progress", todo: "To do" } as const;
        return (
          <section aria-label="Credit file" data-testid="credit-file" style={{ marginBottom: "1.8rem" }}>
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Credit file</h2>
            <ol style={{ ...card, listStyle: "none", margin: 0, padding: "0.5rem 1.1rem", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "0.2rem 1rem" }}>
              {steps.map((st, n) => (
                <li key={st.id} data-testid="credit-step" data-state={st.state} style={{ padding: "0.5rem 0" }}>
                  <div style={{ fontSize: "0.8125rem", color: st.state === "done" ? T.green : T.inkSoft, fontWeight: 600 }}>{n + 1}. {mark[st.state]}</div>
                  <Link href={st.href} style={{ color: T.accent, fontWeight: 600, fontSize: "0.88rem" }}>{st.label}</Link>
                  <div style={{ fontSize: "0.76rem", color: T.inkSoft, lineHeight: 1.45 }}>{st.detail}</div>
                </li>
              ))}
            </ol>
          </section>
        );
      })()}

      {!empty && (() => {
        // Where to start: the findings below, in one order, with the reason for each place and what was not read.
        const brief = buildReadingBrief(workspace, statements, covenants);
        if (!brief) return null;
        return (
          <section aria-label="Read first" id="read-first" style={{ marginBottom: "1.8rem", scrollMarginTop: "1rem" }} data-testid="reading-brief">
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Read first{brief.period_label ? `, ${brief.period_label}` : ""}</h2>
            <div style={{ ...card, padding: "0.9rem 1.1rem", borderTop: `2px solid ${T.accent}` }}>
              <p style={{ margin: 0, fontSize: "0.95rem", lineHeight: 1.6, fontWeight: 600 }} data-testid="reading-brief-headline">{brief.headline}</p>
              <p style={{ margin: "0.3rem 0 0 0", fontSize: "0.76rem", color: T.inkSoft, lineHeight: 1.5 }} data-testid="concern-points">{concernLine(brief.concern_points)}</p>
              {brief.items.length > 0 && (
                <ol style={{ listStyle: "none", margin: "0.4rem 0 0 0", padding: 0 }}>
                  {brief.items.map((i) => (
                    <li key={i.rank} data-testid="brief-item" style={{ display: "flex", gap: "0.9rem", padding: "0.7rem 0", borderTop: `1px solid ${T.rule}` }}>
                      <span aria-hidden="true" style={{ fontFamily: SERIF, fontSize: "1.5rem", lineHeight: 1, color: T.gold, minWidth: "1.4rem" }}>{i.rank}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: "0.9rem", lineHeight: 1.45 }}>
                          {i.title}
                          {i.page != null ? <span style={{ color: T.inkSoft, fontWeight: 400 }}> (p.{i.page})</span> : <span style={{ color: T.inkSoft, fontWeight: 400 }}> (computed from the statements, no page)</span>}
                        </div>
                        <div style={{ fontSize: "0.78rem", color: T.inkSoft, marginTop: 3 }}>Why here: {i.reasons.join("; ")}.</div>
                        <div style={{ fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55, marginTop: 3 }}>{i.detail}</div>
                        {i.page != null && (
                          <div style={{ marginTop: "0.45rem" }}>
                            <button type="button" data-testid="evidence-open" aria-expanded={evidenceFor === i.rank} onClick={() => setEvidenceFor(evidenceFor === i.rank ? null : i.rank)} style={{ fontFamily: SANS, fontSize: "0.74rem", padding: "0.2rem 0.6rem", border: `1px solid ${T.rule}`, borderRadius: 3, background: T.background, color: T.accent, cursor: "pointer" }}>
                              {evidenceFor === i.rank ? "Hide the page" : `Show PDF page ${i.page}`}
                            </button>
                            {evidenceFor === i.rank && (
                              <div>
                                {!filingFile && (
                                  <label style={{ display: "block", fontSize: "0.78rem", color: T.inkSoft, margin: "0.4rem 0 0 0" }}>
                                    Open the annual report PDF from your computer. It is read in this tab only; Sentinel does not upload or keep it.{" "}
                                    <input type="file" accept="application/pdf,.pdf" data-testid="evidence-file" aria-label="Annual report PDF" onChange={(e) => setFilingFile(e.target.files?.[0] ?? null)} />
                                  </label>
                                )}
                                {filingFile && <p style={{ fontSize: "0.74rem", color: T.inkSoft, margin: "0.3rem 0 0 0" }}>{filingFile.name} <button type="button" onClick={() => setFilingFile(null)} style={{ fontFamily: SANS, fontSize: "0.72rem", border: "none", background: "none", color: T.accent, cursor: "pointer", textDecoration: "underline" }}>use another file</button></p>}
                                <EvidenceViewer file={filingFile} page={i.page} title={i.title} detail={i.detail} />
                              </div>
                            )}
                          </div>
                        )}
                        {workspace.owner_id === userId && (
                          <FindingDecision
                            workspaceId={workspace.id}
                            item={i}
                            current={decisions.get(decisionKey(i))}
                            setUp={decisionsSetUp}
                            onChange={(d, key) => setDecisions((m) => { const n = new Map(m); if (d) n.set(key, d); else n.delete(key); return n; })}
                          />
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {brief.more > 0 && <p style={{ margin: "0.5rem 0 0 0", fontSize: "0.8rem", color: T.inkSoft }}>{brief.more} more at medium or high are in the cards below.</p>}
              {brief.not_read.length > 0 && (
                <div style={{ marginTop: "0.7rem", paddingTop: "0.6rem", borderTop: `1px solid ${T.rule}` }} data-testid="brief-not-read">
                  <div style={{ fontSize: "0.8125rem", color: T.inkSoft, fontWeight: 600 }}>Not read (not the same as clean)</div>
                  <ul style={{ margin: "0.3rem 0 0 0", paddingLeft: "1.1rem", fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55 }}>{brief.not_read.map((t, k) => <li key={k}>{t}</li>)}</ul>
                </div>
              )}
              <p style={{ margin: "0.7rem 0 0 0", fontSize: "0.76rem", color: T.inkSoft, lineHeight: 1.5 }}>{BRIEF_CAVEAT} Order: 3 points for high, 1 for medium, 2 more if new this year, 1 more if worse than last year.</p>
            </div>
          </section>
        );
      })()}

      {!empty && (() => {
        // What the auditor's report said, for the latest audited year that has it on file.
        const audited = [...annual].filter((s) => parseChecks(s.annual_report_checks)).sort((x, y) => y.period_end_date.localeCompare(x.period_end_date))[0];
        const checks = audited ? parseChecks(audited.annual_report_checks) : null;
        if (!audited || !checks) return null;
        const notable = checks.findings.filter((f) => f.severity !== "info");
        const leads = checks.findings.filter((f) => f.id === "contingent");
        return (
          <section aria-label="Auditor's report" style={{ marginBottom: "1.8rem" }} data-testid="auditor-report">
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Auditor&apos;s report, {audited.period_label}</h2>
            <div style={{ ...card, padding: "0.9rem 1.1rem" }}>
              <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.6 }}>
                Opinion: <strong>{checks.opinion === "unknown" ? "could not be classified" : checks.opinion}</strong>.{" "}
                {notable.length === 0 ? "No qualification, emphasis-of-matter or going-concern paragraph was found." : `${notable.length} paragraph${notable.length === 1 ? "" : "s"} worth reading:`}
              </p>
              {notable.map((f, i) => (
                <div key={i} style={{ marginTop: "0.7rem", paddingTop: "0.6rem", borderTop: `1px solid ${T.rule}` }}>
                  <div style={{ fontWeight: 600, fontSize: "0.88rem", color: f.severity === "high" ? T.oxblood : T.ink }}>{f.title}{f.page && !HAS_PAGE.test(f.title) ? ` (p.${f.page})` : ""}</div>
                  <div style={{ fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55, marginTop: 2 }}>{f.detail}</div>
                </div>
              ))}
              {leads.length > 0 && (
                <div style={{ marginTop: "0.7rem", paddingTop: "0.6rem", borderTop: `1px solid ${T.rule}` }}>
                  <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>Contingent liabilities stated with an amount</div>
                  <ul style={{ margin: "0.3rem 0 0 0", paddingLeft: "1.1rem", fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55 }}>{leads.map((f, i) => <li key={i}>{f.detail}{f.page ? ` (p.${f.page})` : ""}</li>)}</ul>
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {!empty && (() => {
        // What the notes to the annual report say, for the latest audited year that has them on file. Every line carries the page it came from.
        const withNotes = [...annual].filter((s) => parseNotes(s.annual_report_notes)).sort((x, y) => y.period_end_date.localeCompare(x.period_end_date))[0];
        const notes = withNotes ? parseNotes(withNotes.annual_report_notes) : null;
        if (!withNotes || !notes) return null;
        const shown = notes.findings.filter((f) => f.severity !== "info");
        const info = notes.findings.filter((f) => f.severity === "info");
        const notRead = NOTE_KINDS.filter((k) => notes.read[k] === 0);
        const chip = (sev: string) => ({ fontSize: "0.8125rem", fontWeight: 700, padding: "0.1rem 0.45rem", borderRadius: 2, marginRight: 8, color: sev === "high" ? T.oxblood : sev === "medium" ? T.ochre : T.inkSoft, background: sev === "high" ? "rgba(140,30,30,0.12)" : sev === "medium" ? "rgba(176,110,0,0.14)" : "rgba(0,0,0,0.06)" });
        return (
          <section aria-label="Notes to the accounts" style={{ marginBottom: "1.8rem" }} data-testid="annual-notes">
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Read from the notes, {withNotes.period_label}</h2>
            <div style={{ ...card, padding: "0.9rem 1.1rem" }}>
              <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.6 }}>
                {shown.length === 0 ? "Nothing in the notes read crossed a threshold." : `${shown.length} finding${shown.length === 1 ? "" : "s"} worth reading, each with its page.`}{" "}
                <span style={{ color: T.inkSoft }}>Read: {NOTE_KINDS.filter((k) => notes.read[k] > 0).map((k) => NOTE_LABEL[k].toLowerCase()).join(", ") || "none"}.</span>
              </p>
              {shown.map((f, i) => (
                <div key={i} style={{ marginTop: "0.7rem", paddingTop: "0.6rem", borderTop: `1px solid ${T.rule}` }} data-testid="note-finding">
                  <div style={{ fontWeight: 600, fontSize: "0.88rem" }}><span style={chip(f.severity)}>{f.severity}</span>{f.title} <span style={{ color: T.inkSoft, fontWeight: 400 }}>({NOTE_LABEL[f.note].toLowerCase()}, p.{f.page})</span> <span data-testid="finding-timing" data-timing={findingTiming(f.id)} style={{ fontSize: "0.72rem", fontWeight: 600, whiteSpace: "nowrap", color: findingTiming(f.id) === "early" ? T.accent : T.inkSoft, border: `1px solid ${T.rule}`, borderRadius: 2, padding: "0.05rem 0.35rem" }}>{TIMING_LABEL[findingTiming(f.id)]}</span></div>
                  <div style={{ fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55, marginTop: 2 }}>{f.detail}</div>
                </div>
              ))}
              {info.length > 0 && (
                <details style={{ marginTop: "0.8rem" }}>
                  <summary style={{ cursor: "pointer", fontSize: "0.84rem", color: T.accent }}>{info.length} more for information</summary>
                  <ul style={{ margin: "0.4rem 0 0 0", paddingLeft: "1.1rem", fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55 }}>{info.map((f, i) => <li key={i}>{f.title} (p.{f.page})</li>)}</ul>
                </details>
              )}
              {notRead.length > 0 && (
                <p style={{ margin: "0.8rem 0 0 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.5 }} data-testid="notes-not-read">
                  Not read from this report (its layout was not recognised, which is not the same as nothing to report): {notRead.map((k) => NOTE_LABEL[k].toLowerCase()).join(", ")}.
                </p>
              )}
              <p style={{ margin: "0.6rem 0 0 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.5 }} data-testid="notes-accuracy">
                {nothingMeasured()
                  ? "How accurate are these readings? Not yet measured by anyone outside the project. The checks so far are the author's own; an outside review is set up and has not been done."
                  : NOTE_KINDS.map((k) => `${NOTE_LABEL[k]}: ${precisionLine(k)}`).join(" ")}
              </p>
            </div>
          </section>
        );
      })()}

      {!empty && annual.length > 0 && (() => {
        // Signs read from the statements, the latest audited year against the one before (lib/earlyWarning.ts). Not for a lender, whose cash flow and
        // leverage mean something else. The back-test result is stated beside them, because on its own one sign flags too many healthy companies.
        if (workspace.sector === "nbfc") return null;
        const latest = [...annual].filter((s) => s.basis === workspace.comparison_basis).sort((x, y) => y.period_end_date.localeCompare(x.period_end_date))[0]
          ?? [...annual].sort((x, y) => y.period_end_date.localeCompare(x.period_end_date))[0];
        if (!latest) return null;
        const own = new Map(policy.rows.map((r) => [r.item_id, r]));
        // Amendment (j): the parent's own figures for the same year, when the signs are read from the group's, and receivables against the sales run rate.
        const saCur = latest.basis === "consolidated" ? statements.find((x) => x.basis === "standalone" && x.period_type === "FY" && x.period_end_date === latest.period_end_date) : undefined;
        const parent = saCur ? { cur: saCur, prior: findPriorYear(saCur, statements) } : null;
        // Peers in the sector that year: each peer's own basis for that year end, one figure per company.
        const peerCovers = [...new Map(peerYears.filter((x) => x.period_end_date === latest.period_end_date).sort((a, b) => (a.basis === b.basis ? 0 : a.basis === "consolidated" ? 1 : -1)).map((x) => [x.workspace_id, x])).values()]
          .map((x) => interestCover(x)).filter((v): v is number => v != null).sort((a, b) => a - b);
        const peerMedian = peerCovers.length >= 2 ? peerCovers[Math.floor((peerCovers.length - 1) / 2)] : null;
        const signs = figureSigns(latest, findPriorYear(latest, statements), false, { parent, growthAdjusted: true }).filter((g) => signEnabled(policy, g.id))
          // Early-v3's weight: one bad year of interest cover, or a sign the parent is clear of, counts as medium (lib/earlyWarning.ts earlyVerdictV3).
          .map((g) => ({ ...g, severity: g.group_only || (g.id === "fig_interest_cover" && !g.twice) ? ("medium" as const) : g.severity }))
          .map((g) => ({ ...g, title: own.get(g.id)?.wording ?? g.title, severity: own.get(g.id)?.severity ?? g.severity }));
        return (
          <section aria-label="Early signs in the figures" style={{ marginBottom: "1.8rem" }} data-testid="figure-signs">
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Early signs in the figures, {latest.period_label} {latest.basis}</h2>
            <div style={{ ...card, padding: "0.9rem 1.1rem" }}>
              <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.6 }}>
                {signs.length === 0 ? "None of the figure signs on your list is raised for this year, where the figures are there to check." : `${signs.length} sign${signs.length === 1 ? "" : "s"} in the statements, before anything the report admits.`}
              </p>
              {signs.map((g) => (
                <div key={g.id} style={{ marginTop: "0.7rem", paddingTop: "0.6rem", borderTop: `1px solid ${T.rule}` }} data-testid="figure-sign" data-id={g.id}>
                  <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{g.title} <span style={{ color: T.inkSoft, fontWeight: 400 }}>({g.severity}, computed from the statements)</span></div>
                  <div style={{ fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55, marginTop: 2 }}>{g.detail}</div>
                  {g.id === "fig_interest_cover" && peerMedian != null && (
                    <div data-testid="peer-cover" style={{ fontSize: "0.8rem", color: T.inkSoft, lineHeight: 1.55, marginTop: 2 }}>
                      Peers in this sector that year: median interest cover {peerMedian.toFixed(2)} across {peerCovers.length} companies on file.{peerMedian < 1.5 ? " Much of the sector was stretched; read this company against them, not alone." : ""}
                    </div>
                  )}
                </div>
              ))}
              <p style={{ margin: "0.8rem 0 0 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.5 }}>
                In the back-test on 37 reports, these signs with the early note findings caught 10 of 17 failures before anything was admitted. They also flagged 4 of 16 healthy companies under rules written down before the run, and 2 of 16 after one more fix; both were measured on the companies the fixes were found on. Read a sign with the years around it.
              </p>
            </div>
          </section>
        );
      })()}

      {!empty && annual.length > 0 && (() => {
        // A lender's early-warning checklist against what Sentinel has read of the latest annual report: hit, clear, not read, or not readable from filings.
        const built = buildEws(workspace, statements);
        const applied = applyPolicy(built, policy);
        const ews = { ...built, items: applied.items, summary: applied.summary };
        const color: Record<EwsStatus, { bg: string; fg: string }> = {
          // Blue and orange, never green and red (docs/sentinel-viz.md); the word in the chip carries the meaning as well.
          hit: { bg: VIZ.unfavorableWash, fg: VIZ.unfavorableText },
          clear: { bg: VIZ.favorableWash, fg: VIZ.favorableText },
          not_read: { bg: "rgba(122,82,0,0.13)", fg: T.ochre },
          not_readable: { bg: "rgba(0,0,0,0.06)", fg: T.inkSoft },
        };
        const chip = (st: EwsStatus) => ({ display: "inline-block", minWidth: 74, textAlign: "center" as const, fontSize: "0.8125rem", fontWeight: 700, padding: "0.12rem 0.45rem", borderRadius: 2, marginRight: 10, background: color[st].bg, color: color[st].fg });
        const group = (g: "rbi_list" | "also_read") => ews.items.filter((i) => i.group === g);
        const row = (i: (typeof ews.items)[number]) => (
          <div key={i.id} style={{ padding: "0.65rem 0", borderTop: `1px solid ${T.rule}` }} data-testid="ews-item" data-status={i.status} data-id={i.id}>
            <div style={{ fontSize: "0.88rem", fontWeight: 600, lineHeight: 1.45 }}><span style={chip(i.status)}>{i.status === "not_readable" ? "Not readable" : STATUS_LABEL[i.status]}</span>{i.wording}{i.severity ? <span style={{ color: T.inkSoft, fontWeight: 400 }}> ({i.severity})</span> : null}</div>
            <div style={{ fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55, margin: "0.2rem 0 0 0" }}>{i.reason}</div>
            {i.evidence.map((e, k) => <div key={k} style={{ fontSize: "0.82rem", lineHeight: 1.55, margin: "0.25rem 0 0 0.9rem", borderLeft: `2px solid ${T.rule}`, paddingLeft: "0.6rem" }}>{e.text}{e.page != null ? <span style={{ color: T.inkSoft }}> (p.{e.page})</span> : null}</div>)}
            <details style={{ marginTop: "0.3rem" }}>
              <summary style={{ cursor: "pointer", fontSize: "0.76rem", color: T.accent }}>How this is tested, and what it cannot see</summary>
              <p style={{ margin: "0.3rem 0 0 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.55 }}><b>Test:</b> {i.how}<br /><b>Cannot see:</b> {i.limit}</p>
            </details>
          </div>
        );
        return (
          <section aria-label="Early warning signals" style={{ marginBottom: "1.8rem" }} data-testid="ews">
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Early warning signals{ews.period_label ? `, ${ews.period_label}` : ""}</h2>
            <div style={{ ...card, padding: "0.9rem 1.1rem" }}>
              <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.6 }} data-testid="ews-summary">
                {ews.summary.hit} hit, {ews.summary.clear} clear, {ews.summary.not_read} not read, {ews.summary.not_readable} not readable from filings.{" "}
                <span style={{ color: T.inkSoft }}>&quot;Clear&quot; means the note or figures were read and the signal was absent; &quot;not read&quot; is not clear.</span>
              </p>
              <p style={{ margin: "0.5rem 0 0.2rem 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.5 }} data-testid="ews-source">{EWS_SOURCE_NOTE}</p>
              <p style={{ margin: "0.3rem 0 0.2rem 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.5 }} data-testid="ews-policy">
                {policy.approved_by || policy.rows.length ? `Your warning list${policy.approved_by ? `, approved by ${policy.approved_by}` : ""}${policy.approved_on ? ` on ${policy.approved_on}` : ""}.` : "The template list as shipped."}
                {applied.hidden ? ` ${applied.hidden} indicator${applied.hidden === 1 ? " is" : "s are"} switched off and hidden.` : ""}{" "}
                <Link href="/sentinel/warning-list" style={{ color: T.accent }}>Change the list</Link>
              </p>
              <h3 style={{ fontSize: "0.8125rem", color: T.inkSoft, fontWeight: 600, margin: "0.9rem 0 0.1rem 0" }}>From RBI&rsquo;s 2016 illustrative list (since withdrawn)</h3>
              {group("rbi_list").map(row)}
              <h3 style={{ fontSize: "0.8125rem", color: T.inkSoft, fontWeight: 600, margin: "1rem 0 0.1rem 0" }}>Also read from the filing (Sentinel&apos;s own, not on that list)</h3>
              {group("also_read").map(row)}
            </div>
          </section>
        );
      })()}

      {!empty && annual.length > 0 && (() => {
        // The notes of the latest annual year against the year before: new, changed, resolved, and what could not be compared because a note was not read.
        const result = buildNotesChange(workspace, statements);
        if (!result) return null;
        if (!result.comparable) {
          return (
            <section aria-label="Change since last year" style={{ marginBottom: "1.8rem" }} data-testid="notes-change-none">
              <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>What changed since last year</h2>
              <div style={{ ...card, padding: "0.9rem 1.1rem", fontSize: "0.88rem", color: T.inkSoft, lineHeight: 1.6 }}>{result.reason}</div>
            </section>
          );
        }
        const c = result.change;
        const label: Record<ChangeStatus, { text: string; bg: string; fg: string }> = {
          new: { text: "New", bg: VIZ.unfavorableWash, fg: VIZ.unfavorableText },
          changed: { text: "Changed", bg: "rgba(164,74,30,0.14)", fg: T.concern },
          resolved: { text: "Resolved", bg: VIZ.favorableWash, fg: VIZ.favorableText },
          prior_unread: { text: "Cannot compare", bg: "rgba(0,0,0,0.06)", fg: T.inkSoft },
          now_unread: { text: "Cannot compare", bg: "rgba(0,0,0,0.06)", fg: T.inkSoft },
        };
        const chip = (st: ChangeStatus) => ({ display: "inline-block", minWidth: 96, textAlign: "center" as const, fontSize: "0.8125rem", fontWeight: 700, padding: "0.12rem 0.45rem", borderRadius: 2, marginRight: 10, background: label[st].bg, color: label[st].fg });
        const note = (st: ChangeStatus) => st === "prior_unread" ? `This note was not read in ${c.prior_label}, so it cannot be called new.` : st === "now_unread" ? `This note was not read in ${c.current_label}, so it cannot be called resolved.` : null;
        const oneYearOnly = c.coverage.filter((x) => x.read_prior !== x.read_current);
        const nothing = c.items.length === 0 && c.clauses.length === 0 && !c.opinion;
        return (
          <section aria-label="Change since last year" style={{ marginBottom: "1.8rem" }} data-testid="notes-change">
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>What changed since {c.prior_label}</h2>
            <div style={{ ...card, padding: "0.9rem 1.1rem" }}>
              <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.6 }} data-testid="notes-change-summary">
                {nothing ? `Nothing at medium or high changed between ${c.prior_label} and ${c.current_label}${c.unchanged ? ` (${c.unchanged} finding${c.unchanged === 1 ? "" : "s"} carried over unchanged)` : ""}.` : `${c.summary.new} new, ${c.summary.changed} changed, ${c.summary.resolved} resolved${c.summary.prior_unread + c.summary.now_unread ? `, ${c.summary.prior_unread + c.summary.now_unread} that cannot be compared` : ""}; ${c.unchanged} carried over unchanged.`}{" "}
                <span style={{ color: T.inkSoft }}>Only medium and high findings are compared. &quot;Resolved&quot; means the note was read this year and the problem is not there; it is never claimed for a note that was not read.</span>
              </p>
              {c.opinion && <p style={{ margin: "0.7rem 0 0 0", fontSize: "0.88rem", fontWeight: 600 }} data-testid="notes-change-opinion">The auditor&apos;s opinion moved from {c.opinion.from} to {c.opinion.to}.</p>}
              {c.items.map((i, k) => (
                <div key={k} style={{ marginTop: "0.7rem", paddingTop: "0.6rem", borderTop: `1px solid ${T.rule}` }} data-testid="change-item" data-status={i.status}>
                  <div style={{ fontWeight: 600, fontSize: "0.88rem", lineHeight: 1.45 }}><span style={chip(i.status)}>{label[i.status].text}</span>{i.title}{i.escalated ? <span style={{ color: T.oxblood, marginLeft: 8, fontSize: "0.8125rem" }}>escalated</span> : null}</div>
                  <div style={{ fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55, marginTop: 2 }}>
                    {i.where}{i.page != null ? `, p.${i.page}` : ""}
                    {i.status === "changed" && i.figure ? `. ${i.figure.from} in ${c.prior_label} to ${i.figure.to} in ${c.current_label}${i.prior_page != null ? ` (p.${i.prior_page} last year)` : ""}` : ""}
                    {i.status === "changed" && i.prior_severity && i.prior_severity !== i.severity ? `. Severity ${i.prior_severity} to ${i.severity}` : ""}
                    {i.status === "resolved" ? `. In ${c.prior_label} on p.${i.prior_page}; not in ${c.current_label}` : ""}
                    {note(i.status) ? `. ${note(i.status)}` : ""}
                  </div>
                </div>
              ))}
              {c.clauses.length > 0 && (
                <div style={{ marginTop: "0.9rem", paddingTop: "0.6rem", borderTop: `1px solid ${T.rule}` }} data-testid="notes-change-clauses">
                  <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>CARO clauses that changed</div>
                  <ul style={{ margin: "0.3rem 0 0 0", paddingLeft: "1.1rem", fontSize: "0.82rem", color: T.inkSoft, lineHeight: 1.55 }}>
                    {c.clauses.map((x, k) => <li key={k}>Clause {x.clause.startsWith("16:") ? `(${x.clause.slice(3)}) of CARO 2016` : `(${x.clause})`}{x.scope !== "unknown" ? ` (${x.scope})` : ""}: {x.kind === "newly_read" ? `newly read this year, ${x.to}` : x.kind === "no_longer_read" ? `${x.from} in ${c.prior_label}, not found in ${c.current_label}` : `${x.from} to ${x.to}`}{x.page != null ? ` (p.${x.page})` : ""}</li>)}
                  </ul>
                </div>
              )}
              {!c.clauses_compared && <p style={{ margin: "0.8rem 0 0 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.5 }} data-testid="notes-change-no-clauses">CARO clauses could not be compared clause by clause: one of the two years was stored before those results were kept. Import it again to compare.</p>}
              {oneYearOnly.length > 0 && <p style={{ margin: "0.6rem 0 0 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.5 }} data-testid="notes-change-coverage">Read in only one of the two years: {oneYearOnly.map((x) => `${x.label.toLowerCase()} (${x.read_current ? `not read in ${c.prior_label}` : `not read in ${c.current_label}`})`).join("; ")}.</p>}
            </div>
          </section>
        );
      })()}

      {!empty && annual.length > 2 && (() => { const t = buildNotesTimeline(workspace, statements); return t ? <NotesTimeline timeline={t} /> : null; })()}

      {!empty && annual.length > 0 && (() => { const g = buildPartyGraph(workspace, statements); return g ? <PartyGraph key={workspace.id} graph={g} workspace={workspace} workspaces={workspaces} /> : null; })()}

      {!empty && (
        <section aria-label="Periods" style={{ marginBottom: "1.8rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.6rem" }}>
            <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: 0 }}>Periods on file</h2>
            <Link href={`/sentinel/statements${w}`} style={{ fontSize: "0.8rem", color: T.accent }}>Open the comparative statements</Link>
          </div>
          <div style={{ ...card, padding: 0, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
              <caption style={{ position: "absolute", left: -9999 }}>Periods on file for {workspace.company_name}</caption>
              <thead>
                <tr style={{ textAlign: "left", color: T.inkSoft, fontSize: "0.8125rem" }}>
                  <th scope="col" style={{ padding: "0.6rem 1rem", fontWeight: 600 }}>Period</th>
                  <th scope="col" style={{ padding: "0.6rem 1rem", fontWeight: 600 }}>Basis</th>
                  <th scope="col" style={{ padding: "0.6rem 1rem", fontWeight: 600 }}>Ends</th>
                  <th scope="col" style={{ padding: "0.6rem 1rem", fontWeight: 600, textAlign: "right" }}>Revenue</th>
                  <th scope="col" style={{ padding: "0.6rem 1rem", fontWeight: 600, textAlign: "right" }}>Profit after tax</th>
                  <th scope="col" style={{ padding: "0.6rem 1rem", fontWeight: 600 }}>Source</th>
                  {canWrite && <th scope="col" style={{ padding: "0.6rem 1rem" }}><span style={{ position: "absolute", left: -9999 }}>Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {statements.map((s) => (
                  <tr key={s.id ?? `${s.period_label}-${s.basis}`} style={{ borderTop: `1px solid ${T.rule}` }}>
                    <th scope="row" style={{ padding: "0.6rem 1rem", textAlign: "left", fontWeight: 600 }}>
                      {s.period_label} <span style={{ color: T.inkSoft, fontWeight: 400, fontSize: "0.74rem" }}>{s.period_type}</span>
                    </th>
                    <td style={{ padding: "0.6rem 1rem", color: T.inkSoft }}>{s.basis}</td>
                    <td style={{ padding: "0.6rem 1rem", color: T.inkSoft, fontVariantNumeric: "tabular-nums" }}>{s.period_end_date}</td>
                    <td style={{ padding: "0.6rem 1rem", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(own(s.revenue_from_operations), 1)}</td>
                    <td style={{ padding: "0.6rem 1rem", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmt(own(s.profit_after_tax), 1)}</td>
                    <td style={{ padding: "0.6rem 1rem", color: T.inkSoft, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={s.source_file}>
                      {s.source_file}
                    </td>
                    {canWrite && (
                      <td style={{ padding: "0.6rem 1rem", textAlign: "right", whiteSpace: "nowrap" }}>
                        <Link
                          href={`/sentinel/add-period${w}&statement=${s.id}`}
                          style={{ color: T.accent, fontSize: "0.8rem" }}
                          aria-label={`Edit ${s.period_label} ${s.basis}`}
                        >
                          Edit
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {annual.length === 0 && <p style={{ fontSize: "0.78rem", color: T.inkSoft, marginTop: "0.5rem" }}>No annual (FY) statement yet, so the KPIs and peer comparison are empty.</p>}
        </section>
      )}

      <OperatingMetrics workspaceId={workspace.id} canWrite={canWrite} />

      {canWrite && <ChangeHistory workspaceId={workspace.id} />}

      <section aria-label="Open" style={{ display: "flex", gap: "0.7rem", flexWrap: "wrap" }}>
        <Link href={`/sentinel/kpi${w}`} style={btnGhost}>KPIs</Link>
        <Link href={`/sentinel/analysis${w}`} style={btnGhost}>Peers and trends</Link>
        <Link href={`/sentinel${w}`} style={btnGhost}>
          Investigations{summary.pending > 0 ? ` (${summary.pending} pending)` : ""}
        </Link>
      </section>
    </div>
  );
}
