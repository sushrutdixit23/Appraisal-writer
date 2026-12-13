// Sentinel - stock statements over time: stock by kind, debtors and their ageing, creditors, drawing power against the
// outstanding, and two cross-checks from docs/performance/THRESHOLDS.md: the year-end statement against audited inventory,
// and the statements' sales against GST turnover for the same months. Stock statement figures are the borrower's own and
// unaudited; every finding says which side each number came from.

import { fiscalYearOfMonth, monthLabel } from "../docs/facts";
import type { DocFinding } from "../docs/types";
import type { FinancialStatement, Workspace } from "../types";
import { toCrore } from "../units";
import type { StoredFact } from "./monthly";
import type { Monthly } from "./series";
import { PERF_THRESHOLDS as T, STARTING_ASSUMPTION } from "./thresholds";
import { DP_GAP, workDrawingPower, type FacilityRow } from "../facilities";

export type StockRow = {
  month: string;
  label: string;
  stock_total: number | null; // rupees
  raw_material: number | null;
  wip: number | null;
  finished_goods: number | null;
  stock_in_trade: number | null;
  receivables: number | null;
  receivables_over_90: number | null;
  over_90_share: number | null;
  creditors: number | null;
  sales: number | null;
  purchases: number | null;
  drawing_power: number | null;
  limit: number | null;
  outstanding: number | null;
  dp_used: number | null; // outstanding / drawing power
  stock_days_of_sales: number | null; // stock / the month's sales x days in the month
  gst_turnover: number | null;
  // Drawing power worked out from the facility terms the analyst entered (lib/facilities.ts); all null when none are entered.
  receivables_upto_90: number | null;
  margin_stock: number | null;
  margin_receivables: number | null;
  deduct_creditors: boolean | null;
  paid_stock: number | null;
  dp_worked: number | null;
  sanctioned_limit: number | null; // working capital limits in force, summed
  dp_to_use: number | null; // the lower of dp_worked and sanctioned_limit
  dp_gap: number | null; // borrower's drawing power / dp_worked - 1
  over_dp_to_use: number | null; // outstanding - dp_to_use; positive means drawn beyond it
  dp_note: string | null; // why there is no working, when terms are entered but a figure is missing
};

export type StockYear = { fy: number; label: string; month: string; statement_stock: number | null; audited_inventory: number | null; gap_pct: number | null; basis: string | null };

export type StockMonthly = { rows: StockRow[]; years: StockYear[]; findings: DocFinding[] };

const daysIn = (key: string) => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).getUTCDate();
const rs = (v: number) => `Rs ${Math.round(v).toLocaleString("en-IN")}`;
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const sev = (gap: number, t: { medium: number; high: number }) => (Math.abs(gap) > t.high ? "high" : Math.abs(gap) > t.medium ? "medium" : null);

