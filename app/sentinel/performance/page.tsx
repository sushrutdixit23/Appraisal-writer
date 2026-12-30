"use client";
export const dynamic = "force-dynamic";

// Sentinel - Borrower performance. Growth, margins, cover and working-capital days from the company's own statements and the annual-report notes
// Sentinel has read, and the borrower's own monthly files: GST returns, bank statements, stock statements, sales by buyer (lib/performance/retail.ts;
// definitions in docs/performance/METRICS.md). Rent, stores and sales per sq ft are a retailer's, so those views show only for one.
// Every column chart starts at zero, every figure keeps its source, and a missing input shows as not read, never as zero.
// The Monthly tab reads GSTR-3B returns (MonthlyGst.tsx): monthly sales, same month last year, TTM, YTD and books against GST.
// The Stock and drawing power tab reads stock statements (StockStatements.tsx).
// The Cash and routing tab reads bank statement exports (BankStatements.tsx).
// The Mix and buyers tab reads GSTR-1 returns (GstMix.tsx). The Stores tab adds the store MIS (StoreMisView.tsx).

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { sortWorkspaces, workspaceOptionLabel } from "../lib/access";
import { useDisplayUnit } from "../lib/displayUnit";
import { useSelectedWorkspace } from "../lib/useSelectedWorkspace";
import { ownFromCrore } from "../lib/performance/display";
import { buildRetailPerformance, type AnnualPerf } from "../lib/performance/retail";
import { ColumnChart } from "../lib/viz/ColumnChart";
import { BankStatements } from "./BankStatements";
import { GstMix } from "./GstMix";
import { MonthlyGst } from "./MonthlyGst";
import { StockStatements } from "./StockStatements";
import { TaxAnnual } from "./TaxAnnual";
import { StoreMisView } from "./StoreMisView";
import { DataTable, type DataColumn } from "../lib/viz/DataTable";
import { LineChart } from "../lib/viz/LineChart";
import { Segmented } from "../lib/viz/Segmented";
import { StatTile } from "../lib/viz/StatTile";
import { makeDelta } from "../lib/viz/delta";
import { SERIF, T } from "../lib/theme";
import type { FinancialStatement, Workspace } from "../lib/types";
import { signInHref } from "../lib/session";

type Tab = "overview" | "margins" | "stores" | "monthly" | "stock" | "bank" | "mix" | "tax" | "findings";
const tabsFor = (retail: boolean): { value: Tab; label: string }[] => [
  { value: "overview", label: "Overview" },
  { value: "margins", label: retail ? "Margins and rent" : "Margins and cover" },
  ...(retail ? [{ value: "stores" as const, label: "Stores" }] : []),
  { value: "monthly", label: "Monthly" },
  { value: "stock", label: "Stock and drawing power" },
  { value: "bank", label: "Cash and routing" },
  { value: "mix", label: "Mix and buyers" },
  { value: "tax", label: "Tax audit and GST annual" },
  { value: "findings", label: "Findings and sources" },
];

const pct = (v: number | null) => (v == null ? "not read" : `${(v * 100).toFixed(1)}%`);
const times = (v: number | null) => (v == null ? "not read" : `${v.toFixed(2)}x`);
const daysOf = (v: number | null) => (v == null ? "not read" : `${v.toFixed(0)} days`);
const whole = (v: number | null) => (v == null ? "not read" : v.toLocaleString("en-IN", { maximumFractionDigits: 0 }));

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", color: T.ink, margin: "2rem 0 0.8rem" }}>{children}</h2>
);

