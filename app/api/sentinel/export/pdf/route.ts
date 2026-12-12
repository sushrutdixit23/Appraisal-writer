// Sentinel - the credit pack PDF (was the "MIS Pack"). It opens with the verdict from the credit read (creditRead.ts), the same one the memo and the
// committee deck print, so the three files cannot disagree: findings with their PDF pages and printed words first, then covenant headroom, what
// was not read, and only then the figures, the trend and the ratio checks. Every figure comes from the functions the app itself uses
// (buildPeerTable via loadExportContext, getBenchmark, computeHealthScore), so the PDF can never show a number the app would not.
// Renders server-side with @react-pdf/renderer and the brand's embedded fonts; the client fetches it with its auth header and saves the blob.

import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { getAdmin, isFailure, loadExportContext, safeFilename } from "../../../../sentinel/lib/server";
import { buildCreditRead } from "../../../../sentinel/lib/creditRead";
import { loadOwnCovenants } from "../../../../sentinel/lib/exportLoad";
import { getBenchmark } from "../../../../sentinel/lib/benchmark";
import type { DisplayFormat } from "../../../../sentinel/lib/displayUnitCore";
import { CreditPackDocument, type CreditPackData, type PackInvestigation, type PackKpi, type PackStatementRow } from "../../../../sentinel/lib/pdf/credit-pack";
import type { FinancialStatement } from "../../../../sentinel/lib/types";

export const runtime = "nodejs";

// Same 12 metrics and formatting convention as the KPI Dashboard's
// page.tsx, deliberately duplicated here rather than imported (those
// formatters are page-local) - keep both in sync if either changes.
const pct = (v: number | null) => (v == null ? "-" : `${(v * 100).toFixed(1)}%`);
const num = (v: number | null) =>
  v == null ? "-" : v.toLocaleString("en-IN", { maximumFractionDigits: 0 });
const days = (v: number | null) => (v == null ? "-" : `${v.toFixed(0)} days`);
const ratioX = (v: number | null) => (v == null ? "-" : `${v.toFixed(2)}x`);

function gapNote(
  b: ReturnType<typeof getBenchmark>,
  unit: "pp" | "cr" | "x" | "d",
  du: DisplayFormat
): string | null {
  if (!b.closestPeer || b.gapToClosestPeer == null) return null;
  const sign = b.gapToClosestPeer >= 0 ? "+" : "";
  const magnitude =
    unit === "pp"
      ? `${(b.gapToClosestPeer * 100).toFixed(1)}pp`
      : unit === "x"
      ? `${b.gapToClosestPeer.toFixed(2)}x`
      : unit === "d"
      ? `${b.gapToClosestPeer.toFixed(0)}d`
      : `${du.fromCrore(b.gapToClosestPeer).toLocaleString("en-IN", { maximumFractionDigits: 0 })} ${du.crossShort}`.trim();
  return `vs ${b.closestPeer.company_name}: ${sign}${magnitude}`;
}

// The narrative generation prompt (see narrative/route.ts) always
// starts turn 2's reply with exactly one short bolded markdown verdict
// line, then a blank line, then the full analyst narrative - same
// structure Investigation Queue's parseVerdict already splits apart,
// and the same plain-string implementation used in the PPTX export
// route (no regex, no backslash-escaping surface for this to break on).
function extractVerdict(narrative: string): { verdict: string | null; body: string } {
  if (!narrative.startsWith("**")) {
    return { verdict: null, body: narrative };
  }
  const closeIdx = narrative.indexOf("**", 2);
  if (closeIdx === -1) {
    return { verdict: null, body: narrative };
  }
  const verdict = narrative.slice(2, closeIdx);
  const body = narrative.slice(closeIdx + 2).trim();
  return { verdict, body };
}

const KPI_DEFS: {
  label: string;
  metric: string;
  direction?: "higher_is_better" | "lower_is_better";
  unit: "pp" | "cr" | "x" | "d";
  format: (v: number | null) => string;
}[] = [
  { label: "Revenue (latest FY)", metric: "revenue_cr", unit: "cr", format: num },
  { label: "EBITDA Margin", metric: "ebitda_margin", unit: "pp", format: pct },
  { label: "PAT Margin", metric: "pat_margin", unit: "pp", format: pct },
  { label: "Revenue YoY", metric: "yoy_revenue_growth", unit: "pp", format: pct },
  { label: "PAT (latest FY)", metric: "pat_cr", unit: "cr", format: num },
  { label: "PAT YoY", metric: "yoy_pat_growth", unit: "pp", format: pct },
  { label: "Current Ratio", metric: "current_ratio", unit: "x", format: ratioX },
  {
    label: "Debt-to-Equity",
    metric: "debt_to_equity",
    direction: "lower_is_better",
    unit: "x",
    format: ratioX,
  },
  {
    label: "Inventory Days",
    metric: "inventory_days",
    direction: "lower_is_better",
    unit: "d",
    format: days,
  },
  {
    label: "Receivable Days",
    metric: "receivable_days",
    direction: "lower_is_better",
    unit: "d",
    format: days,
  },
  { label: "Payable Days", metric: "payable_days", unit: "d", format: days },
  {
    label: "Cash Conversion Cycle",
    metric: "cash_conversion_cycle",
    direction: "lower_is_better",
    unit: "d",
    format: days,
  },
];

