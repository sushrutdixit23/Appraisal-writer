// Sentinel - the credit committee deck (was the "Board Deck"). The same credit read and the same figures as the credit pack PDF (creditRead.ts,
// exportFigures.ts), so the deck and the PDF can never tell a different story; laid out as slides in credit-deck.ts.

import { NextResponse } from "next/server";
import { getAdmin, isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";
import { loadOwnCovenants } from "../../../../sentinel/lib/exportLoad";
import { buildKpis, buildStatement, creditReadFor, preparedDate, signedOffInvestigations } from "../../../../sentinel/lib/exportFigures";
import { buildCreditDeck, type CreditDeckData } from "../../../../sentinel/lib/pptx/credit-deck";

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
  const data: CreditDeckData = {
    read: creditReadFor(ctx, cov.covenants),
    generatedAt: preparedDate(),
    kpis: buildKpis(ctx),
    periodLabels: statement.periodLabels,
    statementUnit: du.ownLabel(workspace.currency_unit),
    statementRows: statement.rows,
    investigations: signedOffInvestigations(ctx),
  };

  try {
    const buffer = await buildCreditDeck(data);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "Content-Disposition": `attachment; filename="${safeFilename(workspace.company_name)}_Credit_Committee_Deck_${safeFilename(latestStmt.period_label, "FY")}.pptx"`,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Deck generation failed." }, { status: 502 });
  }
}
