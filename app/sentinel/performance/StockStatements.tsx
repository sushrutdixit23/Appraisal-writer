"use client";

// Sentinel - the Stock and drawing power tab: monthly stock statements (the borrower's own figures for its bank), with
// stock by kind, debtors ageing, drawing power used, and the checks against audited inventory and GST turnover.

import { useState } from "react";
import { useDisplayUnit } from "../lib/displayUnit";
import type { FacilityRow } from "../lib/facilities";
import { ownFromCrore } from "../lib/performance/display";
import { buildGstMonthly } from "../lib/performance/monthly";
import { buildStockMonthly, type StockRow } from "../lib/performance/stock";
import { ColumnChart } from "../lib/viz/ColumnChart";
import { DataTable } from "../lib/viz/DataTable";
import { LineChart } from "../lib/viz/LineChart";
import { StatTile } from "../lib/viz/StatTile";
import { SERIF, T } from "../lib/theme";
import type { FinancialStatement, Workspace } from "../lib/types";
import { DocUploader, FindingsList, NotSetUp, SavedDocs, useDocuments } from "./DocUpload";
import { FacilityTerms } from "./FacilityTerms";

const pct = (v: number | null) => (v == null ? "not read" : `${(v * 100).toFixed(1)}%`);

export function StockStatements({ workspace, statements, canWrite }: { workspace: Workspace; statements: FinancialStatement[]; canWrite: boolean }) {
  const du = useDisplayUnit();
  const stock = useDocuments(workspace.id, "stock_statement");
  const gst = useDocuments(workspace.id, "gstr3b");
  const [facilities, setFacilities] = useState<FacilityRow[]>([]);
  if (!stock.setUp) return <NotSetUp what="Stock statements" />;

  const fyStart = workspace.fiscal_year_start_month ?? 4;
  const series = gst.facts.length ? buildGstMonthly(gst.facts, fyStart).series : null;
  const s = buildStockMonthly(stock.facts, workspace, statements, series, facilities);
  const worked = s.rows.some((r) => r.dp_worked != null);
  const fromCr = ownFromCrore(du, workspace.currency_unit);
  const amt = (rupees: number | null) => (rupees == null ? null : fromCr(rupees / 1e7));
  const unit = du.ownLabel(workspace.currency_unit);
  const fmt = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const last = [...s.rows].reverse().find((r) => r.stock_total != null) ?? null;
  const recent = s.rows.slice(-24);

  return (
    <div>
      {canWrite && (
        <DocUploader
          state={stock}
          label="Add stock statements (Excel or CSV, one month or several side by side)"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          testid="stock"
          noun="statement"
          describe={(b) => {
            const total = b.facts.filter((f) => f.metric === "stock_total" && f.value != null);
            return `${String(b.summary.months ?? "")}, in ${String(b.summary.unit ?? "")}, total stock ${total.length ? total.map((f) => `Rs ${Math.round(f.value!).toLocaleString("en-IN")}`).join(", ") : "not read"}${b.findings.some((f) => f.state === "finding") ? ", with findings" : ""}`;
          }}
        />
      )}
      {stock.error && <p style={{ color: T.oxblood }}>{stock.error}</p>}
      <FacilityTerms workspaceId={workspace.id} canWrite={canWrite} onChange={setFacilities} />
      <p style={{ color: T.inkSoft, fontSize: "0.86rem", maxWidth: 760, marginTop: "0.8rem" }}>Stock statements are the borrower&apos;s own, unaudited figures. Sentinel reads them by row label, so check the preview against the bank&apos;s copy before saving.</p>

      {!s.rows.length ? (
        <p style={{ color: T.inkSoft, marginTop: "1rem", maxWidth: 720 }}>No stock statements saved yet. The year-end month is compared with audited inventory; months with GST returns on file are compared with GST turnover.</p>
      ) : (
        <>
          {last && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.8rem", marginTop: "1.2rem" }}>
              <StatTile ledger index={0} label={`Stock, ${last.label}`} value={`${fmt(amt(last.stock_total)!)} ${unit}`} formula="Borrower's stock statement" />
              <StatTile ledger index={1} label="Drawing power used" value={pct(last.dp_used)} formula="Outstanding / drawing power" />
              <StatTile ledger index={2} label="Debtors over 90 days" value={pct(last.over_90_share)} formula="Over 90 days / all debtors" />
              <StatTile ledger index={3} label="Stock in days of the month's sales" value={last.stock_days_of_sales == null ? "not read" : `${last.stock_days_of_sales} days`} formula="Stock / month's sales x days in month" />
            </div>
          )}
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Stock by month</h2>
          <ColumnChart data={recent.map((r) => ({ label: r.label, date: `${r.month}-01`, value: amt(r.stock_total) }))} seriesLabel="Total stock" ariaLabel="Stock by month" unitHeader={unit} amountDecimals={2} />
          {recent.some((r) => r.dp_used != null) && (
            <>
              <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Drawing power used</h2>
              <LineChart xLabels={recent.map((r) => r.label)} xDates={recent.map((r) => `${r.month}-01`)} series={[{ id: "dp", label: "Outstanding / drawing power", values: recent.map((r) => r.dp_used) }]} kind="percent" ariaLabel="Drawing power used by month" />
            </>
          )}
          <DataTable<StockRow>
            columns={[
              { key: "m", header: "Month", value: (r) => r.label },
              { key: "s", header: "Stock", unit, value: (r) => amt(r.stock_total), format: fmt },
              { key: "d", header: "Debtors", unit, value: (r) => amt(r.receivables), format: fmt },
              { key: "o", header: "Over 90 days", value: (r) => r.over_90_share, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "lower" },
              { key: "c", header: "Creditors", unit, value: (r) => amt(r.creditors), format: fmt },
              { key: "sa", header: "Sales (statement)", unit, value: (r) => amt(r.sales), format: fmt },
              { key: "g", header: "GST turnover", unit, value: (r) => amt(r.gst_turnover), format: fmt },
              { key: "dp", header: "Drawing power", unit, value: (r) => amt(r.drawing_power), format: fmt },
              { key: "ou", header: "Outstanding", unit, value: (r) => amt(r.outstanding), format: fmt },
              { key: "u", header: "DP used", value: (r) => r.dp_used, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "lower" },
              ...(worked ? [
                { key: "w", header: "DP worked out", unit, value: (r: StockRow) => amt(r.dp_worked), format: fmt },
                { key: "wu", header: "DP to use", unit, value: (r: StockRow) => amt(r.dp_to_use), format: fmt },
                { key: "wg", header: "Borrower's DP over working", value: (r: StockRow) => r.dp_gap, format: (v: number) => `${(v * 100).toFixed(1)}%`, heat: "lower" as const },
              ] : []),
            ]}
            rows={s.rows}
            rowKey={(r) => r.month}
            ariaLabel="Stock statements by month"
            csvName={`${workspace.company_name}-stock-statements`}
          />
          {s.years.length > 0 && (
            <p style={{ fontSize: "0.9rem", color: T.ink }}>
              Year-end statement against audited inventory: {s.years.map((y) => `${y.label} ${y.gap_pct == null ? "not compared" : `${pct(y.gap_pct)} (${y.basis})`}`).join("; ")}.
            </p>
          )}
        </>
      )}
      <FindingsList title="Stock statement findings" findings={s.findings} />
      <SavedDocs noun="Statements" state={stock} canWrite={canWrite} />
    </div>
  );
}
