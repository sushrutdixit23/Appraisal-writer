// Sentinel - the store MIS over time: stores trading, area, sales per sq ft, same-store (like-for-like) growth, how much
// of growth came from new stores, a store ranking, and the MIS against audited revenue. docs/performance/METRICS.md
// "Stores". A store is like-for-like in a year when it has sales in all twelve months of that year and the one before,
// and no opening or closing date falls inside them. The MIS is the borrower's own; findings say so.

import { fiscalMonths, fiscalYearOfMonth, monthLabel } from "../docs/facts";
import type { DocFinding } from "../docs/types";
import type { FinancialStatement, Workspace } from "../types";
import { toCrore } from "../units";
import type { StoredFact } from "./monthly";
import { PERF_THRESHOLDS as T, STARTING_ASSUMPTION } from "./thresholds";

export type StoreMonth = { month: string; label: string; stores: number; sales: number; area: number | null };
export type StoreRank = { store: string; sales: number; prior: number | null; growth: number | null; area: number | null; per_sqft: number | null; lfl: boolean; share: number };
export type StoreYear = {
  fy: number; label: string; months: number; complete: boolean;
  sales: number; stores_end: number; area_end: number | null; per_sqft: number | null;
  lfl_stores: number; lfl_sales: number | null; lfl_prior: number | null; sssg: number | null;
  growth: number | null; new_store_share_of_growth: number | null; // (growth - like-for-like growth) / growth, in rupees
  audited_revenue: number | null; vs_audited: number | null; basis: string | null;
  ranking: StoreRank[];
};
export type StoreMis = { months: StoreMonth[]; years: StoreYear[]; stores: string[]; findings: DocFinding[] };

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const rs = (v: number) => `Rs ${Math.round(v).toLocaleString("en-IN")}`;