export default function PerformancePage() {
  const router = useRouter();
  const du = useDisplayUnit();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [userId, setUserId] = useState("");
  const [statements, setStatements] = useState<FinancialStatement[]>([]);
  const [selectedId, setSelectedId] = useSelectedWorkspace(workspaces.map((w) => w.id));
  const [tab, setTab] = useState<Tab>("overview");

  useEffect(() => {
    (async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push(signInHref());
        return;
      }
      const { data: wsData, error: wsError } = await supabase.from("sentinel_workspaces").select("*");
      if (wsError) {
        setError(wsError.message);
        setLoading(false);
        return;
      }
      const ws = sortWorkspaces((wsData ?? []) as Workspace[], sessionData.session.user.id);
      setUserId(sessionData.session.user.id);
      setWorkspaces(ws);
      const { data: stmtData, error: stmtError } = await supabase.from("sentinel_statements").select("*").in("workspace_id", ws.map((w) => w.id));
      if (stmtError) setError(stmtError.message);
      else setStatements((stmtData ?? []) as FinancialStatement[]);
      setLoading(false);
    })();
  }, [router]);

  if (loading) return <p style={{ color: T.inkSoft }}>Loading Sentinel...</p>;
  if (error) return <p style={{ color: T.ink }}>Could not load data: {error}</p>;
  if (workspaces.length === 0) {
    return (
      <div>
        <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0 }}>Borrower performance</h1>
        <p style={{ fontSize: "0.9rem", color: T.inkSoft, marginTop: "0.8rem" }}>No companies yet. Create one via New Project first.</p>
      </div>
    );
  }

  const selected = workspaces.find((w) => w.id === selectedId) ?? workspaces[0];
  const perf = buildRetailPerformance(selected, statements);
  const isRetail = selected.sector === "retail";
  const lender = selected.sector === "nbfc";
  const TABS = tabsFor(isRetail);
  const view: Tab = TABS.some((t) => t.value === tab) ? tab : "overview";
  const unit = du.ownLabel(selected.currency_unit);
  const fromCr = ownFromCrore(du, selected.currency_unit);
  const amt = (v: number | null) => (v == null ? "not read" : fromCr(v).toLocaleString("en-IN", { maximumFractionDigits: 0 }));
  const last = perf.annual[perf.annual.length - 1] ?? null;
  const prev = perf.annual[perf.annual.length - 2] ?? null;
  const labels = perf.annual.map((a) => a.label);
  const dates = perf.annual.map((a) => a.period_end);
  const cols = (f: (a: AnnualPerf) => number | null, conv = true) =>
    perf.annual.map((a) => ({ label: a.label, date: a.period_end, value: f(a) == null ? null : conv ? fromCr(f(a)!) : f(a) }));

  const RETAIL_ONLY = new Set(["rent", "earm", "stores", "psf"]);
  const allColumns: DataColumn<AnnualPerf>[] = [
    { key: "label", header: "Year", value: (a) => a.label },
    { key: "sales", header: "Sales", unit, value: (a) => (a.sales == null ? null : fromCr(a.sales)), format: (v) => v.toLocaleString("en-IN", { maximumFractionDigits: 0 }) },
    { key: "yoy", header: "Growth", value: (a) => a.sales_yoy, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
    { key: "gm", header: "Gross margin", value: (a) => a.gross_margin, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
    { key: "em", header: "EBITDA margin", value: (a) => a.ebitda_margin, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
    { key: "rent", header: "Rent of sales", value: (a) => a.rent_pct_sales, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "lower" },
    { key: "earm", header: "EBITDA after rent", value: (a) => a.ebitda_after_rent_margin, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
    { key: "fcc", header: "Fixed-charge cover", value: (a) => a.fixed_charge_cover, format: (v) => `${v.toFixed(2)}x`, heat: "higher" },
    { key: "inv", header: "Inventory days", value: (a) => a.inventory_days, format: (v) => v.toFixed(0), heat: "lower" },
    { key: "pay", header: "Payables days", value: (a) => a.payables_days, format: (v) => v.toFixed(0) },
    { key: "stores", header: "Stores", value: (a) => a.stores, format: (v) => v.toFixed(0) },
    { key: "psf", header: "Sales per sq ft", unit: "Rs a year", value: (a) => a.sales_per_sqft, format: (v) => v.toLocaleString("en-IN"), heat: "higher" },
  ];
  // Rent and store columns are a retailer's; for any other borrower they would only show "not read".
  const annualColumns = isRetail ? allColumns : allColumns.filter((c) => !RETAIL_ONLY.has(c.key));

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", color: T.ink, margin: 0 }}>Borrower performance</h1>
          <p style={{ fontSize: "0.95rem", color: T.inkSoft, margin: "0.4rem 0 0", maxWidth: 720 }}>
            Worked out from {selected.company_name}&apos;s {perf.basis ?? "own"} statements and the annual-report notes Sentinel has read, and from the GST returns, bank statements and stock statements you load here. Thresholds are starting assumptions.
          </p>
          {lender && (
            <p data-testid="perf-lender-note" style={{ fontSize: "0.88rem", color: T.inkSoft, margin: "0.4rem 0 0", maxWidth: 720 }}>
              {selected.company_name} is a lender, so its own GST, bank and stock files say little about whether it can repay. Its asset quality and funding are on the Credit page.
            </p>
          )}
        </div>
        <label style={{ fontSize: "0.85rem", color: T.inkSoft }}>
          Company{" "}
          <select value={selected.id} onChange={(e) => setSelectedId(e.target.value)} style={{ marginLeft: 6, padding: "0.3rem" }}>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{workspaceOptionLabel(w, userId)}</option>
            ))}
          </select>
        </label>
      </div>

      <div style={{ marginTop: "1.2rem" }}>
        <Segmented options={TABS} value={view} onChange={setTab} ariaLabel="Performance view" />
      </div>

      {perf.notes.map((n) => (
        <p key={n} style={{ fontSize: "0.9rem", color: T.inkSoft, marginTop: "0.8rem" }}>{n}</p>
      ))}

      {view === "overview" && last && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.8rem", marginTop: "1.2rem" }}>
            <StatTile ledger index={0} label={`Sales, ${last.label}`} value={`${amt(last.sales)} ${unit}`} delta={makeDelta("amount", "higher", last.sales, prev?.sales ?? null, prev?.label)} spark={perf.annual.map((a) => a.sales)} formula="Revenue from operations" note={last.sources.sales} />
            <StatTile ledger index={1} label="EBITDA margin" value={pct(last.ebitda_margin)} delta={makeDelta("percent", "higher", last.ebitda_margin, prev?.ebitda_margin ?? null, prev?.label)} spark={perf.annual.map((a) => a.ebitda_margin)} formula="EBITDA / sales" />
            {isRetail && <StatTile ledger index={2} label="EBITDA after rent" value={pct(last.ebitda_after_rent_margin)} formula="(EBITDA - lease payments) / sales" note={last.sources.lease_payments ?? "Needs the lease payments from the annual report"} />}
            <StatTile ledger index={3} label="Fixed-charge cover" value={times(last.fixed_charge_cover)} formula="EBITDA / (finance costs + lease payments)" />
            <StatTile ledger index={4} label="Inventory days" value={daysOf(last.inventory_days)} delta={makeDelta("days", "lower", last.inventory_days, prev?.inventory_days ?? null, prev?.label)} formula="Inventory / cost of goods sold x 365" />
          </div>
          <H2>Sales by year</H2>
          <ColumnChart data={cols((a) => a.sales)} seriesLabel="Sales" ariaLabel="Sales by year" unitHeader={unit} />
          {perf.quarterly.length > 0 && (
            <>
              <H2>Sales by quarter</H2>
              <ColumnChart data={perf.quarterly.map((q) => ({ label: q.label, date: q.period_end, value: q.sales == null ? null : fromCr(q.sales) }))} seriesLabel="Quarterly sales" ariaLabel="Sales by quarter" unitHeader={unit} />
              <DataTable
                columns={[
                  { key: "q", header: "Quarter", value: (q) => q.label },
                  { key: "s", header: "Sales", unit, value: (q) => (q.sales == null ? null : fromCr(q.sales)), format: (v) => v.toLocaleString("en-IN", { maximumFractionDigits: 0 }) },
                  { key: "y", header: "Same quarter last year", value: (q) => q.sales_yoy, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
                  { key: "m", header: "EBITDA margin", value: (q) => q.ebitda_margin, format: (v) => `${(v * 100).toFixed(1)}%` },
                  { key: "t", header: "Trailing four quarters", unit, value: (q) => (q.ttm_sales == null ? null : fromCr(q.ttm_sales)), format: (v) => v.toLocaleString("en-IN", { maximumFractionDigits: 0 }) },
                ]}
                rows={perf.quarterly}
                rowKey={(q) => q.period_end}
                ariaLabel="Quarterly sales"
                csvName={`${selected.company_name}-quarterly-sales`}
              />
            </>
          )}
        </>
      )}

      {view === "margins" && perf.annual.length > 0 && (
        <>
          <H2>Margins by year</H2>
          <LineChart
            xLabels={labels}
            xDates={dates}
            kind="percent"
            ariaLabel={isRetail ? "Gross, EBITDA and EBITDA-after-rent margins by year" : "Gross and EBITDA margins by year"}
            series={[
              { id: "gm", label: "Gross margin", values: perf.annual.map((a) => a.gross_margin), subject: true },
              { id: "em", label: "EBITDA margin", values: perf.annual.map((a) => a.ebitda_margin) },
              ...(isRetail ? [{ id: "ear", label: "EBITDA after rent", values: perf.annual.map((a) => a.ebitda_after_rent_margin) }] : []),
            ]}
          />
          {isRetail && (
            <>
              <H2>Lease payments as a share of sales</H2>
              <ColumnChart data={cols((a) => a.rent_pct_sales, false)} kind="percent" seriesLabel="Rent of sales" ariaLabel="Lease payments as a share of sales by year" />
            </>
          )}
          <H2>Fixed-charge cover</H2>
          <ColumnChart data={cols((a) => a.fixed_charge_cover, false)} kind="multiple" seriesLabel="Fixed-charge cover" ariaLabel="Fixed-charge cover by year" />
          <H2>Every year</H2>
          <DataTable columns={annualColumns} rows={perf.annual} rowKey={(a) => a.period_end} ariaLabel="Performance by year" csvName={`${selected.company_name}-performance`} />
        </>
      )}

      {view === "stores" && (
        <>
          <H2>Stores and space</H2>
          {perf.annual.every((a) => a.stores == null && a.area_sqft == null) ? (
            <p style={{ color: T.inkSoft }}>No store count or retail area read yet. They come from the annual report, so import its PDF on Import files.</p>
          ) : (
            <>
              <ColumnChart data={cols((a) => a.stores, false)} kind="amount" seriesLabel="Stores" ariaLabel="Stores at year end" />
              <H2>Sales per sq ft</H2>
              <ColumnChart data={cols((a) => a.sales_per_sqft, false)} kind="amount" seriesLabel="Sales per sq ft" ariaLabel="Sales per square foot a year" unitHeader="Rs a year" />
              <DataTable
                columns={[
                  { key: "y", header: "Year", value: (a) => a.label },
                  { key: "s", header: "Stores", value: (a) => a.stores, format: (v) => v.toFixed(0) },
                  { key: "a", header: "Area", unit: "sq ft", value: (a) => a.area_sqft, format: (v) => v.toLocaleString("en-IN") },
                  { key: "p", header: "Sales per sq ft", unit: "Rs a year", value: (a) => a.sales_per_sqft, format: (v) => v.toLocaleString("en-IN") },
                  { key: "o", header: "On", value: (a) => a.sales_per_sqft_on },
                  { key: "g", header: "Same-store growth as printed", value: (a) => a.sssg_printed, format: (v) => `${(v * 100).toFixed(1)}%` },
                ]}
                rows={perf.annual}
                rowKey={(a) => a.period_end}
                ariaLabel="Stores, area and sales per square foot"
                csvName={`${selected.company_name}-stores`}
              />
              <p style={{ fontSize: "0.85rem", color: T.inkSoft }}>Same-store growth is the company&apos;s own printed figure. Sentinel works it out itself only from a store-level MIS.</p>
            </>
          )}
          <StoreMisView workspace={selected} statements={statements.filter((st) => st.workspace_id === selected.id)} canWrite={!!userId && selected.owner_id === userId} />
        </>
      )}

      {view === "monthly" && <MonthlyGst workspace={selected} statements={statements.filter((st) => st.workspace_id === selected.id)} canWrite={!!userId && selected.owner_id === userId} />}
      {view === "stock" && <StockStatements workspace={selected} statements={statements.filter((st) => st.workspace_id === selected.id)} canWrite={!!userId && selected.owner_id === userId} />}
      {view === "bank" && <BankStatements workspace={selected} canWrite={!!userId && selected.owner_id === userId} />}
      {view === "mix" && <GstMix workspace={selected} canWrite={!!userId && selected.owner_id === userId} />}
      {view === "tax" && <TaxAnnual workspace={selected} statements={statements.filter((st) => st.workspace_id === selected.id)} canWrite={!!userId && selected.owner_id === userId} />}

      {view === "findings" && (
        <>
          <H2>Findings</H2>
          {perf.findings.length === 0 && <p style={{ color: T.inkSoft }}>Nothing to check yet.</p>}
          <ul style={{ paddingLeft: "1.1rem" }}>
            {perf.findings.map((f) => (
              <li key={f.id} style={{ marginBottom: "0.8rem", color: T.ink }}>
                <strong style={{ color: f.state === "finding" ? (f.severity === "high" ? T.oxblood : T.ochre) : f.state === "clean" ? T.green : T.inkSoft }}>
                  {f.state === "finding" ? (f.severity === "high" ? "High" : "Medium") : f.state === "clean" ? "Clear" : "Not read"}
                </strong>{" "}
                {f.title}
                <div style={{ fontSize: "0.88rem", color: T.inkSoft }}>{f.detail}</div>
                {f.threshold_note && <div style={{ fontSize: "0.8rem", color: T.inkSoft }}>{f.threshold_note}</div>}
                {f.source_ref && <div style={{ fontSize: "0.8rem", color: T.inkSoft }}>Source: {f.source_ref}</div>}
              </li>
            ))}
          </ul>
          <H2>Where each figure came from</H2>
          <DataTable
            columns={[
              { key: "y", header: "Year", value: (a) => a.label },
              { key: "s", header: "Sales", value: (a) => a.sources.sales ?? null },
              { key: "l", header: "Lease payments", value: (a) => a.sources.lease_payments ?? "not read" },
              { key: "st", header: "Stores", value: (a) => a.sources.stores ?? "not read" },
              { key: "ar", header: "Area", value: (a) => a.sources.area_sqft ?? "not read" },
            ]}
            rows={perf.annual}
            rowKey={(a) => a.period_end}
            ariaLabel="Sources of each figure"
            csvName={`${selected.company_name}-sources`}
          />
          <p style={{ fontSize: "0.85rem", color: T.inkSoft }}>Stores now: {whole(last?.stores ?? null)}.</p>
        </>
      )}
    </div>
  );
}
