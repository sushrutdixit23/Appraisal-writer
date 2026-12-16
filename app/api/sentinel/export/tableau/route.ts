// Sentinel - the Tableau kit for one company: the performance figures as CSV files (the same as the Power BI kit), a Tableau
// workbook connected to them, and a Read me, in one zip. Same access rules as the other exports. Without the documents migration
// the kit is still made, with empty GST tables.

import { NextResponse } from "next/server";
import { loadOwnCovenants, loadOwnFacilities } from "../../../../sentinel/lib/exportLoad";
import { ownFromCrore } from "../../../../sentinel/lib/performance/display";
import { loadDocSet } from "../../../../sentinel/lib/performance/docSet";
import { buildRetailPerformance } from "../../../../sentinel/lib/performance/retail";
import { covenantTestsFor } from "../../../../sentinel/lib/powerbi/covenantTests";
import { buildTableauKit } from "../../../../sentinel/lib/tableau/kit";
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
    const fac = await loadOwnFacilities(a.admin, ctx.userId, workspace.id);
    if ("error" in fac) return NextResponse.json({ error: fac.error }, { status: 500 });
    const { gst, bridge, stock, bank, gstr1, stores } = await loadDocSet(a.admin, workspace, statements, fac.facilities);
    const cov = await loadOwnCovenants(a.admin, ctx.userId, workspace.id);
    if ("error" in cov) return NextResponse.json({ error: cov.error }, { status: 500 });
    const covenantTests = covenantTestsFor(cov.covenants, statements, workspace, new Date().toISOString().slice(0, 10));
    const { zip } = await buildTableauKit({
      company: workspace.company_name,
      unitLabel: du.ownLabel(unit),
      fromCrore: ownFromCrore(du, unit),
      fyStartMonth: fyStart,
      retail,
      gst,
      bridge,
      stock,
      bank,
      gstr1,
      stores,
      covenantTests,
      generatedOn: new Date().toISOString().slice(0, 10),
    });
    const base = safeFilename(workspace.company_name);
    return new NextResponse(new Uint8Array(zip), { status: 200, headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${base}_Tableau_kit.zip"` } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 502 });
  }
}
