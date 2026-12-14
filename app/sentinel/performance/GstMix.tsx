"use client";

// Sentinel - the Mix and buyers tab: GSTR-1 returns, with sales split by kind, the largest buyers, HSN lines and states,
// credit notes, and GSTR-1 against GSTR-3B for the same GSTIN and month.

import { useState } from "react";
import { useDisplayUnit } from "../lib/displayUnit";
import { ownFromCrore } from "../lib/performance/display";
import { buildGstr1Monthly, type Gstr1Row, type Ranked } from "../lib/performance/gstr1";
import { ColumnChart } from "../lib/viz/ColumnChart";
import { DataTable } from "../lib/viz/DataTable";
import { LineChart } from "../lib/viz/LineChart";
import { Segmented } from "../lib/viz/Segmented";
import { StatTile } from "../lib/viz/StatTile";
import { SERIF, T } from "../lib/theme";
import type { Workspace } from "../lib/types";
import { DocUploader, FindingsList, NotSetUp, SavedDocs, useDocuments } from "./DocUpload";

const pct = (v: number | null) => (v == null ? "not read" : `${(v * 100).toFixed(1)}%`);
type View = "buyers" | "hsn" | "states";

export function GstMix({ workspace, canWrite }: { workspace: Workspace; canWrite: boolean }) {
  const du = useDisplayUnit();
  const g1 = useDocuments(workspace.id, "gstr1");
  const g3 = useDocuments(workspace.id, "gstr3b");
  const [view, setView] = useState<View>("buyers");
  if (!g1.setUp) return <NotSetUp what="GSTR-1 returns" />;

  const m = buildGstr1Monthly(g1.facts, g3.facts, workspace.fiscal_year_start_month ?? 4);
  const fromCr = ownFromCrore(du, workspace.currency_unit);
  const amt = (rupees: number | null) => (rupees == null ? null : fromCr(rupees / 1e7));
  const unit = du.ownLabel(workspace.currency_unit);
  const fmt = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const year = m.years.at(-1) ?? null;
  const recent = m.rows.slice(-24);
  const ranked: Ranked[] = year ? (view === "buyers" ? year.buyers : view === "hsn" ? year.hsn : year.states) : [];

  return (
    <div>
      {canWrite && (
        <DocUploader
          state={g1}
          label="Add GSTR-1 returns (JSON from the GST portal)"
          accept=".json,application/json"
          testid="gstr1"
          noun="return"
          describe={(d) => `${String(d.summary.gstin ?? "")}, ${String(d.summary.month ?? `${d.summary.returns ?? ""} returns`)}${d.summary.b2b_buyers != null ? `, ${String(d.summary.b2b_buyers)} B2B buyers` : ""}${d.findings.some((f) => f.state === "finding") ? ", with findings" : ""}`}
        />
      )}
      {g1.error && <p style={{ color: T.oxblood }}>{g1.error}</p>}

      {!m.rows.length ? (
        <p style={{ color: T.inkSoft, marginTop: "1rem", maxWidth: 720 }}>No GSTR-1 returns saved yet. With GSTR-3B on file for the same months, the two are compared GSTIN by GSTIN.</p>
      ) : (
        <>
          {year && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.8rem", marginTop: "1.2rem" }}>
              <StatTile ledger index={0} label={`Ten largest buyers, ${year.label}`} value={pct(year.top10_share)} formula="Their taxable value / all taxable value" />
              <StatTile ledger index={1} label="B2C share" value={pct(year.b2c_share)} formula="B2C taxable / B2B + B2C taxable" />
              <StatTile ledger index={2} label="Credit notes" value={pct(year.credit_note_pct)} formula="Credit notes / gross taxable value" />
              <StatTile ledger index={3} label="Months on file" value={String(year.months)} formula={`${year.label}`} />
            </div>
          )}
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Taxable sales by month</h2>
          <ColumnChart data={recent.map((r) => ({ label: r.label, date: `${r.month}-01`, value: amt(r.domestic_net + r.exports) }))} seriesLabel="Taxable sales less credit notes" ariaLabel="GSTR-1 taxable sales by month" unitHeader={unit} amountDecimals={2} />
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>B2C share and GSTR-1 against GSTR-3B</h2>
          <LineChart
            xLabels={recent.map((r) => r.label)}
            xDates={recent.map((r) => `${r.month}-01`)}
            series={[
              { id: "b2c", label: "B2C share", values: recent.map((r) => r.b2c_share) },
              { id: "vs3b", label: "GSTR-1 above GSTR-3B", values: recent.map((r) => r.vs_3b) },
            ]}
            kind="percent"
            ariaLabel="B2C share and GSTR-1 against GSTR-3B by month"
          />
          {year && (
            <>
              <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Largest in {year.label}</h2>
              <Segmented options={[{ value: "buyers", label: "Buyers (GSTIN)" }, { value: "hsn", label: "HSN lines" }, { value: "states", label: "Place of supply" }]} value={view} onChange={setView} ariaLabel="Ranking" />
              <DataTable<Ranked>
                columns={[
                  { key: "k", header: view === "buyers" ? "Buyer GSTIN" : view === "hsn" ? "HSN" : "State", value: (r) => r.label },
                  { key: "v", header: "Taxable value", unit, value: (r) => amt(r.value), format: fmt },
                  { key: "s", header: "Share of sales", value: (r) => r.share, format: (v) => `${(v * 100).toFixed(1)}%` },
                ]}
                rows={ranked}
                rowKey={(r) => r.key}
                ariaLabel={`Largest ${view} in ${year.label}`}
                csvName={`${workspace.company_name}-gstr1-${view}-${year.label}`}
              />
            </>
          )}
          <DataTable<Gstr1Row>
            columns={[
              { key: "m", header: "Month", value: (r) => r.label },
              { key: "b", header: "B2B", unit, value: (r) => amt(r.b2b), format: fmt },
              { key: "c", header: "B2C", unit, value: (r) => amt(r.b2c), format: fmt },
              { key: "e", header: "Exports", unit, value: (r) => amt(r.exports), format: fmt },
              { key: "cn", header: "Credit notes", unit, value: (r) => amt(r.credit_notes), format: fmt },
              { key: "n", header: "Domestic, net", unit, value: (r) => amt(r.domestic_net), format: fmt },
              { key: "g3", header: "GSTR-3B 3.1 (a)", unit, value: (r) => amt(r.gstr3b_taxable), format: fmt },
              { key: "d", header: "GSTR-1 vs 3B", value: (r) => r.vs_3b, format: (v) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%` },
              { key: "am", header: "Amended later (revised value)", unit, value: (r) => (r.amended_later == null ? null : amt(r.amended_later)), format: fmt },
              { key: "ams", header: "Amended share", value: (r) => r.amended_share, format: (v) => `${(v * 100).toFixed(1)}%` },
            ]}
            rows={m.rows}
            rowKey={(r) => r.month}
            ariaLabel="GSTR-1 by month"
            csvName={`${workspace.company_name}-gstr1-monthly`}
          />
        </>
      )}
      <FindingsList title="GSTR-1 findings" findings={m.findings} />
      <SavedDocs noun="Returns" state={g1} canWrite={canWrite} />
    </div>
  );
}
