"use client";

// Sentinel - the Cash and routing tab: bank statement exports, totalled by month across accounts, with receipts from
// customers against GST sales (routing), cash withdrawals, returned cheques and mandates, and money from lenders. Below them, account
// conduct: the cash credit and overdraft accounts day by day against the limits and drawing power (lib/performance/conduct.ts).

import { useDisplayUnit } from "../lib/displayUnit";
import { buildBankMonthly, type BankRow } from "../lib/performance/bank";
import { statementDays, type ConductMonth, type StatementDays } from "../lib/performance/conduct";
import { buildStockMonthly } from "../lib/performance/stock";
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
import { useFacilities } from "./FacilityTerms";

const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
const pct = (v: number | null) => (v == null ? "not read" : `${(v * 100).toFixed(1)}%`);

export function BankStatements({ workspace, canWrite }: { workspace: Workspace; canWrite: boolean }) {
  const du = useDisplayUnit();
  const bank = useDocuments(workspace.id, "bank_statement");
  const gst = useDocuments(workspace.id, "gstr3b");
  const stock = useDocuments(workspace.id, "stock_statement");
  const facilities = useFacilities(workspace.id);
  if (!bank.setUp) return <NotSetUp what="Bank statements" />;

  const fyStart = workspace.fiscal_year_start_month ?? 4;
  let sales: Monthly | null = null;
  if (gst.facts.length) {
    const g = buildGstMonthly(gst.facts, fyStart);
    sales = new Map(g.rows.map((r) => [r.month, r.sales_incl_tax]));
  }
  const dp = new Map(stock.facts.length ? buildStockMonthly(stock.facts, workspace, [], null, facilities).rows.map((r) => [r.month, r.dp_to_use]) : []);
  const days = bank.docs.map((d) => statementDays(d.read_summary?.summary, d.created_at)).filter((d): d is StatementDays => d != null);
  const b = buildBankMonthly(bank.facts, fyStart, sales, bank.docs.length ? { statements: days, facilities, dp, bank_docs: bank.docs.length } : null);
  const conductMonths = (b.conduct?.months ?? []).filter((m) => m.days_known > 0).slice(-24);
  const latestDay = [...(b.conduct?.days ?? [])].reverse().find((d) => d.known) ?? null;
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
          {conductMonths.length > 0 && (
            <>
              <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", margin: "2rem 0 0.8rem" }}>Account conduct</h2>
              <p style={{ color: T.inkSoft, fontSize: "0.86rem", maxWidth: 760 }}>
                The accounts that run in debit ({b.conduct!.accounts.join(", ")}), added together and set day by day against the lower of the working capital limits and drawing power. SMA-1 and SMA-2 follow para 15 of RBI&apos;s stressed assets directions; out of order follows para 5(7) of its IRACP directions. This reads the statements on file, not the bank&apos;s own day-end run.
              </p>
              {latestDay && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.8rem", margin: "0.8rem 0 1rem" }}>
                  <StatTile ledger index={0} label={`Status on ${latestDay.date}`} value={latestDay.status ?? "no limit entered"} formula="Worst of SMA, out of order and regular on the last day on file" />
                  <StatTile ledger index={1} label="Drawn" value={latestDay.drawn == null ? "not read" : `${fmt(amt(latestDay.drawn)!)} ${unit}`} formula="Debit balances added together" />
                  <StatTile ledger index={2} label="Line" value={latestDay.line == null ? "no limit" : `${fmt(amt(latestDay.line)!)} ${unit}`} formula={latestDay.line_basis === "limit" ? "Sanctioned limit (no drawing power for the month)" : "Lower of limit and drawing power"} />
                  <StatTile ledger index={3} label="Days above the line" value={String(latestDay.over_days)} formula="Running, as RBI counts them" />
                </div>
              )}
              <DataTable<ConductMonth>
                columns={[
                  { key: "m", header: "Month", value: (r) => (r.days_known < daysIn(r.month) ? `${r.label} (${r.days_known} days)` : r.label) },
                  { key: "pk", header: "Peak drawn", unit, value: (r) => amt(r.peak_drawn), format: fmt },
                  { key: "ln", header: "Line at month end", unit, value: (r) => amt(r.line_at_end), format: fmt },
                  { key: "do", header: "Days above", value: (r) => (r.line_at_end == null ? null : r.days_over), format: (v) => String(v), heat: "lower" },
                  { key: "lo", header: "Longest run", value: (r) => (r.line_at_end == null ? null : r.longest_over), format: (v) => String(v), heat: "lower" },
                  { key: "cr", header: "Credits", unit, value: (r) => amt(r.credits), format: fmt },
                  { key: "in", header: "Interest charged", unit, value: (r) => amt(r.interest), format: fmt },
                  { key: "st", header: "Status", value: (r) => r.status ?? "-" },
                ]}
                rows={conductMonths}
                rowKey={(r) => r.month}
                ariaLabel="Account conduct by month"
                csvName={`${workspace.company_name}-account-conduct`}
              />
            </>
          )}
        </>
      )}
      <FindingsList title="Bank statement findings" findings={b.findings} />
      <SavedDocs noun="Statements" state={bank} canWrite={canWrite} />
    </div>
  );
}
