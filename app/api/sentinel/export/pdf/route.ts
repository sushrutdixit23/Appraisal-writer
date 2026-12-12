// Sentinel - the credit pack PDF (was the "MIS Pack"). It opens with the verdict from the credit read (creditRead.ts), the same one the memo and the
// committee deck print, so the three files cannot disagree: findings with their PDF pages and printed words first, then covenant headroom, what
// was not read, and only then the figures, the trend and the ratio checks. Every figure comes from the functions the app itself uses
// (buildPeerTable via loadExportContext, getBenchmark, computeHealthScore), so the PDF can never show a number the app would not.
// Renders server-side with @react-pdf/renderer and the brand's embedded fonts; the client fetches it with its auth header and saves the blob.

import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { getAdmin, isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";
import { loadOwnCovenants } from "../../../../sentinel/lib/exportLoad";
import { buildKpis, buildStatement, creditReadFor, preparedDate, signedOffInvestigations } from "../../../../sentinel/lib/exportFigures";
import { CreditPackDocument, type CreditPackData } from "../../../../sentinel/lib/pdf/credit-pack";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const ctx = await loadExportContext(req, { investigations: true });
  if (isFailure(ctx)) return ctx.error;
  const { workspace, latestStmt, display: du } = ctx;
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const cov = await loadOwnCovenants(a.admin, ctx.userId, workspace.id);
  if ("error" in cov) return NextResponse.json({ error: cov.error }, { status: 500 });

  const statement = buildStatement(ctx);
  const data: CreditPackData = {
    read: creditReadFor(ctx, cov.covenants),
    generatedAt: preparedDate(),
    kpis: buildKpis(ctx),
    periodLabels: statement.periodLabels,
    statementUnit: du.ownLabel(workspace.currency_unit),
    statementRows: statement.rows,
    investigations: signedOffInvestigations(ctx),
  };

  try {
    const buffer = await renderToBuffer(CreditPackDocument({ data }));
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeFilename(workspace.company_name)}_Credit_Read_${safeFilename(latestStmt.period_label, "FY")}.pdf"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "PDF generation failed." }, { status: 502 });
  }
}
