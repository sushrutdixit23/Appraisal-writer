// Sentinel - KPI dashboard: the formatters, the metric lists and the small pieces the page is built from. Moved out of
// page.tsx unchanged, so the page itself is the data loading and the layout.

import type { DisplayFormat } from "../lib/displayUnitCore";
import { SeverityMeter } from "../lib/viz/SeverityMeter";
import type { MetricKind } from "../lib/viz/format";
import { getMetricValue, type Benchmark } from "../lib/benchmark";
import type { HealthCategory, HealthScore, HealthStatus } from "../lib/health";
import { SERIF, T } from "../lib/theme";
import type { PeerRow } from "../lib/types";

export const pct = (v: number | null) => (v == null ? "-" : `${(v * 100).toFixed(1)}%`);
export const num = (v: number | null) =>
  v == null ? "-" : v.toLocaleString("en-IN", { maximumFractionDigits: 0 });
export const days = (v: number | null) => (v == null ? "-" : `${v.toFixed(0)}d`);
export const ratioX = (v: number | null) => (v == null ? "-" : `${v.toFixed(2)}x`);
export const rupees = (v: number | null) => (v == null ? "-" : `\u20b9${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

export function formatBenchmarkNote(b: Benchmark | null, unit: "pp" | "cr" | "x" | "d", du: DisplayFormat): string | null {
  if (!b || !b.closestPeer || b.gapToClosestPeer == null) return null;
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

export function formatIndustryLine(b: Benchmark | null, unit: "pp" | "cr" | "x" | "d", du: DisplayFormat): string | null {
  if (!b || b.industryAverage == null || !b.industryLeader) return null;
  const fmt = (v: number) =>
    unit === "pp"
      ? `${(v * 100).toFixed(1)}%`
      : unit === "x"
      ? `${v.toFixed(2)}x`
      : unit === "d"
      ? `${v.toFixed(0)}d`
      : du.fromCrore(v).toLocaleString("en-IN", { maximumFractionDigits: 0 });
  return `Industry average ${fmt(b.industryAverage)}, led by ${b.industryLeader.company_name} at ${fmt(
    b.industryLeader.value
  )}`;
}

export function formatByUnit(v: number, unit: "pp" | "cr" | "x" | "d", du: DisplayFormat): string {
  if (unit === "pp") return `${(v * 100).toFixed(1)}%`;
  if (unit === "x") return `${v.toFixed(2)}x`;
  if (unit === "d") return `${v.toFixed(0)}d`;
  return du.fromCrore(v).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

// Computed directly from peerRows (not approximated from percentile) so
// the displayed rank is always an exact "N of M" against the real
// values on file, using the same null-safe metric extraction
// getBenchmark itself uses via getMetricValue.
export function computeRank(
  rows: PeerRow[],
  subjectId: string,
  metric: string,
  direction: "higher_is_better" | "lower_is_better"
): { rank: number; total: number } | null {
  const values = rows
    .map((r) => ({ id: r.workspace_id, value: getMetricValue(r, metric) }))
    .filter((x): x is { id: string; value: number } => x.value != null);
  const subject = values.find((x) => x.id === subjectId);
  if (!subject) return null;
  const better = values.filter((x) =>
    direction === "higher_is_better" ? x.value > subject.value : x.value < subject.value
  ).length;
  return { rank: better + 1, total: values.length };
}

/** Peer rows for the ranking chart, with ids so a row keeps its identity when the measure changes. */
export function buildRankRows(rows: PeerRow[], metric: string, convert: (v: number) => number): { id: string; label: string; value: number }[] {
  return rows
    .map((r) => ({ id: r.workspace_id, label: r.company_name, value: getMetricValue(r, metric) }))
    .filter((d): d is { id: string; label: string; value: number } => d.value != null)
    .map((d) => ({ ...d, value: convert(d.value) }));
}

export const KIND_OF_UNIT: Record<"pp" | "cr" | "x" | "d", MetricKind> = { pp: "percent", cr: "amount", x: "multiple", d: "days" };

// Quick Financial Summary - deterministic, not AI prose. Stitches
// together the already-computed Health Engine detail sentences for the
// categories that matter most (same convention as everywhere else in
// Sentinel: reuse what is already computed rather than generate new
// text), so this can never say something the Business Health section
// itself would not also support.
export function buildQuickSummary(healthScore: HealthScore): string | null {
  const priorityOrder = ["growth", "profitability", "liquidity", "leverage", "working_capital"];
  const sentences = priorityOrder
    .map((key) => healthScore.categories.find((c) => c.key === key))
    // A check switched off for the sector ("not tested") says nothing about this company, so it stays out of the summary.
    .filter((c): c is HealthCategory => c != null && c.detail != null && c.status !== "no_data")
    .slice(0, 3)
    .map((c) => {
      const d = c.detail as string;
      return (d.charAt(0).toUpperCase() + d.slice(1)).replace(/\.$/, "");
    });
  if (sentences.length === 0) return null;
  return sentences.join(". ") + ".";
}

export const PEER_RANKING_METRICS: {
  label: string;
  metric: string;
  direction: "higher_is_better" | "lower_is_better";
  unit: "pp" | "cr" | "x" | "d";
}[] = [
  { label: "Revenue", metric: "revenue_cr", direction: "higher_is_better", unit: "cr" },
  { label: "EBITDA margin", metric: "ebitda_margin", direction: "higher_is_better", unit: "pp" },
  { label: "PAT margin", metric: "pat_margin", direction: "higher_is_better", unit: "pp" },
  { label: "Revenue YoY", metric: "yoy_revenue_growth", direction: "higher_is_better", unit: "pp" },
  { label: "PAT YoY", metric: "yoy_pat_growth", direction: "higher_is_better", unit: "pp" },
  { label: "Current ratio", metric: "current_ratio", direction: "higher_is_better", unit: "x" },
  { label: "Debt-to-equity", metric: "debt_to_equity", direction: "lower_is_better", unit: "x" },
  { label: "Inventory days", metric: "inventory_days", direction: "lower_is_better", unit: "d" },
  { label: "Receivable days", metric: "receivable_days", direction: "lower_is_better", unit: "d" },
  { label: "Cash conversion cycle", metric: "cash_conversion_cycle", direction: "lower_is_better", unit: "d" },
  { label: "ROE", metric: "roe", direction: "higher_is_better", unit: "pp" },
  { label: "ROCE", metric: "roce", direction: "higher_is_better", unit: "pp" },
  { label: "Interest cover", metric: "interest_cover", direction: "higher_is_better", unit: "x" },
  { label: "Net debt / EBITDA", metric: "net_debt_to_ebitda", direction: "lower_is_better", unit: "x" },
  { label: "Cash from operations / PAT", metric: "cfo_to_pat", direction: "higher_is_better", unit: "x" },
  { label: "Free cash flow margin", metric: "fcf_margin", direction: "higher_is_better", unit: "pp" },
  { label: "Asset turnover", metric: "asset_turnover", direction: "higher_is_better", unit: "x" },
  { label: "P/E", metric: "pe_ratio", direction: "lower_is_better", unit: "x" },
  { label: "Price / book", metric: "pb_ratio", direction: "lower_is_better", unit: "x" },
  { label: "Free cash flow yield", metric: "fcf_yield", direction: "higher_is_better", unit: "pp" },
  { label: "EV/EBITDA", metric: "ev_ebitda", direction: "lower_is_better", unit: "x" },
  { label: "EV/Sales", metric: "ev_sales", direction: "lower_is_better", unit: "x" },
];

export const HEALTH_COLORS: Record<HealthStatus, { text: string; statusLabel: string }> = {
  healthy: { text: T.green, statusLabel: "Healthy" },
  watch: { text: T.ochre, statusLabel: "Watch" },
  concern: { text: T.concern, statusLabel: "Concern" },
  critical: { text: T.oxblood, statusLabel: "Critical" },
  no_data: { text: T.inkSoft, statusLabel: "No data" },
};

export const selectStyle: React.CSSProperties = {
  fontFamily: "inherit",
  fontSize: "0.85rem",
  padding: "0.4rem 0.6rem",
  border: `1px solid ${T.rule}`,
  borderRadius: 3,
  background: T.card,
  color: T.ink,
};

export const btnQuiet: React.CSSProperties = {
  fontFamily: "inherit",
  fontSize: "0.8rem",
  padding: "0.4rem 0.9rem",
  border: `1px solid ${T.rule}`,
  borderRadius: 3,
  background: "transparent",
  color: T.inkSoft,
  cursor: "pointer",
};

// A schedule: the one repeated bordered-section treatment in this
// redesign, used deliberately for the five things that really are
// distinct exhibits (Business Health, Key Figures, Peer Standing,
// Trend, Capital Structure) - not applied to every element on the
// page, which was the old pattern.
export function Schedule({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string | null;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      style={{
        background: T.card,
        border: `1px solid ${T.rule}`,
        borderRadius: 3,
        padding: "1.5rem 1.7rem",
        marginBottom: "1.5rem",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: subtitle ? "0.3rem" : "1.1rem",
        }}
      >
        <h3 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.05rem", color: T.ink, margin: 0 }}>
          {title}
        </h3>
        {right}
      </div>
      {subtitle && <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0 0 1.1rem 0" }}>{subtitle}</p>}
      {children}
    </section>
  );
}

export const HEALTH_LEVEL: Record<HealthStatus, 0 | 1 | 2 | 3 | 4> = { healthy: 4, watch: 3, concern: 2, critical: 1, no_data: 0 };

export function HealthRow({ category, isLast }: { category: HealthCategory; isLast: boolean }) {
  const colors = HEALTH_COLORS[category.status];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr auto", columnGap: "1.2rem", alignItems: "center", padding: "0.7rem 0", borderBottom: isLast ? "none" : `1px solid ${T.rule}` }}>
      <div style={{ minWidth: 0 }}>
        <span style={{ fontSize: "0.9rem", color: T.ink, fontWeight: 500 }}>{category.label}</span>
        <p style={{ fontSize: "0.76rem", color: T.inkSoft, margin: "0.15rem 0 0 0", lineHeight: 1.45 }}>
          {category.detail ?? (category.status === "no_data" ? "Needs figures this company does not have on file yet." : "")}
        </p>
      </div>
      <div style={{ display: "inline-flex", alignItems: "center", gap: "0.65rem" }}>
        <SeverityMeter level={HEALTH_LEVEL[category.status]} color={colors.text} label={`${category.label}: ${colors.statusLabel}`} />
        <span style={{ fontSize: "0.84rem", fontWeight: 600, color: colors.text, minWidth: 64, textAlign: "right" }}>{category.status === "no_data" && category.value != null ? "Not tested" : colors.statusLabel}</span>
      </div>
    </div>
  );
}

export function RankStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p style={{ fontSize: "0.72rem", color: T.inkSoft, margin: "0 0 0.3rem 0" }}>{label}</p>
      <p style={{ fontFamily: SERIF, fontSize: "1.1rem", fontWeight: 500, color: T.ink, margin: 0 }}>
        {value}
      </p>
    </div>
  );
}