export function buildStockMonthly(
  facts: StoredFact[],
  ws: Pick<Workspace, "id" | "currency_unit" | "fiscal_year_start_month">,
  statements: FinancialStatement[],
  gst: Monthly | null,
  facilities: FacilityRow[] = [],
): StockMonthly {
  const fyStart = ws.fiscal_year_start_month ?? 4;
  // The later save wins when two statements give the same month (a revised statement replaces the first).
  const byMonth = new Map<string, Map<string, { value: number | null; saved: string }>>();
  for (const f of facts) {
    if (f.grain !== "month" || f.dimension_type !== "total") continue;
    const key = f.period_start.slice(0, 7);
    const m = byMonth.get(key) ?? new Map();
    const prev = m.get(f.metric);
    const saved = f.saved_at ?? "";
    if (!prev || saved >= prev.saved) m.set(f.metric, { value: f.value, saved });
    byMonth.set(key, m);
  }
  const rows: StockRow[] = [...byMonth.keys()].sort().map((month) => {
    const m = byMonth.get(month)!;
    const g = (k: string) => m.get(k)?.value ?? null;
    const stock = g("stock_total"), sales = g("ss_sales"), dp = g("dp_drawing_power"), out = g("dp_outstanding"), rec = g("receivables_total"), over = g("receivables_over_90");
    const w = workDrawingPower({ stock_total: stock, creditors: g("creditors_total"), receivables: rec, receivables_over_90: over, receivables_upto_90: g("receivables_upto_90") }, month, facilities);
    return {
      month, label: monthLabel(month), stock_total: stock, raw_material: g("stock_raw_material"), wip: g("stock_wip"), finished_goods: g("stock_finished_goods"), stock_in_trade: g("stock_in_trade"),
      receivables: rec, receivables_over_90: over, over_90_share: rec && over != null && rec > 0 ? over / rec : null, creditors: g("creditors_total"),
      sales, purchases: g("ss_purchases"), drawing_power: dp, limit: g("dp_limit"), outstanding: out, dp_used: dp && out != null && dp > 0 ? out / dp : null,
      stock_days_of_sales: stock != null && sales && sales > 0 ? Math.round((stock / sales) * daysIn(month) * 10) / 10 : null,
      gst_turnover: gst?.get(month) ?? null,
      receivables_upto_90: w.receivables_upto_90 ?? g("receivables_upto_90"), margin_stock: w.margin_stock, margin_receivables: w.margin_receivables, deduct_creditors: w.deduct_creditors,
      paid_stock: w.paid_stock, dp_worked: w.dp_worked, sanctioned_limit: w.sanctioned_limit, dp_to_use: w.dp_to_use,
      dp_gap: dp != null && w.dp_worked != null && w.dp_worked > 0 ? dp / w.dp_worked - 1 : null,
      over_dp_to_use: out != null && w.dp_to_use != null ? out - w.dp_to_use : null, dp_note: w.note,
    };
  });
  const findings: DocFinding[] = [];

  // Outstanding above drawing power, any month.
  const over = rows.filter((r) => r.dp_used != null && r.dp_used > 1);
  const both = rows.filter((r) => r.dp_used != null);
  if (both.length) {
    findings.push(over.length
      ? { id: "stock.dp_over", state: "finding", severity: "high", title: `Outstanding above drawing power in ${over.length} month${over.length === 1 ? "" : "s"}`, detail: over.map((r) => `${r.label}: ${rs(r.outstanding!)} against ${rs(r.drawing_power!)}`).join("; ") + ". As the borrower's statements give them.", source_ref: "stock statements" }
      : { id: "stock.dp_over", state: "clean", severity: "info", title: "Outstanding within drawing power in every month on file", detail: `${both.length} months with both figures.`, source_ref: "stock statements" });
  }

  // Sentinel's own working against the borrower's figure, and the outstanding against the drawing power to use (only with terms entered).
  const worked = rows.filter((r) => r.dp_worked != null);
  if (facilities.length) {
    const gapNote = `${STARTING_ASSUMPTION}: borrower's figure above Sentinel's working by more than ${pct(DP_GAP.medium)} medium, ${pct(DP_GAP.high)} high`;
    const terms = (r: StockRow) => `stock margin ${pct(r.margin_stock!)}${r.margin_receivables != null ? `, debtors up to 90 days at ${pct(r.margin_receivables)} margin` : ", debtors not counted"}${r.deduct_creditors ? ", creditors deducted" : ""}`;
    if (!worked.length) {
      const why = rows.find((r) => r.dp_note)?.dp_note;
      findings.push({ id: "stock.dp_worked", state: "not_read", severity: "info", title: "Drawing power not worked out from the facility terms", detail: why ?? "No working capital facility with terms is in force for the months on file.", source_ref: "facility terms; stock statements" });
    } else {
      const high = worked.filter((r) => r.dp_gap != null && r.dp_gap > DP_GAP.medium);
      const top = high.reduce((a, r) => Math.max(a, r.dp_gap!), 0);
      findings.push(high.length
        ? { id: "stock.dp_worked", state: "finding", severity: top > DP_GAP.high ? "high" : "medium", title: `The borrower's drawing power is above Sentinel's working in ${high.length} month${high.length === 1 ? "" : "s"}`, detail: high.map((r) => `${r.label}: borrower ${rs(r.drawing_power!)}, worked ${rs(r.dp_worked!)} (${pct(r.dp_gap!)} above; ${terms(r)})`).join("; ") + ". The working uses the terms entered on the facility; check them against the sanction letter before reading this as an overstatement.", source_ref: "facility terms; stock statements", threshold_note: gapNote }
        : { id: "stock.dp_worked", state: "clean", severity: "info", title: "The borrower's drawing power agrees with Sentinel's working", detail: `${worked.length} month${worked.length === 1 ? "" : "s"} worked out; none more than ${pct(DP_GAP.medium)} above.`, source_ref: "facility terms; stock statements", threshold_note: gapNote });
      const drawn = worked.filter((r) => r.over_dp_to_use != null);
      const beyond = drawn.filter((r) => r.over_dp_to_use! > 0);
      if (drawn.length) {
        findings.push(beyond.length
          ? { id: "stock.over_dp_worked", state: "finding", severity: "high", title: `Outstanding above the drawing power to use in ${beyond.length} month${beyond.length === 1 ? "" : "s"}`, detail: beyond.map((r) => `${r.label}: ${rs(r.outstanding!)} against ${rs(r.dp_to_use!)} (the lower of worked drawing power and the ${rs(r.sanctioned_limit!)} limit)`).join("; ") + ". Drawing power to use is Sentinel's working from the facility terms, not the borrower's figure.", source_ref: "facility terms; stock statements" }
          : { id: "stock.over_dp_worked", state: "clean", severity: "info", title: "Outstanding within the drawing power to use in every month worked out", detail: `${drawn.length} month${drawn.length === 1 ? "" : "s"} with the outstanding and a worked drawing power.`, source_ref: "facility terms; stock statements" });
      }
    }
  }

  // Year-end statement against audited inventory.
  const fy = statements.filter((s) => s.workspace_id === ws.id && s.period_type === "FY");
  const years: StockYear[] = [];
  for (const end of [...new Set(fy.map((s) => s.period_end_date))].sort()) {
    const month = end.slice(0, 7);
    const row = rows.find((r) => r.month === month);
    if (!row) continue;
    const s = fy.find((x) => x.period_end_date === end && x.basis === "standalone") ?? fy.find((x) => x.period_end_date === end)!;
    const audited = s.inventory == null ? null : toCrore(s.inventory, ws.currency_unit) * 1e7;
    const gap = row.stock_total != null && audited && audited > 0 ? row.stock_total / audited - 1 : null;
    years.push({ fy: fiscalYearOfMonth(month, fyStart), label: s.period_label, month, statement_stock: row.stock_total, audited_inventory: audited, gap_pct: gap, basis: s.basis });
    const id = `stock.vs_audited.${s.period_label}`;
    const note = `${STARTING_ASSUMPTION}: above ${pct(T.stockVsAudited.medium)} medium, above ${pct(T.stockVsAudited.high)} high`;
    if (gap == null) {
      findings.push({ id, state: "not_read", severity: "info", title: `${s.period_label}: year-end stock statement against audited inventory not compared`, detail: row.stock_total == null ? `The ${row.label} statement gives no total stock.` : `The ${s.basis} statement has no inventory.`, source_ref: null });
      continue;
    }
    const level = sev(gap, T.stockVsAudited);
    findings.push(level
      ? { id, state: "finding", severity: level, title: `${s.period_label}: the ${row.label} stock statement is ${pct(Math.abs(gap))} ${gap > 0 ? "above" : "below"} audited inventory`, detail: `Stock statement (borrower's figure) ${rs(row.stock_total!)}; audited inventory (${s.basis}) ${rs(audited!)}. A statement above the audited figure suggests drawing power was larger than the stock behind it.${s.basis !== "standalone" ? " The audited figure is consolidated, so subsidiaries' stock may explain part of a gap." : ""}`, source_ref: `stock statement ${row.label}; ${s.period_label} balance sheet`, threshold_note: note }
      : { id, state: "clean", severity: "info", title: `${s.period_label}: the year-end stock statement is within ${pct(T.stockVsAudited.medium)} of audited inventory`, detail: `${rs(row.stock_total!)} against ${rs(audited!)} (${pct(gap)}).`, source_ref: `stock statement ${row.label}; ${s.period_label} balance sheet`, threshold_note: note });
  }

  // Statement sales against GST turnover, by financial year, over the months that have both.
  if (gst) {
    const fys = [...new Set(rows.filter((r) => r.sales != null && r.gst_turnover != null).map((r) => fiscalYearOfMonth(r.month, fyStart)))].sort();
    for (const y of fys) {
      const ms = rows.filter((r) => fiscalYearOfMonth(r.month, fyStart) === y && r.sales != null && r.gst_turnover != null);
      const ss = ms.reduce((a, r) => a + r.sales!, 0), gt = ms.reduce((a, r) => a + r.gst_turnover!, 0);
      if (gt <= 0) continue;
      const gap = ss / gt - 1;
      const level = sev(gap, T.stockSalesVsGst);
      const label = `FY${String(y % 100).padStart(2, "0")}`;
      const note = `${STARTING_ASSUMPTION}: above ${pct(T.stockSalesVsGst.medium)} medium, above ${pct(T.stockSalesVsGst.high)} high`;
      const which = `${ms.length} month${ms.length === 1 ? "" : "s"} with both (${ms[0].label} to ${ms.at(-1)!.label})`;
      const taxNote = " If the statements' sales include GST, a gap near the tax rate is expected; ask which the borrower reports.";
      findings.push(level
        ? { id: `stock.sales_vs_gst.${label}`, state: "finding", severity: level, title: `${label}: stock statement sales are ${pct(Math.abs(gap))} ${gap > 0 ? "above" : "below"} GST turnover`, detail: `${which}: statements ${rs(ss)}, GSTR-3B ${rs(gt)}.${taxNote}`, source_ref: "stock statements; GSTR-3B 3.1", threshold_note: note }
        : { id: `stock.sales_vs_gst.${label}`, state: "clean", severity: "info", title: `${label}: stock statement sales are within ${pct(T.stockSalesVsGst.medium)} of GST turnover`, detail: `${which}: ${rs(ss)} against ${rs(gt)} (${pct(gap)}).`, source_ref: "stock statements; GSTR-3B 3.1", threshold_note: note });
    }
  }
  return { rows, years, findings };
}
