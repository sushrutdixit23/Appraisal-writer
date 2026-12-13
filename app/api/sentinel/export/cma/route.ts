// Sentinel - CMA data workbook export (see app/sentinel/lib/excel/cma-export.ts for the layout and its rules).
// Same access check and statement loading as the other export routes: the caller must be able to read the
// company, and only its own annual (FY) statements go in, oldest first. Amounts follow the display unit.

import { NextResponse } from "next/server";
import { isAmountMetric } from "../../../../sentinel/lib/covenants";
import { loadOwnCovenants } from "../../../../sentinel/lib/exportLoad";
import { getAdmin, isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";
import { buildCmaWorkbook, CMA_FIELDS, type CmaPeriod } from "../../../../sentinel/lib/excel/cma-export";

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

  try {
    const buffer = await buildCmaWorkbook({ companyName: workspace.company_name, currencyUnit: du.ownLabel(workspace.currency_unit), periods, covenants });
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
