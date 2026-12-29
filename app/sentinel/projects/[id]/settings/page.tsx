"use client";
export const dynamic = "force-dynamic";

// Sentinel - Project settings. The things that describe a project (name, sector, year-end, comparison basis),
// the unit it reports in, and deleting it. A reference company shows the same details read-only.
//
// The reporting unit is a deliberate two-way choice, because the two cases look identical on screen and are
// opposite in effect: "relabel" keeps the stored numbers and changes what they are called (they were typed in lakh
// under a crore label); "convert" keeps the figures true and changes the numbers (crore to lakh multiplies them
// by 100). The page shows the latest revenue before and after, for whichever is chosen, before anything is sent.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "../../../../lib/supabase";
import { writeRecords } from "../../../lib/recordsClient";
import { SECTOR_CONFIGS } from "../../../lib/config";
import { BASES, parseNumberInput } from "../../../lib/fields";
import { Field, inputStyle } from "../../../lib/StatementFields";
import { useShell } from "../../../lib/shell/ShellData";
import { SERIF, T } from "../../../lib/theme";
import { latestAnnual } from "../../../lib/shell/summary";
import { planUnitChange, type UnitChangeMode, type UnitChangePlan } from "../../../lib/unitChange";
import { UNIT_OPTIONS, formatMoney, normaliseUnit, unitLabel } from "../../../lib/units";
import type { Basis, FinancialStatement } from "../../../lib/types";
import { signInHref } from "../../../lib/session";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const card: React.CSSProperties = { background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "1.4rem 1.6rem", marginBottom: "1.4rem", maxWidth: 720 };
const btn: React.CSSProperties = { fontFamily: "inherit", fontSize: "0.86rem", fontWeight: 500, padding: "0.55rem 1.2rem", border: `1px solid ${T.positive}`, borderRadius: 3, background: T.positive, color: T.background, cursor: "pointer" };
const btnGhost: React.CSSProperties = { ...btn, background: "transparent", color: T.ink };
const h2: React.CSSProperties = { fontFamily: SERIF, fontWeight: 500, fontSize: "1.2rem", margin: "0 0 0.3rem 0" };
const lead: React.CSSProperties = { fontSize: "0.82rem", color: T.inkSoft, margin: "0 0 1.1rem 0", lineHeight: 1.55 };

type Preview = { error: string } | { plan: Extract<UnitChangePlan, { ok: true }>; line: string | null };

