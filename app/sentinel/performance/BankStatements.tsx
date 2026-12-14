"use client";

// Sentinel - the Cash and routing tab: bank statement exports, totalled by month across accounts, with receipts from
// customers against GST sales (routing), cash withdrawals, returned cheques and mandates, and money from lenders.

import { useDisplayUnit } from "../lib/displayUnit";
import { buildBankMonthly, type BankRow } from "../lib/performance/bank";
import { ownFromCrore } from "../lib/performance/display";
import { buildGstMonthly } from "../lib/performance/monthly";
import type { Monthly } from "../lib/performance/series";
import { ColumnChart } from "../lib/viz/ColumnChart";
import { DataTable } from "../lib/viz/DataTable";
import { LineChart } from "../lib/viz/LineChart";
import { StatTile } from "../lib/viz/StatTile";
import { SERIF, T } from "../lib/theme";
import type { Workspace } from "../lib/types";
import { DocUploader, FindingsList, NotSetUp, SavedDocs, useDocuments } from "./DocUpload";

const pct = (v: number | null) => (v == null ? "not read" : `${(v * 100).toFixed(1)}%`);

export function BankStatements({ workspace, canWrite }: { workspace: Workspace; canWrite: boolean }) {
  const du = useDisplayUnit();
  const bank = useDocuments(workspace.id, "bank_statement");
  const gst = useDocuments(workspace.id, "gstr3b");
  if (!bank.setUp) return <NotSetUp what="Bank statements" />;

  const fyStart = workspace.fiscal_year_start_month ?? 4;
  let sales: Monthly | null = null;
  if (gst.facts.length) {
    const g = buildGstMonthly(gst.facts, fyStart);
    sales = new Map(g.rows.map((r) => [r.month, r.sales_incl_tax]));
  }
  const b = buildBankMonthly(bank.facts, fyStart, sales);
  const fromCr = ownFromCrore(du, workspace.currency_unit);
  const amt = (rupees: number | null) => (rupees == null ? null : fromCr(rupees / 1e7));
  const unit = du.ownLabel(workspace.currency_unit);
  const fmt = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const whole = b.rows.filter((r) => !r.part_month);
  const recent = b.rows.slice(-24);
  const routed = whole.filter((r) => r.routing != null);
  const avgRouting = routed.length ? routed.reduce((s, r) => s + r.customer_credits!, 0) / routed.reduce((s, r) => s + r.gst_sales_incl_tax!, 0) : null;
  const lastYear = b.years.at(-1) ?? null;

  return (
    <div>
      {canWrite && (
        <DocUploader
          state={bank}
          label="Add bank statements (Excel, CSV or text PDF from net banking)"
          accept=".xlsx,.csv,.pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/pdf"
          testid="bank"
          noun="statement"
          describe={(d) => `${String(d.summary.bank ?? "Bank not named")}, account ${String(d.summary.account ?? "")}, ${String(d.summary.from ?? "")} to ${String(d.summary.to ?? "")}, ${String(d.summary.transactions ?? 0)} transactions${d.findings.some((f) => f.state === "finding") ? ", with findings" : ""}`}
        />
      )}
      {bank.error && <p style={{ color: T.oxblood }}>{bank.error}</p>}
      <p style={{ color: T.inkSoft, fontSize: "0.86rem", maxWidth: 760, marginTop: "0.8rem" }}>Sentinel sorts each transaction by its narration (receipts, lenders, own transfers, cash, reversals). That split is a reading of the words, not the bank&apos;s own coding, so check the flagged rows.</p>

      {!b.rows.length ? (
        <p style={{ color: T.inkSoft, marginTop: "1rem", maxWidth: 720 }}>No bank statements saved yet. With GST returns on file, receipts from customers are compared with GST sales each month.</p>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.8rem", marginTop: "1.2rem" }}>
            <StatTile ledger index={0} label="Sales routing" value={pct(avgRouting)} formula="Receipts from customers / GST sales incl. tax, whole months" />
            <StatTile ledger index={1} label={`Cash withdrawals${lastYear ? `, ${lastYear.label}` : ""}`} value={pct(lastYear?.cash_pct ?? null)} formula="Cash withdrawals / all debits" />
            <StatTile ledger index={2} label="Own returns" value={String(b.rows.reduce((s, r) => s + r.bounces_own, 0))} formula="Borrower's cheques or mandates returned" />
            <StatTile ledger index={3} label="Accounts on file" value={String(b.accounts.length)} formula={b.accounts.map((a) => a.key).join(", ")} />
          </div>
          <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Receipts from customers by month</h2>
          <ColumnChart data={recent.map((r) => ({ label: r.label, date: `${r.month}-01`, value: amt(r.customer_credits) }))} seriesLabel="Receipts from customers" ariaLabel="Receipts from customers by month" unitHeader={unit} amountDecimals={2} />
          {recent.some((r) => r.routing != null) && (
            <>
              <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Sales routing</h2>
              <LineChart xLabels={recent.map((r) => r.label)} xDates={recent.map((r) => `${r.month}-01`)} series={[{ id: "routing", label: "Receipts / GST sales incl. tax", values: recent.map((r) => r.routing) }]} kind="percent" ariaLabel="Sales routing by month" />
            </>
          )}
          <DataTable<BankRow>
            columns={[
              { key: "m", header: "Month", value: (r) => (r.part_month ? `${r.label} (part)` : r.label) },
              { key: "cr", header: "All credits", unit, value: (r) => amt(r.credits), format: fmt },
              { key: "cu", header: "From customers", unit, value: (r) => amt(r.customer_credits), format: fmt },
              { key: "le", header: "From lenders", unit, value: (r) => amt(r.lender_credits), format: fmt },
              { key: "g", header: "GST sales incl. tax", unit, value: (r) => amt(r.gst_sales_incl_tax), format: fmt },
              { key: "ro", header: "Routing", value: (r) => r.routing, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "higher" },
              { key: "db", header: "Debits", unit, value: (r) => amt(r.debits), format: fmt },
              { key: "ca", header: "Cash out", value: (r) => r.cash_pct, format: (v) => `${(v * 100).toFixed(1)}%`, heat: "lower" },
              { key: "bo", header: "Own returns", value: (r) => r.bounces_own, format: (v) => String(v), heat: "lower" },
              { key: "cl", header: "Closing balance", unit, value: (r) => amt(r.closing_balance), format: fmt },
            ]}
            rows={b.rows}
            rowKey={(r) => r.month}
            ariaLabel="Bank statements by month"
            csvName={`${workspace.company_name}-bank-statements`}
          />
        </>
      )}
      <FindingsList title="Bank statement findings" findings={b.findings} />
      <SavedDocs noun="Statements" state={bank} canWrite={canWrite} />
    </div>
  );
}
