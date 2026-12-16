// Sentinel - the credit appraisal note (CAM) as a Word draft (see app/sentinel/lib/creditMemo.ts for what it holds and why).
// Same access check and statement loading as the other export routes. Facilities, covenants, alerts and the stock and bank statement
// views are the caller's own. An optional MCA charge list (CSV text) goes into the security section; one that cannot be read is refused
// with the reasons, as the forensic memo does. Amounts follow the display unit.

import { NextResponse } from "next/server";
import type { CamAlert } from "../../../../sentinel/lib/creditMemo";
import { buildCreditMemo } from "../../../../sentinel/lib/creditMemo";
import { renderEarningsNoteDocx } from "../../../../sentinel/lib/earningsNoteDocx";
import { loadOwnCovenants, loadOwnFacilities } from "../../../../sentinel/lib/exportLoad";
import { parseChargeCsv, type Charge } from "../../../../sentinel/lib/mcaCharges";
import { ownFromCrore } from "../../../../sentinel/lib/performance/display";
import { loadDocSet } from "../../../../sentinel/lib/performance/docSet";
import { getAdmin, isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";

export const runtime = "nodejs";

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const raw = (await req.clone().json().catch(() => ({}))) as Record<string, unknown>;
  const ctx = await loadExportContext(req);
  if (isFailure(ctx)) return ctx.error;
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const { workspace, statements, display: du } = ctx;

  let charges: Charge[] | null = null;
  if (typeof raw.charges_csv === "string" && raw.charges_csv.trim() !== "") {
    if (raw.charges_csv.length > 500_000) return fail("The charge list is larger than 500 KB; load the open charges only.", 413);
    const parsed = parseChargeCsv(raw.charges_csv);
    if (parsed.errors.length > 0 || parsed.charges.length === 0) return fail(`The charge list was not used: ${parsed.errors.join(" ")}`, 400);
    charges = parsed.charges;
  }

  const cov = await loadOwnCovenants(a.admin, ctx.userId, workspace.id);
  if ("error" in cov) return fail(cov.error, 500);
  const fac = await loadOwnFacilities(a.admin, ctx.userId, workspace.id);
  if ("error" in fac) return fail(fac.error, 500);
  // The caller's own alerts on this company. The table may not exist yet (migrations are run by hand): the note then says so.
  const al = await a.admin.from("sentinel_alerts").select("title,severity,status,raised_at,due_at,source").eq("workspace_id", workspace.id).eq("owner_id", ctx.userId);
  const alerts = al.error ? null : ((al.data ?? []) as CamAlert[]);

  try {
    const { stock, bank } = await loadDocSet(a.admin, workspace, statements, fac.facilities);
    const fromCrore = ownFromCrore(du, workspace.currency_unit);
    const note = buildCreditMemo({
      workspace,
      statements,
      covenants: cov.covenants,
      facilities: fac.facilities,
      docs: { stock, bank },
      alerts,
      charges,
      today: new Date().toISOString().slice(0, 10),
      unit: { label: du.ownLabel(workspace.currency_unit), fromCompany: (v) => du.fromCompany(v, workspace.currency_unit), fromRupees: (v) => fromCrore(v / 1e7) },
    });
    if (!note) return fail("No annual statements on file for this company yet.", 404);
    const bytes = await renderEarningsNoteDocx(note);
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: { "Content-Type": DOCX_TYPE, "Content-Disposition": `attachment; filename="${safeFilename(workspace.company_name)}_credit_appraisal_note.docx"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "The credit appraisal note could not be made.", 502);
  }
}
