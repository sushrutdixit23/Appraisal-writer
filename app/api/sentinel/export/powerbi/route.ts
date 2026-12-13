// Sentinel - the Power BI kit for one company: the performance star schema as CSV files, a TMDL script for the model, the DAX
// measures and a Read me, in one zip. Same access rules as the other exports. Without the documents migration the kit is still
// made, with empty GST tables.

import { NextResponse } from "next/server";
import { covenantHistory, isAmountMetric, METRIC_INFO } from "../../../../sentinel/lib/covenants";
import { loadOwnCovenants, loadOwnFacilities } from "../../../../sentinel/lib/exportLoad";
import { toCrore } from "../../../../sentinel/lib/units";
import { ownFromCrore } from "../../../../sentinel/lib/performance/display";
import { loadDocSet } from "../../../../sentinel/lib/performance/docSet";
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
    const fac = await loadOwnFacilities(a.admin, ctx.userId, workspace.id);
    if ("error" in fac) return NextResponse.json({ error: fac.error }, { status: 500 });
    const { gst, bridge, stock, bank, gstr1, stores } = await loadDocSet(a.admin, workspace, statements, fac.facilities);
    const cov = await loadOwnCovenants(a.admin, ctx.userId, workspace.id);
    if ("error" in cov) return NextResponse.json({ error: cov.error }, { status: 500 });
    const today = new Date().toISOString().slice(0, 10);
    const ends = new Map(statements.filter((s) => s.workspace_id === workspace.id && s.period_type === "FY").map((s) => [s.period_label, s.period_end_date]));
    const covenantTests = cov.covenants.flatMap((c) => {
      const amount = isAmountMetric(c.metric);
      const crore = (v: number | null) => (v == null ? null : amount ? toCrore(v, unit) : v);
      return covenantHistory({ ...c, workspace_id: workspace.id }, statements, workspace, today).map((r) => ({
        period_end: ends.get(r.period_label ?? "") ?? today, period: r.period_label ?? "", covenant: c.name, metric: METRIC_INFO[c.metric].label, comparator: c.comparator, amount,
        limit: crore(c.limit_value)!, value: crore(r.value), headroom: r.headroom, status: r.status === "ok" ? "Within limit" : r.status === "tight" ? "Tight" : r.status === "breach" ? "Breach" : "Not tested",
      }));
    });
    const { zip } = await buildPowerBiKit({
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
    return new NextResponse(new Uint8Array(zip), { status: 200, headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${base}_Power_BI_kit.zip"` } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 502 });
  }
}
