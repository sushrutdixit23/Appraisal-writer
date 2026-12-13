// Sentinel - the retail performance workbook: yearly and quarterly performance from the filings, monthly sales from the GST
// returns on file, books against GST, and the findings, with native Excel charts on a Dashboard sheet. Same access rules as
// the other exports. If the documents migration has not been run, the workbook is still made, without the GST sheets' rows.

import { NextResponse } from "next/server";
import { buildPerformanceWorkbook } from "../../../../sentinel/lib/excel/performance-export";
import { buildGstBridge } from "../../../../sentinel/lib/performance/gstBridge";
import { ownFromCrore } from "../../../../sentinel/lib/performance/display";
import { loadDocFacts } from "../../../../sentinel/lib/performance/load";
import { buildGstMonthly } from "../../../../sentinel/lib/performance/monthly";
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
  const fyStart = workspace.fiscal_year_start_month ?? 4;

  try {
    const retail = buildRetailPerformance(workspace, statements);
    const docs = await loadDocFacts(a.admin, workspace.id, "gstr3b");
    const gst = docs.facts.length ? buildGstMonthly(docs.facts, fyStart) : null;
    const bridge = gst ? buildGstBridge(workspace, statements, gst.series) : null;
    const buffer = await buildPerformanceWorkbook({
      company: workspace.company_name,
      unitLabel,
      fromCrore: ownFromCrore(du, unit),
      retail,
      gst,
      bridge,
      generatedOn: new Date().toISOString().slice(0, 10),
    });
    const base = safeFilename(workspace.company_name);
    return new NextResponse(new Uint8Array(buffer), { status: 200, headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${base}_Retail_performance.xlsx"` } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 502 });
  }
}