export default function ProjectSettingsPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const router = useRouter();
  const { workspaces, userId, loading: shellLoading, signedIn, reload } = useShell();
  const workspace = workspaces.find((w) => w.id === id) ?? null;
  const canWrite = !!workspace && workspace.owner_id === userId;

  const [statements, setStatements] = useState<FinancialStatement[]>([]);
  const [name, setName] = useState("");
  const [sector, setSector] = useState("general");
  const [industry, setIndustry] = useState("");
  const [fyStart, setFyStart] = useState(4);
  const [basis, setBasis] = useState<Basis>("consolidated");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [marketPrice, setMarketPrice] = useState("");
  const [marketPriceAsOf, setMarketPriceAsOf] = useState("");
  const [ticker, setTicker] = useState("");
  const [bseCode, setBseCode] = useState("");
  const [fetchingPrice, setFetchingPrice] = useState(false);
  const [checkingFilings, setCheckingFilings] = useState(false);
  const [filingsMessage, setFilingsMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [savingPrice, setSavingPrice] = useState(false);
  const [savedPrice, setSavedPrice] = useState(false);
  const [priceError, setPriceError] = useState<string | null>(null);

  const [newUnit, setNewUnit] = useState("");
  const [mode, setMode] = useState<UnitChangeMode>("convert");
  const [changingUnit, setChangingUnit] = useState(false);
  const [unitMessage, setUnitMessage] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (shellLoading) return;
    if (!signedIn) router.push(signInHref());
  }, [shellLoading, signedIn, router]);

  // Start the form from what is stored, again whenever the stored project changes (after a save or a unit change).
  useEffect(() => {
    if (!workspace) return;
    setName(workspace.company_name);
    setSector(workspace.sector);
    setIndustry(workspace.industry ?? "");
    setFyStart(workspace.fiscal_year_start_month);
    setBasis(workspace.comparison_basis);
    setNewUnit((u) => u || (normaliseUnit(workspace.currency_unit) === "INR_LAKH" ? "INR_CRORE" : "INR_LAKH"));
    setMarketPrice(workspace.market_price != null ? String(workspace.market_price) : "");
    setMarketPriceAsOf(workspace.market_price_as_of ?? "");
    setTicker(workspace.ticker ?? "");
    setBseCode(workspace.bse_code ?? "");
  }, [workspace]);

  useEffect(() => {
    if (!workspace) return;
    let cancelled = false;
    supabase
      .from("sentinel_statements")
      .select("*")
      .eq("workspace_id", id)
      .then(({ data }: { data: unknown }) => {
        if (!cancelled) setStatements((data ?? []) as FinancialStatement[]);
      });
    return () => {
      cancelled = true;
    };
  }, [workspace?.id, workspace?.currency_unit, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const preview = useMemo<Preview | null>(() => {
    if (!workspace) return null;
    const plan = planUnitChange(statements, workspace.currency_unit, newUnit, mode);
    if (!plan.ok) return { error: plan.error };
    const latest = latestAnnual(workspace, statements);
    if (!latest) return { plan, line: null };
    const before = latest.revenue_from_operations;
    const after = mode === "relabel" ? before : plan.rows.find((r) => r.id === latest.id)?.revenue_from_operations ?? before;
    return { plan, line: `${latest.period_label} revenue: ${formatMoney(before, workspace.currency_unit)} becomes ${formatMoney(after, plan.to)}` };
  }, [workspace, statements, newUnit, mode]);

  if (shellLoading) return <p style={{ color: T.inkSoft }}>Loading project...</p>;
  if (!workspace) {
    return (
      <div style={{ maxWidth: 560 }}>
        <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0 }}>Project not found</h1>
        <p style={{ fontSize: "0.9rem", color: T.inkSoft, margin: "0.8rem 0 1.2rem 0" }}>This project does not exist, or it belongs to someone else.</p>
        <Link href="/sentinel/projects" style={{ ...btn, textDecoration: "none", display: "inline-block" }}>All projects</Link>
      </div>
    );
  }

  async function saveGeneral(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const trimmed = name.trim();
    if (!trimmed) {
      setError("A project needs a name.");
      return;
    }
    setSaving(true);
    const saved1 = await writeRecords({ op: "workspace.update", workspace_id: id, patch: { company_name: trimmed, sector, industry: industry.trim() || null, fiscal_year_start_month: fyStart, comparison_basis: basis } });
    setSaving(false);
    if (!saved1.ok) {
      setError(saved1.error);
      return;
    }
    await reload();
    setSaved(true);
  }

  async function saveMarketPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!workspace) return;
    setPriceError(null);
    setSavedPrice(false);
    const raw = marketPrice.trim();
    const parsed = raw === "" ? { value: null, invalid: false } : parseNumberInput(raw);
    if (parsed.invalid) {
      setPriceError("That is not a number.");
      return;
    }
    if (parsed.value != null && parsed.value <= 0) {
      setPriceError("A share price has to be a positive number.");
      return;
    }
    const symbolOk = (v: string) => v === "" || /^[A-Za-z0-9&._-]{1,20}$/.test(v);
    if (!symbolOk(ticker.trim()) || !symbolOk(bseCode.trim())) {
      setPriceError("Exchange symbols use letters, digits and & . _ - only, with no spaces.");
      return;
    }
    setSavingPrice(true);
    // Not sent at all when the migration that adds these two columns has not been applied yet and the price
    // is being cleared - same "don't reference a column the database might not have" rule as
    // withoutUnsetOptionalColumns in fields.ts, just inlined here since this is a different table.
    const payload: Record<string, unknown> = {};
    if (parsed.value != null || "market_price" in workspace) payload.market_price = parsed.value;
    if (parsed.value != null || "market_price_as_of" in workspace) payload.market_price_as_of = parsed.value == null ? null : marketPriceAsOf || new Date().toISOString().slice(0, 10);
    // The exchange symbols are saved here too, not only by a successful price fetch: the filing watcher needs the BSE code
    // even when the price feed is unreachable.
    if ("ticker" in workspace) payload.ticker = ticker.trim() || null;
    if ("bse_code" in workspace) payload.bse_code = bseCode.trim() || null;
    const savedPrice1 = await writeRecords({ op: "workspace.update", workspace_id: id, patch: payload });
    setSavingPrice(false);
    if (!savedPrice1.ok) {
      setPriceError(savedPrice1.error);
      return;
    }
    await reload();
    setSavedPrice(true);
  }

  /** Ask the server for the latest closing price from the exchange's file; it is saved with its date and source. */
  async function fetchLatestPrice(accept = false) {
    setPriceError(null);
    setSavedPrice(false);
    setFetchingPrice(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) { router.push(signInHref()); return; }
      const res = await fetch("/api/sentinel/market/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ workspace_id: id, ticker: ticker.trim() || null, bse_code: bseCode.trim() || null, accept }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; suspicious?: boolean };
      if (res.status === 409 && body.suspicious) {
        if (window.confirm(`${body.error}\n\nSave this price anyway?`)) await fetchLatestPrice(true);
        return;
      }
      if (!res.ok) { setPriceError(body.error ?? "The price could not be fetched."); return; }
      await reload();
      setSavedPrice(true);
    } finally {
      setFetchingPrice(false);
    }
  }

  async function checkFilings() {
    setFilingsMessage(null);
    setCheckingFilings(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) { router.push(signInHref()); return; }
      const res = await fetch("/api/sentinel/filings", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ workspace_id: id }) });
      const body = (await res.json().catch(() => ({}))) as { error?: string; stored?: number; failed?: string[] };
      if (!res.ok) { setFilingsMessage({ text: body.error ?? "The check failed.", bad: true }); return; }
      if (body.failed?.length) { setFilingsMessage({ text: body.failed[0].replace(/^[^:]+: /, ""), bad: true }); return; }
      setFilingsMessage({ text: body.stored ? `Found ${body.stored} new filing${body.stored > 1 ? "s" : ""}. They are on the coverage digest.` : "BSE answered. No new results or annual reports in the last 10 days.", bad: false });
    } finally {
      setCheckingFilings(false);
    }
  }

  async function uploadSignals(file: File) {
    setFilingsMessage(null);
    setCheckingFilings(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) { router.push(signInHref()); return; }
      const form = new FormData();
      form.set("workspace_id", id);
      form.set("file", file);
      const res = await fetch("/api/sentinel/filings/upload", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
      const body = (await res.json().catch(() => ({}))) as { error?: string; summary?: string; stored?: number; alerts_raised?: number; failed?: string[] };
      if (!res.ok) { setFilingsMessage({ text: body.error ?? "The file could not be read.", bad: true }); return; }
      if (body.failed?.length) { setFilingsMessage({ text: body.failed[0].replace(/^[^:]+: /, ""), bad: true }); return; }
      const added = body.stored ? ` ${body.stored} added to the digest${body.alerts_raised ? `, ${body.alerts_raised} raised on the alert desk` : ""}.` : " Nothing new to add.";
      setFilingsMessage({ text: `${body.summary ?? ""}${added}`, bad: false });
    } finally {
      setCheckingFilings(false);
    }
  }

  async function changeUnit() {
    setError(null);
    setUnitMessage(null);
    setChangingUnit(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        router.push(signInHref());
        return;
      }
      const res = await fetch("/api/sentinel/workspace/unit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ workspace_id: id, unit: newUnit, mode }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError((body as { error?: string }).error ?? "The unit could not be changed.");
        return;
      }
      await reload();
      const b = body as { statements_changed: number; lossy: boolean; investigations_to_regenerate: number; to: string };
      setUnitMessage(
        [
          mode === "relabel"
            ? `The project now reports in ${unitLabel(b.to)}. The stored figures were not changed.`
            : `The project now reports in ${unitLabel(b.to)}; ${b.statements_changed} period${b.statements_changed === 1 ? "" : "s"} converted.`,
          b.lossy ? "Some figures have more digits than the new unit can hold and were rounded." : "",
          b.investigations_to_regenerate > 0
            ? `${b.investigations_to_regenerate} existing investigation${b.investigations_to_regenerate === 1 ? "" : "s"} quote amounts in the old unit; generate ${b.investigations_to_regenerate === 1 ? "it" : "them"} again.`
            : "",
        ].filter(Boolean).join(" ")
      );
    } catch {
      setError("The unit could not be changed. Check your connection and try again.");
    } finally {
      setChangingUnit(false);
    }
  }

  async function deleteProject() {
    if (!workspace) return;
    if (deleteText.trim() !== workspace.company_name) {
      setError("Type the project name exactly to confirm deletion.");
      return;
    }
    setDeleting(true);
    setError(null);
    // The server deletes children before parents and stops at the first failure, saying which step stopped.
    const removed = await writeRecords({ op: "workspace.delete", workspace_id: workspace.id, confirm_name: deleteText.trim() });
    if (!removed.ok) {
      setDeleting(false);
      setError(removed.error);
      return;
    }
    await reload();
    router.push("/sentinel/projects");
  }

  const readOnly = !canWrite;

  return (
    <div>
      <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0 }}>Settings</h1>
      <p style={{ fontSize: "0.8rem", color: T.inkSoft, margin: "0.4rem 0 1.6rem 0" }}>{workspace.company_name}</p>

      {error && (
        <p role="alert" style={{ fontSize: "0.85rem", background: T.accentSoft, border: `1px solid ${T.rule}`, padding: "0.6rem 0.9rem", marginBottom: "1.2rem", maxWidth: 720 }}>
          {error}
        </p>
      )}
      {readOnly && (
        <p style={{ fontSize: "0.85rem", color: T.inkSoft, marginBottom: "1.2rem", maxWidth: 720 }}>
          This is a reference company, so its settings are read-only. Create your own project to change settings.
        </p>
      )}

      <form onSubmit={saveGeneral} style={card} aria-label="General">
        <h2 style={h2}>General</h2>
        <p style={lead}>What this project is called and how its years and comparisons work.</p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1.2rem" }}>
          <Field label="Project name" htmlFor="ps-name" span2>
            <input id="ps-name" style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} disabled={readOnly || saving} />
          </Field>
          <Field label="Sector" htmlFor="ps-sector">
            <select id="ps-sector" style={inputStyle} value={sector} onChange={(e) => setSector(e.target.value)} disabled={readOnly || saving}>
              {Object.entries(SECTOR_CONFIGS).map(([key, cfg]) => (
                <option key={key} value={key}>{cfg.display_name}</option>
              ))}
            </select>
          </Field>
          <Field label="Industry (optional)" htmlFor="ps-industry">
            <input id="ps-industry" style={inputStyle} value={industry} onChange={(e) => setIndustry(e.target.value)} maxLength={80} disabled={readOnly || saving} />
          </Field>
          <Field label="Fiscal year starts" htmlFor="ps-fy">
            <select id="ps-fy" style={inputStyle} value={fyStart} onChange={(e) => setFyStart(Number(e.target.value))} disabled={readOnly || saving}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Compared on" htmlFor="ps-basis">
            <select id="ps-basis" style={inputStyle} value={basis} onChange={(e) => setBasis(e.target.value as Basis)} disabled={readOnly || saving}>
              {BASES.map((b) => (
                <option key={b} value={b}>{b === "standalone" ? "Standalone" : "Consolidated"}</option>
              ))}
            </select>
          </Field>
        </div>
        {sector !== workspace.sector && (
          <p style={{ ...lead, margin: "0 0 1rem 0" }}>Changing the sector changes the thresholds and ratios used for this project&apos;s flags and health checks.</p>
        )}
        {!readOnly && (
          <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
            <button type="submit" style={btn} disabled={saving}>{saving ? "Saving..." : "Save changes"}</button>
            {saved && <span role="status" style={{ fontSize: "0.82rem", color: T.inkSoft }}>Saved.</span>}
          </div>
        )}
      </form>

      <form onSubmit={saveMarketPrice} style={card} aria-label="Market data">
        <h2 style={h2}>Market data</h2>
        <p style={lead}>
          The current share price, for peer valuation (market cap, enterprise value, P/E, EV/EBITDA, EV/Sales). Enter the company&apos;s NSE symbol (or BSE
          code) and fetch the latest closing price from the exchange&apos;s own end-of-day file, or type a price yourself. Either way it is dated, so a stale
          price is visible rather than assumed current. Leave it blank to leave valuation figures blank.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1.2rem" }}>
          <Field label="Share price" htmlFor="ps-price">
            <input
              id="ps-price"
              style={inputStyle}
              value={marketPrice}
              onChange={(e) => setMarketPrice(e.target.value)}
              placeholder="e.g. 1,450.50"
              disabled={readOnly || savingPrice}
            />
          </Field>
          <Field label="As of" htmlFor="ps-price-date">
            <input
              id="ps-price-date"
              type="date"
              style={inputStyle}
              value={marketPriceAsOf}
              onChange={(e) => setMarketPriceAsOf(e.target.value)}
              disabled={readOnly || savingPrice || marketPrice.trim() === ""}
            />
          </Field>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "1.2rem" }}>
          <Field label="NSE symbol" htmlFor="ps-ticker">
            <input id="ps-ticker" style={inputStyle} value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="e.g. TCS" disabled={readOnly || fetchingPrice || savingPrice} />
          </Field>
          <Field label="BSE code (also used to watch for new filings)" htmlFor="ps-bse">
            <input id="ps-bse" style={inputStyle} value={bseCode} onChange={(e) => setBseCode(e.target.value)} placeholder="e.g. 532540" disabled={readOnly || fetchingPrice} />
          </Field>
        </div>
        {workspace.market_price_source && workspace.market_price_as_of && (
          <p style={{ ...lead, margin: "0 0 1rem 0" }}>Last fetched from {workspace.market_price_source}, closing {workspace.market_price_as_of}.</p>
        )}
        {priceError && (
          <p role="alert" style={{ fontSize: "0.82rem", color: T.oxblood, margin: "0 0 1rem 0" }}>{priceError}</p>
        )}
        {filingsMessage && (
          <p role={filingsMessage.bad ? "alert" : "status"} data-testid="filings-message" style={{ fontSize: "0.82rem", color: filingsMessage.bad ? T.oxblood : T.inkSoft, margin: "0 0 1rem 0" }}>{filingsMessage.text}</p>
        )}
        {!readOnly && (
          <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
            <button type="button" style={btn} disabled={fetchingPrice || (!ticker.trim() && !bseCode.trim())} onClick={() => fetchLatestPrice()} data-testid="fetch-price">{fetchingPrice ? "Fetching..." : "Fetch latest price"}</button>
            <button type="submit" style={btn} disabled={savingPrice}>{savingPrice ? "Saving..." : "Save price"}</button>
            <button type="button" style={btn} disabled={checkingFilings || !workspace.bse_code} title={workspace.bse_code ? undefined : "Save a BSE scrip code first"} onClick={checkFilings} data-testid="check-filings">{checkingFilings ? "Checking..." : "Check filings now"}</button>
            {savedPrice && <span role="status" style={{ fontSize: "0.82rem", color: T.inkSoft }}>Saved.</span>}
          </div>
        )}
        {!readOnly && (
          <label style={{ display: "block", fontSize: "0.82rem", color: T.inkSoft, margin: "1rem 0 0 0", lineHeight: 1.5 }}>
            Load a rating agency&apos;s rationale (PDF) or the company&apos;s exchange announcements (CSV from BSE or NSE). A downgrade, a D rating, an issuer not cooperating or stretched liquidity, and any default, auditor resignation or pledge in the announcements, go on the digest and the alert desk. The file is read and not kept.{" "}
            <input type="file" accept="application/pdf,.pdf,text/csv,.csv" data-testid="signals-file" aria-label="Rating rationale or announcements file" disabled={checkingFilings} onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadSignals(f); e.target.value = ""; }} />
          </label>
        )}
      </form>

      <section style={card} aria-label="Reporting unit">
        <h2 style={h2}>Reporting unit</h2>
        <p style={lead}>
          This project reports in <strong>{unitLabel(workspace.currency_unit)}</strong>. Figures you enter are read in this unit, and files in another unit are
          converted to it. To look at everything in another unit without changing anything stored, use the Display switch at the top of the page.
        </p>
        {readOnly ? null : (
          <>
            <Field label="Change to" htmlFor="ps-unit">
              <select id="ps-unit" style={{ ...inputStyle, maxWidth: 260 }} value={newUnit} onChange={(e) => setNewUnit(e.target.value)} disabled={changingUnit}>
                {UNIT_OPTIONS.filter((u) => u.value !== normaliseUnit(workspace.currency_unit)).map((u) => (
                  <option key={u.value} value={u.value}>{u.label}</option>
                ))}
              </select>
            </Field>
            <fieldset style={{ border: "none", padding: 0, margin: "1rem 0 0.6rem 0" }} disabled={changingUnit}>
              <legend style={{ fontSize: "0.78rem", fontWeight: 600, marginBottom: "0.4rem" }}>What do you want to happen to the figures?</legend>
              <label style={{ display: "flex", gap: "0.6rem", alignItems: "flex-start", fontSize: "0.85rem", marginBottom: "0.5rem", lineHeight: 1.5 }}>
                <input type="radio" name="unit-mode" checked={mode === "convert"} onChange={() => setMode("convert")} style={{ marginTop: 4 }} />
                <span>
                  <strong>Convert them.</strong> The figures are correct in the current unit; show them in the new one (crore to lakh multiplies every amount by 100).
                </span>
              </label>
              <label style={{ display: "flex", gap: "0.6rem", alignItems: "flex-start", fontSize: "0.85rem", lineHeight: 1.5 }}>
                <input type="radio" name="unit-mode" checked={mode === "relabel"} onChange={() => setMode("relabel")} style={{ marginTop: 4 }} />
                <span>
                  <strong>Only fix the label.</strong> The numbers are right but the unit is wrong (typed in lakh, labelled crore). Nothing stored changes.
                </span>
              </label>
            </fieldset>
            {preview && "error" in preview && <p style={{ ...lead, margin: "0 0 0.8rem 0" }}>{preview.error}</p>}
            {preview && "plan" in preview && (
              <p style={{ fontSize: "0.82rem", margin: "0 0 1rem 0", lineHeight: 1.55 }} aria-live="polite" data-testid="unit-preview">
                {preview.line ?? "There are no periods yet, so only the unit changes."}{" "}
                {mode === "convert" && preview.plan.statementsChanged > 0 && <span style={{ color: T.inkSoft }}>{preview.plan.statementsChanged} period{preview.plan.statementsChanged === 1 ? "" : "s"} will be rewritten.</span>}
              </p>
            )}
            <button type="button" style={btn} onClick={changeUnit} disabled={changingUnit || !preview || "error" in preview}>
              {changingUnit ? "Changing..." : mode === "convert" ? "Convert to this unit" : "Change the label"}
            </button>
            {unitMessage && <p role="status" style={{ fontSize: "0.82rem", margin: "0.9rem 0 0 0", lineHeight: 1.55 }}>{unitMessage}</p>}
          </>
        )}
      </section>

      {!readOnly && (
        <section style={{ ...card, borderColor: T.accent }} aria-label="Delete project">
          <h2 style={h2}>Delete this project</h2>
          <p style={lead}>
            Permanently deletes <strong>{workspace.company_name}</strong> and every period, review cycle, investigation and recommendation under it. This cannot be undone.
          </p>
          {!confirmDelete ? (
            <button type="button" style={btnGhost} onClick={() => setConfirmDelete(true)}>Delete project...</button>
          ) : (
            <div>
              <label htmlFor="ps-delete" style={{ fontSize: "0.82rem", display: "block", marginBottom: "0.4rem" }}>Type the project name to confirm</label>
              <input id="ps-delete" style={{ ...inputStyle, marginBottom: "0.8rem" }} value={deleteText} onChange={(e) => setDeleteText(e.target.value)} placeholder={workspace.company_name} disabled={deleting} />
              <div style={{ display: "flex", gap: "0.6rem" }}>
                <button type="button" style={btn} onClick={deleteProject} disabled={deleting}>{deleting ? "Deleting..." : "Permanently delete"}</button>
                <button type="button" style={btnGhost} onClick={() => { setConfirmDelete(false); setDeleteText(""); }} disabled={deleting}>Cancel</button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
