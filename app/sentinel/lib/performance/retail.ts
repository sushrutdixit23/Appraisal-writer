// Sentinel - retail performance from the company's own statements and annual-report notes: annual and quarterly growth, gross margin, EBITDA as reported
// and after lease payments, rent as a share of sales, fixed-charge cover, inventory and payables days, stores, area and sales per sq ft. Pure; every figure
// is arithmetic on imported lines (docs/performance/METRICS.md), and every one keeps where it came from. A missing input gives "not read", never zero.

import { parseNotes, type RetailFigures } from "../autofill/notes";
import type { DocFinding } from "../docs/types";
import type { FinancialStatement, Workspace } from "../types";
import { toCrore } from "../units";
import { growth, ratio } from "./series";
import { PERF_THRESHOLDS as T, STARTING_ASSUMPTION } from "./thresholds";

export type AnnualPerf = {
  label: string;
  period_end: string;
  sales: number | null; // crore
  sales_yoy: number | null;
  cogs: number | null;
  gross_margin: number | null;
  ebitda: number | null;
  ebitda_margin: number | null;
  lease_payments: number | null;
  ebitda_after_rent: number | null;
  ebitda_after_rent_margin: number | null;
  rent_pct_sales: number | null;
  finance_costs: number | null;
  fixed_charge_cover: number | null;
  pat: number | null;
  inventory_days: number | null;
  payables_days: number | null;
  stores: number | null;
  area_sqft: number | null;
  sales_per_sqft: number | null; // rupees per sq ft a year
  sales_per_sqft_on: "average area" | "closing area" | null;
  sssg_printed: number | null; // fraction
  sources: Partial<Record<keyof AnnualPerf, string>>;
};

export type QuarterPerf = {
  label: string;
  period_end: string;
  sales: number | null;
  sales_yoy: number | null; // against the same quarter last year
  ebitda_margin: number | null;
  pat: number | null;
  ttm_sales: number | null;
};

export type RetailPerformance = {
  basis: string | null;
  annual: AnnualPerf[]; // oldest first
  quarterly: QuarterPerf[]; // oldest first
  findings: DocFinding[];
  notes: string[];
};

const r2 = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);

function ebitdaOf(s: FinancialStatement): number | null {
  if (s.ebitda != null) return s.ebitda;
  if (s.profit_before_tax == null || s.finance_costs == null || s.depreciation_amortisation == null) return null;
  return s.profit_before_tax + (s.exceptional_items ?? 0) + s.finance_costs + s.depreciation_amortisation;
}

/** Lease payments in the company's unit: the notes' lease figure as a share of the revenue read on the same pages, times the statement's revenue.
 * That way a report printed in lakh and a company kept in crore still agree. */
function leasePayments(retail: RetailFigures | undefined, revenue: number | null, which: "current" | "prior"): number | null {
  const lp = retail?.lease_payments?.[which];
  const ref = retail?.revenue_ref?.[which];
  if (lp == null || ref == null || ref <= 0 || revenue == null) return null;
  const share = Math.abs(lp) / ref;
  return share > 1 ? null : share * revenue; // more than all of revenue is a misread, not a rent bill
}