export function buildStoreMis(facts: StoredFact[], ws: Pick<Workspace, "id" | "currency_unit" | "fiscal_year_start_month">, statements: FinancialStatement[]): StoreMis {
  const fyStart = ws.fiscal_year_start_month ?? 4;
  // Latest save wins per store, month and metric.
  const cell = new Map<string, { v: number | null; saved: string }>();
  for (const f of facts) {
    if (f.grain !== "month" || f.dimension_type !== "store") continue;
    const k = `${f.metric}|${f.dimension_key}|${f.period_start.slice(0, 7)}`;
    const p = cell.get(k);
    if (!p || (f.saved_at ?? "") >= p.saved) cell.set(k, { v: f.value, saved: f.saved_at ?? "" });
  }
  const get = (metric: string, store: string, month: string) => cell.get(`${metric}|${store}|${month}`)?.v ?? null;
  const stores = [...new Set([...cell.keys()].map((k) => k.split("|")[1]))].sort();
  const months = [...new Set([...cell.keys()].filter((k) => k.startsWith("store_sales|")).map((k) => k.split("|")[2]))].sort();
  // The month a store opened or closed, where the MIS gives the date.
  const marks = (metric: string) => {
    const m = new Map<string, string>();
    for (const k of [...cell.keys()].filter((x) => x.startsWith(`${metric}|`)).sort()) { const [, s, month] = k.split("|"); if (!m.has(s)) m.set(s, month); }
    return m;
  };
  const opened = marks("store_opened"), closed = marks("store_closed");

  const monthRows: StoreMonth[] = months.map((month) => {
    const trading = stores.filter((s) => (get("store_sales", s, month) ?? 0) > 0);
    const areas = trading.map((s) => get("store_area_sqft", s, month));
    return { month, label: monthLabel(month), stores: trading.length, sales: trading.reduce((a, s) => a + (get("store_sales", s, month) ?? 0), 0), area: areas.some((a) => a != null) ? areas.reduce<number>((a, b) => a + (b ?? 0), 0) : null };
  });

  const yearSales = (s: string, fy: number) => { const ms = fiscalMonths(fy, fyStart).map((m) => get("store_sales", s, m)); return ms.reduce<number>((a, b) => a + (b ?? 0), 0); };
  const fullYear = (s: string, fy: number) => fiscalMonths(fy, fyStart).every((m) => (get("store_sales", s, m) ?? 0) > 0);
  const inside = (m: string | null, fy: number) => !!m && fiscalYearOfMonth(m, fyStart) === fy;
  const fyStmts = statements.filter((s) => s.workspace_id === ws.id && s.period_type === "FY");

  const years: StoreYear[] = [];
  const findings: DocFinding[] = [];
  for (const fy of [...new Set(months.map((m) => fiscalYearOfMonth(m, fyStart)))].sort()) {
    const fm = fiscalMonths(fy, fyStart);
    const onFile = fm.filter((m) => months.includes(m));
    const complete = onFile.length === 12;
    const label = `FY${String(fy % 100).padStart(2, "0")}`;
    const sales = stores.reduce((a, s) => a + yearSales(s, fy), 0);
    const last = onFile.at(-1)!;
    const endRow = monthRows.find((r) => r.month === last)!;
    const areaOf = (m: string | undefined) => (m ? monthRows.find((r) => r.month === m)?.area ?? null : null);
    const prevEnd = fiscalMonths(fy - 1, fyStart).at(-1);
    const aOpen = areaOf(prevEnd), aClose = endRow.area;
    const avgArea = aClose == null ? null : aOpen != null ? (aOpen + aClose) / 2 : aClose;
    const perSqft = complete && avgArea && avgArea > 0 ? sales / avgArea : null;
    // Like-for-like: trading all 24 months, not opened or closed in either year.
    const lfl = stores.filter((s) => fullYear(s, fy) && fullYear(s, fy - 1) && !inside(opened.get(s) ?? null, fy) && !inside(opened.get(s) ?? null, fy - 1) && !inside(closed.get(s) ?? null, fy) && !inside(closed.get(s) ?? null, fy - 1));
    const lflSales = lfl.length ? lfl.reduce((a, s) => a + yearSales(s, fy), 0) : null;
    const lflPrior = lfl.length ? lfl.reduce((a, s) => a + yearSales(s, fy - 1), 0) : null;
    const sssg = lflSales != null && lflPrior ? lflSales / lflPrior - 1 : null;
    const priorYear = years.find((y) => y.fy === fy - 1);
    const growth = complete && priorYear?.complete ? sales - priorYear.sales : null;
    const newShare = growth != null && growth > 0 && lflSales != null && lflPrior != null ? (growth - (lflSales - lflPrior)) / growth : null;
    const end = fm.at(-1)!;
    const st = fyStmts.filter((s) => s.period_end_date?.slice(0, 7) === end);
    const pick = st.find((s) => s.basis === "standalone") ?? st[0];
    const audited = pick?.revenue_from_operations != null ? toCrore(pick.revenue_from_operations, ws.currency_unit) * 1e7 : null;
    const vs = complete && audited && audited > 0 ? sales / audited - 1 : null;
    const ranking: StoreRank[] = stores.map((s) => {
      const v = yearSales(s, fy), p = yearSales(s, fy - 1);
      const area = get("store_area_sqft", s, last);
      return { store: s, sales: v, prior: p || null, growth: lfl.includes(s) && p ? v / p - 1 : null, area, per_sqft: complete && area ? v / area : null, lfl: lfl.includes(s), share: sales > 0 ? v / sales : 0 };
    }).filter((r) => r.sales > 0).sort((a, b) => b.sales - a.sales);
    years.push({ fy, label, months: onFile.length, complete, sales, stores_end: endRow.stores, area_end: aClose, per_sqft: perSqft, lfl_stores: lfl.length, lfl_sales: lflSales, lfl_prior: lflPrior, sssg, growth, new_store_share_of_growth: newShare, audited_revenue: audited, vs_audited: vs, basis: pick?.basis ?? null, ranking });

    if (sssg != null) {
      const level = sssg < T.sssg.high ? "high" : sssg < T.sssg.medium ? "medium" : null;
      findings.push({ id: `stores.sssg.${label}`, state: level ? "finding" : "clean", severity: level ?? "info", title: `${label}: same-store sales ${sssg >= 0 ? "grew" : "fell"} ${pct(Math.abs(sssg))} across ${lfl.length} like-for-like stores`, detail: `${rs(lflSales!)} against ${rs(lflPrior!)} a year earlier, from the borrower's store MIS.${newShare != null ? ` New stores gave ${pct(newShare)} of the year's growth.` : ""}`, source_ref: "store MIS", threshold_note: `${STARTING_ASSUMPTION}: below ${pct(T.sssg.medium)} medium, below ${pct(T.sssg.high)} high` });
    } else if (months.some((m) => fiscalYearOfMonth(m, fyStart) === fy - 1)) {
      findings.push({ id: `stores.sssg.${label}`, state: "not_read", severity: "info", title: `${label}: same-store growth not worked out`, detail: "No store has sales in all twelve months of this year and the one before on file.", source_ref: null });
    }
    if (vs != null) {
      const level = Math.abs(vs) > T.misVsAudited.high ? "high" : Math.abs(vs) > T.misVsAudited.medium ? "medium" : null;
      findings.push({ id: `stores.vs_audited.${label}`, state: level ? "finding" : "clean", severity: level ?? "info", title: `${label}: store MIS sales are ${pct(Math.abs(vs))} ${vs >= 0 ? "above" : "below"} audited revenue`, detail: `MIS ${rs(sales)} (borrower's figure) against revenue from operations ${rs(audited!)} (${pick!.basis}). Online, franchise and other operating income can explain a small gap.`, source_ref: `store MIS; ${pick!.period_label} statement`, threshold_note: `${STARTING_ASSUMPTION}: more than ${pct(T.misVsAudited.medium)} apart medium, more than ${pct(T.misVsAudited.high)} high` });
    }
  }
  return { months: monthRows, years, stores, findings };
}