// Same 8 Income Statement line items as Financial Statements' own row
// list (a subset - drops the smaller indent-only lines to keep the PDF
// to one readable table).
const STATEMENT_ROWS: { label: string; key: keyof FinancialStatement; bold?: boolean }[] = [
  { label: "Revenue from Operations", key: "revenue_from_operations", bold: true },
  { label: "Total Expenses", key: "total_expenses" },
  { label: "EBITDA", key: "ebitda", bold: true },
  { label: "Depreciation & Amortisation", key: "depreciation_amortisation" },
  { label: "Finance Costs", key: "finance_costs" },
  { label: "Profit Before Tax", key: "profit_before_tax", bold: true },
  { label: "Tax Expense", key: "tax_expense" },
  { label: "Profit After Tax", key: "profit_after_tax", bold: true },
];

export async function POST(req: Request) {
  const ctx = await loadExportContext(req, { investigations: true });
  if (isFailure(ctx)) return ctx.error;
  const { workspace, ownFY: ownFYStatements, latestStmt, peerRows, selfRow, display: du } = ctx;
  const workspace_id = workspace.id;
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const cov = await loadOwnCovenants(a.admin, ctx.userId, workspace_id);
  if ("error" in cov) return NextResponse.json({ error: cov.error }, { status: 500 });

  const today = new Date().toISOString().slice(0, 10);
  const own = ctx.statements.filter((s) => s.workspace_id === workspace_id);
  const unitLabel = du.ownLabel(workspace.currency_unit);
  const read = buildCreditRead(workspace, own, cov.covenants, today, {
    amount: (v) => du.fromCompany(v, workspace.currency_unit),
    unitLabel,
  });

  const kpis: PackKpi[] = KPI_DEFS.map((d) => {
    const benchmark = getBenchmark(peerRows, workspace_id, d.metric, d.direction ?? "higher_is_better");
    const rawValue =
      d.metric === "revenue_cr" || d.metric === "pat_cr" || d.metric === "pbt_cr"
        ? (selfRow?.[d.metric as "revenue_cr" | "pat_cr" | "pbt_cr"] ?? null)
        : (selfRow?.ratios[d.metric] ?? null);
    // Peer-table amounts are held in crore; the pack shows them in the chosen unit and names it in the label.
    const isAmount = d.unit === "cr";
    return {
      label: isAmount ? `${d.label}, ${du.crossLabel}` : d.label,
      value: d.format(isAmount && rawValue != null ? du.fromCrore(rawValue) : rawValue),
      note: gapNote(benchmark, d.unit, du),
    };
  });

  // Up to five years, so the table matches the trend charts above it.
  const recentStatements = ownFYStatements.filter((s) => s.basis === latestStmt.basis).slice(-5);
  const statementRows: PackStatementRow[] = STATEMENT_ROWS.map((row) => ({
    label: row.label,
    bold: row.bold,
    values: recentStatements.map((s) => {
      const v = s[row.key] as number | null;
      return v == null
        ? null
        : du.fromCompany(v, workspace.currency_unit).toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    }),
  }));

  // Only investigations the analyst signed off (approved or edited). A draft is not printed in a pack that may leave the bank.
  const investigations: PackInvestigation[] = ctx.investigations
    .filter((i) => (i.status === "approved" || i.status === "edited") && i.final_narrative)
    .sort((x, y) => (y.confidence_score ?? 0) - (x.confidence_score ?? 0))
    .slice(0, 5)
    .map((inv) => {
      const { verdict, body } = extractVerdict(inv.final_narrative as string);
      return { periodLabel: inv.period_label, namedPeer: inv.named_peer, verdict, narrative: body };
    });

  const data: CreditPackData = {
    read,
    generatedAt: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
    kpis,
    periodLabels: recentStatements.map((s) => s.period_label),
    statementUnit: unitLabel,
    statementRows,
    investigations,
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
