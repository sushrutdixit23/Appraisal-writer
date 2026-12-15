// Sentinel - the portfolio Power BI kit (see lib/powerbi/portfolioKit.ts): every company the caller owns, with its facility terms, covenants
// and alert desk, in one model. Only the caller's own companies and their own terms and covenants; reference companies are never in it.

import { NextResponse } from "next/server";
import { loadOwnCovenants, loadOwnFacilities } from "../../../../sentinel/lib/exportLoad";
import { loadDocSet } from "../../../../sentinel/lib/performance/docSet";
import { buildRetailPerformance } from "../../../../sentinel/lib/performance/retail";
import { covenantTestsFor } from "../../../../sentinel/lib/powerbi/covenantTests";
import { buildPortfolioKit, type PortfolioAlert, type PortfolioBorrower } from "../../../../sentinel/lib/powerbi/portfolioKit";
import { authenticate, getAdmin, isFailure } from "../../../../sentinel/lib/server";
import type { FinancialStatement, Workspace } from "../../../../sentinel/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));

export async function POST(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const fail = (error: string, status = 500) => NextResponse.json({ error }, { status });
  try {
    const wsRes = await a.admin.from("sentinel_workspaces").select("*").eq("owner_id", who.userId);
    if (wsRes.error) return fail(wsRes.error.message);
    const own = ((wsRes.data ?? []) as Workspace[]).filter((w) => !w.is_public_reference).sort((x, y) => x.company_name.localeCompare(y.company_name));
    if (own.length === 0) return fail("You have no companies of your own in Sentinel yet.", 404);
    const st = await a.admin.from("sentinel_statements").select("*").in("workspace_id", own.map((w) => w.id));
    if (st.error) return fail(st.error.message);
    const statements = (st.data ?? []) as FinancialStatement[];
    // The alert desk comes from its own migration; before it, the alert table is empty.
    const al = await a.admin.from("sentinel_alerts").select("workspace_id,title,source,check_id,indicator_code,severity,status,raised_at,due_at,checked_at").eq("owner_id", who.userId);
    if (al.error && !missing(al.error)) return fail(al.error.message);
    const alerts = (al.error ? [] : al.data ?? []) as (PortfolioAlert & { workspace_id: string })[];
    const today = new Date().toISOString().slice(0, 10);

    const borrowers: PortfolioBorrower[] = [];
    for (const w of own) {
      const mine = statements.filter((s) => s.workspace_id === w.id);
      const fac = await loadOwnFacilities(a.admin, who.userId, w.id);
      if ("error" in fac) return fail(fac.error);
      const cov = await loadOwnCovenants(a.admin, who.userId, w.id);
      if ("error" in cov) return fail(cov.error);
      const set = await loadDocSet(a.admin, w, mine, fac.facilities);
      borrowers.push({
        company: w.company_name, sector: w.sector ?? null, facilities: fac.facilities, alerts: alerts.filter((x) => x.workspace_id === w.id),
        star: { fromCrore: (v) => v, fyStartMonth: w.fiscal_year_start_month ?? 4, retail: buildRetailPerformance(w, mine), ...set, covenantTests: covenantTestsFor(cov.covenants, mine, w, today) },
      });
    }
    // The book's calendar follows the fiscal year most of the companies use (April for an Indian book).
    const starts = new Map<number, number>();
    for (const w of own) starts.set(w.fiscal_year_start_month ?? 4, (starts.get(w.fiscal_year_start_month ?? 4) ?? 0) + 1);
    const fyStartMonth = [...starts.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0][0];
    const { zip } = await buildPortfolioKit({ borrowers, generatedOn: today, fyStartMonth });
    return new NextResponse(new Uint8Array(zip), { status: 200, headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="Sentinel_portfolio_Power_BI_kit.zip"` } });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Export failed.", 502);
  }
}
