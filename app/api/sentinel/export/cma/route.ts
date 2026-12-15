// Sentinel - CMA data workbook export (see app/sentinel/lib/excel/cma-export.ts for the layout and its rules).
// Same access check and statement loading as the other export routes: the caller must be able to read the
// company, and only its own annual (FY) statements go in, oldest first. Amounts follow the display unit.
// Also from the caller's own data: Form I from the facility terms in force today, and each year's short-term bank borrowings prefilled
// with the outstanding on the stock statement for the year-end month, when there is one. Three estimate and projected years are added
// for the analyst to type.

import { NextResponse } from "next/server";
import { isAmountMetric } from "../../../../sentinel/lib/covenants";
import { loadOwnCovenants, loadOwnFacilities } from "../../../../sentinel/lib/exportLoad";
import { KIND_LABEL, termsOn } from "../../../../sentinel/lib/facilities";
import { loadDocFacts } from "../../../../sentinel/lib/performance/load";
import { buildStockMonthly } from "../../../../sentinel/lib/performance/stock";
import { getAdmin, isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";
import { buildCmaWorkbook, CMA_FIELDS, projectionLabels, type CmaLimit, type CmaPeriod } from "../../../../sentinel/lib/excel/cma-export";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const ctx = await loadExportContext(req);
  if (isFailure(ctx)) return ctx.error;
  const { workspace, ownFY, display: du } = ctx;

  const periods: CmaPeriod[] = ownFY.map((s) => ({
    label: s.period_label,
    basis: s.basis,
    values: Object.fromEntries(
      CMA_FIELDS.map((k) => {
        const raw = (s as unknown as Record<string, unknown>)[k];
        const num = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
        return [k, Number.isFinite(num) ? Number(du.fromCompany(num, workspace.currency_unit).toPrecision(12)) : null];
      })
    ),
  }));

  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const cov = await loadOwnCovenants(a.admin, ctx.userId, workspace.id);
  if ("error" in cov) return NextResponse.json({ error: cov.error }, { status: 500 });
  // A minimum net worth is entered in the company's own unit; the workbook's amounts follow the display unit.
  const covenants = cov.covenants.map((c) => (isAmountMetric(c.metric) ? { ...c, limit_value: Number(du.fromCompany(c.limit_value, workspace.currency_unit).toPrecision(12)) } : c));

  // Facility limits and stock statement figures are held in rupees; the workbook's amounts follow the display unit.
  const fromRupees = (v: number) => Number(du.fromCrore(v / 1e7).toPrecision(12));
  const fac = await loadOwnFacilities(a.admin, ctx.userId, workspace.id);
  if ("error" in fac) return NextResponse.json({ error: fac.error }, { status: 500 });
  const limits: CmaLimit[] = termsOn(new Date().toISOString().slice(0, 10), fac.facilities).map((f) => ({
    facility: f.name, lender: f.lender, kind: KIND_LABEL[f.kind], existing: fromRupees(f.sanctioned_limit), margin_stock: f.margin_stock, margin_receivables: f.margin_receivables,
    deduct_creditors: f.deduct_creditors, review_due_date: f.review_due_date, effective_from: f.effective_from,
  }));
  const stockFacts = await loadDocFacts(a.admin, workspace.id, "stock_statement");
  const stockRows = stockFacts.facts.length ? buildStockMonthly(stockFacts.facts, workspace, ownFY, null).rows : [];
  const yearEnd = ownFY.map((s) => stockRows.find((r) => r.month === s.period_end_date.slice(0, 7) && r.outstanding != null) ?? null);
  const bank = yearEnd.map((r) => (r ? fromRupees(r.outstanding!) : 0));
  const bankFrom = yearEnd.map((r) => (r ? `The outstanding on the borrower's stock statement for ${r.label}, as a starting point. Type the bank's figure if it differs; every line below recalculates.` : null));

  try {
    const buffer = await buildCmaWorkbook(
      { companyName: workspace.company_name, currencyUnit: du.ownLabel(workspace.currency_unit), periods, covenants, limits, projections: projectionLabels(ownFY[ownFY.length - 1].period_label), bankBorrowingsFrom: bankFrom },
      bank,
    );
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="' + safeFilename(workspace.company_name) + '_CMA_data.xlsx"',
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The CMA workbook could not be made." }, { status: 502 });
  }
}
