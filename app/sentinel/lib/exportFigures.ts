// Sentinel - the figures the credit pack PDF and the committee deck share: the 12 key figures with their peer gap, the income statement over up to
// five years, the investigations the analyst signed off, and the credit read. One module, so the two files can never print different numbers.
// Every figure comes from the functions the app itself uses (the peer table built by loadExportContext, getBenchmark, buildCreditRead).

import { getBenchmark } from "./benchmark";
import { buildCreditRead, type CreditRead } from "./creditRead";
import type { CovenantRow } from "./covenants";
import type { DisplayFormat } from "./displayUnitCore";
import type { ExportContext } from "./server";
import type { FinancialStatement } from "./types";

export type PackKpi = { label: string; value: string; note: string | null; metric: string };
export type PackStatementRow = { label: string; values: (string | null)[]; raw: (number | null)[]; bold?: boolean };
export type PackInvestigation = { periodLabel: string; verdict: string | null; narrative: string; namedPeer: string | null };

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
export function extractVerdict(narrative: string): { verdict: string | null; body: string } {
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

export const KPI_DEFS: {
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


export function buildKpis(ctx: ExportContext): PackKpi[] {
  const { workspace, peerRows, selfRow, display: du } = ctx;
  return KPI_DEFS.map((d) => {
    const benchmark = getBenchmark(peerRows, workspace.id, d.metric, d.direction ?? "higher_is_better");
    const rawValue =
      d.metric === "revenue_cr" || d.metric === "pat_cr" || d.metric === "pbt_cr"
        ? (selfRow?.[d.metric as "revenue_cr" | "pat_cr" | "pbt_cr"] ?? null)
        : (selfRow?.ratios[d.metric] ?? null);
    // Peer-table amounts are held in crore; the files show them in the chosen unit and name it in the label.
    const isAmount = d.unit === "cr";
    return {
      metric: d.metric,
      label: isAmount ? `${d.label}, ${du.crossLabel}` : d.label,
      value: d.format(isAmount && rawValue != null ? du.fromCrore(rawValue) : rawValue),
      note: gapNote(benchmark, d.unit, du),
    };
  });
}

/** Up to five years on the latest statement's basis, oldest first, so the table matches the trend charts. */
export function buildStatement(ctx: ExportContext): { periodLabels: string[]; rows: PackStatementRow[] } {
  const { workspace, ownFY, latestStmt, display: du } = ctx;
  const years = ownFY.filter((s) => s.basis === latestStmt.basis).slice(-5);
  const rows = STATEMENT_ROWS.map((row) => {
    const raw = years.map((s) => {
      const v = s[row.key] as number | null;
      return v == null ? null : du.fromCompany(v, workspace.currency_unit);
    });
    return {
      label: row.label,
      bold: row.bold,
      raw,
      values: raw.map((v) => (v == null ? null : v.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }))),
    };
  });
  return { periodLabels: years.map((s) => s.period_label), rows };
}

/** Only investigations the analyst signed off (approved or edited). A draft is not printed in a file that may leave the bank. */
export function signedOffInvestigations(ctx: ExportContext, limit = 5): PackInvestigation[] {
  return ctx.investigations
    .filter((i) => (i.status === "approved" || i.status === "edited") && i.final_narrative)
    .sort((x, y) => (y.confidence_score ?? 0) - (x.confidence_score ?? 0))
    .slice(0, limit)
    .map((inv) => {
      const { verdict, body } = extractVerdict(inv.final_narrative as string);
      return { periodLabel: inv.period_label, namedPeer: inv.named_peer, verdict, narrative: body };
    });
}

export function creditReadFor(ctx: ExportContext, covenants: CovenantRow[]): CreditRead {
  const { workspace, display: du } = ctx;
  const own = ctx.statements.filter((s) => s.workspace_id === workspace.id);
  return buildCreditRead(workspace, own, covenants, new Date().toISOString().slice(0, 10), {
    amount: (v) => du.fromCompany(v, workspace.currency_unit),
    unitLabel: du.ownLabel(workspace.currency_unit),
  });
}

export const preparedDate = () => new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
