// Sentinel - the Power BI kit for one company: the performance star schema as CSV files, a TMDL script for the model, the DAX
// measures and a Read me, in one zip. Same access rules as the other exports. Without the documents migration the kit is still
// made, with empty GST tables.

import { NextResponse } from "next/server";
import { ownFromCrore } from "../../../../sentinel/lib/performance/display";
import { buildGstBridge } from "../../../../sentinel/lib/performance/gstBridge";
import { loadDocFacts } from "../../../../sentinel/lib/performance/load";
import { buildGstMonthly } from "../../../../sentinel/lib/performance/monthly";
import { buildRetailPerformance } from "../../../../sentinel/lib/performance/retail";
import { buildPowerBiKit } from "../../../../sentinel/lib/powerbi/kit";
import { getAdmin, isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const ctx = await loadExportContext(req);
  if (isFailure(ctx)) return ctx.error;
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const { workspace, statements, display: du } = ctx;
  const unit = workspace.currency_unit;
  const fyStart = workspace.fiscal_year_start_month ?? 4;
  try {
    const retail = buildRetailPerformance(workspace, statements);
    const docs = await loadDocFacts(a.admin, workspace.id, "gstr3b");
    const gst = docs.facts.length ? buildGstMonthly(docs.facts, fyStart) : null;
    const bridge = gst ? buildGstBridge(workspace, statements, gst.series) : null;
    const { zip } = await buildPowerBiKit({
      company: workspace.company_name,
      unitLabel: du.ownLabel(unit),
      fromCrore: ownFromCrore(du, unit),
      fyStartMonth: fyStart,
      retail,
      gst,
      bridge,
      generatedOn: new Date().toISOString().slice(0, 10),
    });
    const base = safeFilename(workspace.company_name);
    return new NextResponse(new Uint8Array(zip), { status: 200, headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${base}_Power_BI_kit.zip"` } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 502 });
  }
}