function pickBasis(ws: Pick<Workspace, "comparison_basis">, statements: FinancialStatement[]): string | null {
  const fy = statements.filter((s) => s.period_type === "FY");
  if (fy.some((s) => s.basis === ws.comparison_basis)) return ws.comparison_basis;
  const counts = new Map<string, number>();
  for (const s of fy) counts.set(s.basis, (counts.get(s.basis) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function buildRetailPerformance(ws: Pick<Workspace, "id" | "comparison_basis" | "currency_unit" | "fiscal_year_start_month">, all: FinancialStatement[]): RetailPerformance {
  const own = all.filter((s) => s.workspace_id === ws.id);
  const basis = pickBasis(ws, own);
  const stmts = own.filter((s) => s.basis === basis && s.period_end_date).sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
  const cr = (v: number | null | undefined) => (v == null ? null : toCrore(v, ws.currency_unit));
  const fy = stmts.filter((s) => s.period_type === "FY");
  const notes: string[] = [];
  const findings: DocFinding[] = [];

  const annual: AnnualPerf[] = fy.map((s, i) => {
    const prev = i > 0 && fy[i - 1].period_end_date.slice(0, 4) === String(Number(s.period_end_date.slice(0, 4)) - 1) ? fy[i - 1] : null;
    const retail = parseNotes(s.annual_report_notes)?.retail;
    const nextRetail = fy[i + 1] ? parseNotes(fy[i + 1].annual_report_notes)?.retail : undefined;
    const sales = cr(s.revenue_from_operations);
    const cogs = cr(s.cost_of_goods_sold ?? null);
    const ebitda = cr(ebitdaOf(s));
    const fin = cr(s.finance_costs);
    // This year's notes first; else next year's report, which prints this year as its prior year.
    const lease = leasePayments(retail, sales, "current") ?? leasePayments(nextRetail, sales, "prior");
    const afterRent = ebitda != null && lease != null ? ebitda - lease : null;
    const daysOf = (bal: number | null, base: number | null) => {
      const r = ratio(bal, base);
      return r == null || base == null || base <= 0 ? null : Math.round(r * 365 * 10) / 10;
    };
    const stores = retail?.stores?.n ?? null;
    const area = retail?.area_sqft?.value ?? null;
    const prevArea = prev ? parseNotes(prev.annual_report_notes)?.retail?.area_sqft?.value ?? null : null;
    const avgArea = area != null && prevArea != null ? (area + prevArea) / 2 : area;
    const perSqft = sales != null && avgArea ? (sales * 1e7) / avgArea : null;
    const sources: AnnualPerf["sources"] = {
      sales: `${s.period_label} ${s.basis} statement`,
      ...(retail?.lease_payments ? { lease_payments: `${s.period_label} report p.${retail.lease_payments.page}, lease payments in the cash flow` } : lease != null ? { lease_payments: `${fy[i + 1]?.period_label} report, prior-year column` } : {}),
      ...(retail?.stores ? { stores: `p.${retail.stores.page}: "${retail.stores.text}"` } : {}),
      ...(retail?.area_sqft ? { area_sqft: `p.${retail.area_sqft.page}: "${retail.area_sqft.text}"` } : {}),
      ...(retail?.sssg ? { sssg_printed: `p.${retail.sssg.page}: "${retail.sssg.text}"` } : {}),
    };
    return {
      label: s.period_label,
      period_end: s.period_end_date,
      sales: r2(sales),
      sales_yoy: prev ? growth(sales, cr(prev.revenue_from_operations)) : null,
      cogs: r2(cogs),
      gross_margin: sales != null && cogs != null ? ratio(sales - cogs, sales) : null,
      ebitda: r2(ebitda),
      ebitda_margin: ratio(ebitda, sales),
      lease_payments: r2(lease),
      ebitda_after_rent: r2(afterRent),
      ebitda_after_rent_margin: ratio(afterRent, sales),
      rent_pct_sales: ratio(lease, sales),
      finance_costs: r2(fin),
      fixed_charge_cover: ebitda != null && fin != null && lease != null ? ratio(ebitda, fin + lease) : null,
      pat: r2(cr(s.profit_after_tax)),
      inventory_days: daysOf(cr(s.inventory), cogs),
      payables_days: daysOf(cr(s.trade_payables), cogs),
      stores,
      area_sqft: area,
      sales_per_sqft: perSqft == null ? null : Math.round(perSqft),
      sales_per_sqft_on: perSqft == null ? null : prevArea != null ? "average area" : "closing area",
      sssg_printed: retail?.sssg ? retail.sssg.pct / 100 : null,
      sources,
    };
  });

  // Quarters: same quarter last year and the trailing four quarters.
  const qs = stmts.filter((s) => s.period_type !== "FY");
  const qSales = new Map(qs.map((q) => [q.period_end_date.slice(0, 7), cr(q.revenue_from_operations)]));
  const shift = (ym: string, months: number) => {
    const [y, m] = ym.split("-").map(Number);
    const idx = y * 12 + (m - 1) + months;
    return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
  };
  const quarterly: QuarterPerf[] = qs.map((q) => {
    const ym = q.period_end_date.slice(0, 7);
    const sales = cr(q.revenue_from_operations);
    const four = [0, 3, 6, 9].map((k) => qSales.get(shift(ym, -k)));
    return {
      label: q.period_label,
      period_end: q.period_end_date,
      sales: r2(sales),
      sales_yoy: growth(sales, qSales.get(shift(ym, -12)) ?? null),
      ebitda_margin: ratio(cr(ebitdaOf(q)), sales),
      pat: r2(cr(q.profit_after_tax)),
      ttm_sales: four.every((v) => v != null) ? r2((four as number[]).reduce((a, b) => a + b, 0)) : null,
    };
  });

  // Reading check: four quarters should add to the year (Q4 is printed as the year less nine months).
  for (const y of annual) {
    const ym = y.period_end.slice(0, 7);
    const four = [0, 3, 6, 9].map((k) => qSales.get(shift(ym, -k)));
    if (y.sales == null || four.some((v) => v == null)) continue;
    const sum = (four as number[]).reduce((a, b) => a + b, 0);
    const gap = Math.abs(sum - y.sales);
    if (gap > T.quarterSumToleranceCrore) {
      findings.push({ id: `perf.quarters_sum.${y.label}`, state: "finding", severity: "medium", title: `${y.label}: the four quarters do not add to the year`, detail: `Quarters add to ${sum.toFixed(2)} crore against ${y.sales.toFixed(2)} crore for the year, ${gap.toFixed(2)} crore apart. One of the quarterly or annual figures was probably misread, or the bases differ.`, source_ref: `${y.label} statement and its four quarters`, threshold_note: `${STARTING_ASSUMPTION}: more than ${T.quarterSumToleranceCrore} crore` });
    }
  }

  const latest = annual[annual.length - 1];
  if (latest) {
    const cover = latest.fixed_charge_cover;
    if (cover == null) {
      findings.push({ id: "perf.fixed_charge_cover", state: "not_read", severity: "info", title: "Fixed-charge cover not worked out", detail: "Needs EBITDA, finance costs and the lease payments from the cash flow statement. Import the annual report PDF so its notes are read.", source_ref: null });
    } else {
      const sev = cover < T.fixedChargeCover.high ? "high" : cover < T.fixedChargeCover.medium ? "medium" : null;
      findings.push({ id: "perf.fixed_charge_cover", state: sev ? "finding" : "clean", severity: sev ?? "info", title: `${latest.label}: fixed-charge cover ${cover.toFixed(2)}x`, detail: `EBITDA ${latest.ebitda?.toFixed(2)} crore against finance costs ${latest.finance_costs?.toFixed(2)} crore plus lease payments ${latest.lease_payments?.toFixed(2)} crore. Lease interest sits in both finance costs and the lease payments, so this reads slightly low.`, source_ref: latest.sources.lease_payments ?? null, threshold_note: `${STARTING_ASSUMPTION}: below ${T.fixedChargeCover.medium}x medium, below ${T.fixedChargeCover.high}x high` });
    }
    const rent = latest.rent_pct_sales;
    if (rent != null) {
      const sev = rent > T.rentPctSales.high ? "high" : rent > T.rentPctSales.medium ? "medium" : null;
      findings.push({ id: "perf.rent_pct_sales", state: sev ? "finding" : "clean", severity: sev ?? "info", title: `${latest.label}: lease payments are ${(rent * 100).toFixed(1)}% of sales`, detail: `Lease payments ${latest.lease_payments?.toFixed(2)} crore on sales of ${latest.sales?.toFixed(2)} crore.`, source_ref: latest.sources.lease_payments ?? null, threshold_note: `${STARTING_ASSUMPTION}: above ${T.rentPctSales.medium * 100}% medium, above ${T.rentPctSales.high * 100}% high` });
    }
    const prior = annual[annual.length - 2];
    const rise = prior ? growth(latest.inventory_days, prior.inventory_days) : null;
    if (rise != null) {
      const sev = rise > T.inventoryDaysRise.high ? "high" : rise > T.inventoryDaysRise.medium ? "medium" : null;
      if (sev) findings.push({ id: "perf.inventory_days", state: "finding", severity: sev, title: `${latest.label}: inventory days up ${(rise * 100).toFixed(0)}%`, detail: `${prior.inventory_days?.toFixed(0)} days in ${prior.label} to ${latest.inventory_days?.toFixed(0)} days: inventory is growing faster than cost of goods sold (RBI early warning item 25).`, source_ref: `${latest.label} and ${prior.label} statements`, threshold_note: `${STARTING_ASSUMPTION}: up more than ${T.inventoryDaysRise.medium * 100}% medium, ${T.inventoryDaysRise.high * 100}% high` });
    }
  }
  if (!annual.length) notes.push("No annual statements on file yet. Import an annual report on Import files.");
  if (annual.length && annual.every((a) => a.cogs == null)) notes.push("Cost of goods sold was not read, so gross margin and inventory days are not shown.");
  return { basis, annual, quarterly, findings, notes };
}
