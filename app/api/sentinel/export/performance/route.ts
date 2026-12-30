// Sentinel - the retail performance workbook: yearly and quarterly performance from the filings, monthly sales from the GST
// returns on file, books against GST, stock and bank statements, GSTR-1, store MIS and the findings, with native Excel charts on
// a Dashboard sheet. Same access rules as the other exports. If the documents migration has not been run, the workbook is still
// made, without the document sheets.

import { NextResponse } from "next/server";
import { buildPerformanceWorkbook } from "../../../../sentinel/lib/excel/performance-export";
import { loadOwnFacilities } from "../../../../sentinel/lib/exportLoad";
import { ownFromCrore } from "../../../../sentinel/lib/performance/display";
import { loadDocSet } from "../../../../sentinel/lib/performance/docSet";
import { buildRetailPerformance } from "../../../../sentinel/lib/performance/retail";
import { getAdmin, isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const ctx = await loadExportContext(req);
  if (isFailure(ctx)) return ctx.error;
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const { workspace, statements, display: du } = ctx;
  const unit = workspace.currency_unit;
  const unitLabel = du.ownLabel(unit);

  try {
    const retail = buildRetailPerformance(workspace, statements);
    const fac = await loadOwnFacilities(a.admin, ctx.userId, workspace.id);
    if ("error" in fac) return NextResponse.json({ error: fac.error }, { status: 500 });
    const { gst, bridge, stock, bank, gstr1, stores } = await loadDocSet(a.admin, workspace, statements, fac.facilities);
    const buffer = await buildPerformanceWorkbook({
      company: workspace.company_name,
      unitLabel,
      fromCrore: ownFromCrore(du, unit),
      retail,
      gst,
      bridge,
      stock,
      bank,
      gstr1,
      stores,
      generatedOn: new Date().toISOString().slice(0, 10),
    });
    const base = safeFilename(workspace.company_name);
    return new NextResponse(new Uint8Array(buffer), { status: 200, headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}_Borrower_performance.xlsx"` } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 502 });
  }
}
