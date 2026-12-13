"use client";

// Sentinel - the store MIS part of the Stores tab: the borrower's own sales by store by month, with stores trading,
// sales per sq ft, same-store growth worked out from the stores themselves, new stores' share of growth, a store
// ranking and the MIS against audited revenue.

import { useState } from "react";
import { useDisplayUnit } from "../lib/displayUnit";
import { ownFromCrore } from "../lib/performance/display";
import { buildStoreMis, type StoreRank, type StoreYear } from "../lib/performance/stores";
import { ColumnChart } from "../lib/viz/ColumnChart";
import { DataTable } from "../lib/viz/DataTable";
import { LineChart } from "../lib/viz/LineChart";
import { Segmented } from "../lib/viz/Segmented";
import { StatTile } from "../lib/viz/StatTile";
import { SERIF, T } from "../lib/theme";
import type { FinancialStatement, Workspace } from "../lib/types";
import { DocUploader, FindingsList, NotSetUp, SavedDocs, useDocuments } from "./DocUpload";

const pct = (v: number | null) => (v == null ? "not read" : `${(v * 100).toFixed(1)}%`);

export function StoreMisView({ workspace, statements, canWrite }: { workspace: Workspace; statements: FinancialStatement[]; canWrite: boolean }) {
  const du = useDisplayUnit();
  const mis = useDocuments(workspace.id, "store_mis");
  const [fyPick, setFyPick] = useState<string>("");
  if (!mis.setUp) return <NotSetUp what="Store MIS" />;

  const s = buildStoreMis(mis.facts, workspace, statements);
  const fromCr = ownFromCrore(du, workspace.currency_unit);
  const amt = (rupees: number | null) => (rupees == null ? null : fromCr(rupees / 1e7));
  const unit = du.ownLabel(workspace.currency_unit);
  const fmt = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const year = s.years.find((y) => y.label === fyPick) ?? s.years.at(-1) ?? null;
  const recent = s.months.slice(-24);

  return (
    <div>
      <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Store MIS</h2>
      {canWrite && (
        <DocUploader
          state={mis}
          label="Add a store MIS (Excel or CSV: one row per store and month, or months across)"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          testid="store-mis"
          noun="MIS"
          describe={(d) => `${String(d.summary.stores ?? 0)} stores, ${String(d.summary.from ?? "")} to ${String(d.summary.to ?? "")}, in ${String(d.summary.unit ?? "")}`}
        />
      )}
      {mis.error && <p style={{ color: T.oxblood }}>{mis.error}</p>}
      {!s.months.length ? (
        <p style={{ color: T.inkSoft, marginTop: "1rem", maxWidth: 720 }}>No store MIS saved yet. With two years of store sales, Sentinel works out same-store growth itself rather than relying on the printed figure.</p>
      ) : (
        <>
          {year && (
            <>
              {s.years.length > 1 && <Segmented options={s.years.map((y) => ({ value: y.label, label: y.complete ? y.label : `${y.label} (${y.months} months)` }))} value={year.label} onChange={setFyPick} ariaLabel="Year" />}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.8rem", marginTop: "1rem" }}>
                <StatTile ledger index={0} label={`Same-store growth, ${year.label}`} value={pct(year.sssg)} formula={`${year.lfl_stores} stores trading all 24 months`} />
                <StatTile ledger index={1} label="New stores' share of growth" value={pct(year.new_store_share_of_growth)} formula="(Growth - like-for-like growth) / growth" />
                <StatTile ledger index={2} label="Sales per sq ft" value={year.per_sqft == null ? "not read" : `Rs ${Math.round(year.per_sqft).toLocaleString("en-IN")}`} formula="Year's sales / average area" />
                <StatTile ledger index={3} label="MIS against audited revenue" value={pct(year.vs_audited)} formula={year.basis ? `${year.basis} revenue from operations` : "No audited year on file"} />
              </div>
            </>
          )}
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.2rem", margin: "1.6rem 0 0.8rem" }}>Sales and stores trading by month</h2>
          <ColumnChart data={recent.map((r) => ({ label: r.label, date: `${r.month}-01`, value: amt(r.sales) }))} seriesLabel="Sales, all stores" ariaLabel="Store MIS sales by month" unitHeader={unit} amountDecimals={2} />
          {s.years.some((y) => y.sssg != null) && (
            <LineChart xLabels={s.years.map((y) => y.label)} series={[{ id: "sssg", label: "Same-store growth", values: s.years.map((y) => y.sssg) }]} kind="percent" ariaLabel="Same-store growth by year" />
          )}
          {year && (
            <DataTable<StoreRank>
              columns={[
                { key: "s", header: "Store", value: (r) => (r.lfl ? r.store : `${r.store} (new or part year)`) },
                { key: "v", header: `Sales ${year.label}`, unit, value: (r) => amt(r.sales), format: fmt },
                { key: "g", header: "Growth (like-for-like)", value: (r) => r.growth, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
                { key: "p", header: "Sales per sq ft", unit: "Rs", value: (r) => r.per_sqft, format: (v) => Math.round(v).toLocaleString("en-IN"), heat: "higher" },
                { key: "sh", header: "Share", value: (r) => r.share, format: (v) => `${(v * 100).toFixed(1)}%` },
              ]}
              rows={year.ranking}
              rowKey={(r) => r.store}
              ariaLabel={`Stores ranked by sales, ${year.label}`}
              csvName={`${workspace.company_name}-stores-${year.label}`}
            />
          )}
          <DataTable<StoreYear>
            columns={[
              { key: "y", header: "Year", value: (y) => (y.complete ? y.label : `${y.label} (${y.months} months)`) },
              { key: "s", header: "Sales", unit, value: (y) => amt(y.sales), format: fmt },
              { key: "n", header: "Stores at end", value: (y) => y.stores_end, format: (v) => String(v) },
              { key: "a", header: "Area at end", unit: "sq ft", value: (y) => y.area_end, format: (v) => v.toLocaleString("en-IN") },
              { key: "l", header: "Like-for-like stores", value: (y) => y.lfl_stores, format: (v) => String(v) },
              { key: "g", header: "Same-store growth", value: (y) => y.sssg, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
              { key: "au", header: "Audited revenue", unit, value: (y) => amt(y.audited_revenue), format: fmt },
            ]}
            rows={s.years}
            rowKey={(y) => String(y.fy)}
            ariaLabel="Store MIS by year"
            csvName={`${workspace.company_name}-store-mis-years`}
          />
        </>
      )}
      <FindingsList title="Store MIS findings" findings={s.findings} />
      <SavedDocs noun="MIS files" state={mis} canWrite={canWrite} />
    </div>
  );
}
