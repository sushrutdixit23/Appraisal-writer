"use client";
export const dynamic = "force-dynamic";

// Sentinel - KPI Dashboard, redesigned. The Intelligence Layer per the
// vision doc: computed metrics an analyst works with directly, not
// narrative.
//
// Redesign notes (why this looks different from before):
// - The old layout stacked 7-8 independently bordered/rounded boxes of
//   equal visual weight (Business Health, five separate chart cards,
//   Peer Ranking, Quick Summary, Capital Structure) with no hierarchy
//   between "this is the verdict" and "this is supporting detail."
// - This version leads with an unboxed masthead - company name, overall
//   health, and the Quick Financial Summary paragraph together, the way
//   a real financial report leads with an opinion before its schedules
//   - then groups what follows into five clearly bordered "schedules"
//   (Business Health, Key Figures, Peer Standing, Trend, Capital
//   Structure) instead of eight arbitrary boxes.
// - Peer Ranking's metric selector previously only drove the rank/
//   percentile numbers; the three chart cards below it were hardcoded
//   to Revenue/EBITDA/PAT regardless of what was selected. Peer
//   Standing now shares one selector across both the ranking stats and
//   the bar chart, and covers all 10 ranking metrics instead of 3.
// - Removed tracked-out uppercase section labels and middle-dot-joined
//   meta strings throughout in favor of plain sentence-case headings -
//   decorative conventions, not information.
//
// The charts are the shared kit in ../lib/viz (see docs/sentinel-viz.md): key figures carry their change on the year
// before and their shape over the years; Peer standing ranks best first against the peer average; Trend is columns
// for amounts (anchored on zero) and a line for margins; Capital structure is one split bar. A company with a single
// period on file legitimately shows a single point.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { sortWorkspaces, workspaceOptionLabel } from "../lib/access";
import { ordinal } from "../lib/format";
import { useDisplayUnit } from "../lib/displayUnit";
import { useSelectedWorkspace } from "../lib/useSelectedWorkspace";
import { ColumnChart } from "../lib/viz/ColumnChart";
import { DonutChart } from "../lib/viz/DonutChart";
import { LineChart } from "../lib/viz/LineChart";
import { RankChart } from "../lib/viz/RankChart";
import { SplitBar } from "../lib/viz/SplitBar";
import { StatTile } from "../lib/viz/StatTile";
import { VIZ } from "../lib/viz/tokens";
import { buildPeerTable, buildTimeSeries, computeRatios, findPriorYear } from "../lib/engine";
import { getBenchmark } from "../lib/benchmark";
import { piotroskiF } from "../lib/ratios";
import { computeHealthScore } from "../lib/health";
import { SERIF, T } from "../lib/theme";
import type { FinancialStatement, Workspace } from "../lib/types";
import { pct, num, ratioX, formatBenchmarkNote, formatIndustryLine, formatByUnit, computeRank, buildRankRows, KIND_OF_UNIT, buildQuickSummary, PEER_RANKING_METRICS, HEALTH_COLORS, selectStyle, btnQuiet, Schedule, HealthRow, RankStat } from "./kpiShared";
import { RatioCheck } from "./RatioCheck";
import { SectorView } from "./SectorView";
import { peersOf } from "../lib/peers";
import { buildKpiTiles } from "./kpiTiles";
import { signInHref } from "../lib/session";

export default function KpiDashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const du = useDisplayUnit();
  const [error, setError] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [statements, setStatements] = useState<FinancialStatement[]>([]);
  const [userId, setUserId] = useState("");
  const [selectedId, setSelectedId] = useSelectedWorkspace(workspaces.map((w) => w.id));
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingPptx, setDownloadingPptx] = useState(false);
  const [rankingMetric, setRankingMetric] = useState(PEER_RANKING_METRICS[0].metric);

  useEffect(() => {
    (async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.push(signInHref());
        return;
      }
      const { data: wsData, error: wsError } = await supabase.from("sentinel_workspaces").select("*");
      if (wsError) {
        setError(wsError.message);
        setLoading(false);
        return;
      }
      const ws = sortWorkspaces((wsData ?? []) as Workspace[], sessionData.session.user.id);
      setUserId(sessionData.session.user.id);
      setWorkspaces(ws);

      const { data: stmtData, error: stmtError } = await supabase
        .from("sentinel_statements")
        .select("*")
        .in("workspace_id", ws.map((w) => w.id));
      if (stmtError) {
        setError(stmtError.message);
      } else {
        setStatements((stmtData ?? []) as FinancialStatement[]);
      }
      setLoading(false);
    })();
  }, [router]);

  if (loading) return <p style={{ color: T.inkSoft }}>Loading Sentinel...</p>;
  if (error) return <p style={{ color: T.ink }}>Could not load data: {error}</p>;

  if (workspaces.length === 0) {
    return (
      <div>
        <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", margin: 0 }}>
          KPI Dashboard
        </h1>
        <p style={{ fontSize: "0.9rem", color: T.inkSoft, marginTop: "0.8rem" }}>
          No companies yet. Create one via New Project first.
        </p>
      </div>
    );
  }

  const selected = workspaces.find((w) => w.id === selectedId) ?? workspaces[0];

  async function exportPdf() {
    setDownloadingPdf(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch("/api/sentinel/export/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ workspace_id: selected.id, unit: du.unit }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${selected.company_name.replace(/\s+/g, "_")}_Credit_Read.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : "PDF export failed");
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function exportPptx() {
    setDownloadingPptx(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch("/api/sentinel/export/pptx", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ workspace_id: selected.id, unit: du.unit }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${selected.company_name.replace(/\s+/g, "_")}_Credit_Committee_Deck.pptx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : "PPTX export failed");
    } finally {
      setDownloadingPptx(false);
    }
  }

  const peerSet = peersOf(selected, workspaces);
  const sectorPeers = peerSet.peers;
  const peerRows = buildPeerTable(sectorPeers, statements, selected.id, "FY");
  const selfRow = peerRows.find((r) => r.is_subject) ?? null;

  const rankingDef =
    PEER_RANKING_METRICS.find((m) => m.metric === rankingMetric) ?? PEER_RANKING_METRICS[0];
  const rankingBenchmark = getBenchmark(peerRows, selected.id, rankingDef.metric, rankingDef.direction);
  const rank = computeRank(peerRows, selected.id, rankingDef.metric, rankingDef.direction);
  const rankConvert = (v: number) => (rankingDef.unit === "cr" ? du.fromCrore(v) : v);
  const rankRows = buildRankRows(peerRows, rankingDef.metric, rankConvert);
  const rankAverage = rankingBenchmark.industryAverage == null ? null : rankConvert(rankingBenchmark.industryAverage);

  const revenueBenchmark = getBenchmark(peerRows, selected.id, "revenue_cr");
  const ebitdaBenchmark = getBenchmark(peerRows, selected.id, "ebitda_margin");
  const patBenchmark = getBenchmark(peerRows, selected.id, "pat_margin");
  const yoyBenchmark = getBenchmark(peerRows, selected.id, "yoy_revenue_growth");
  const patAbsBenchmark = getBenchmark(peerRows, selected.id, "pat_cr");
  const patYoyBenchmark = getBenchmark(peerRows, selected.id, "yoy_pat_growth");
  const currentRatioBenchmark = getBenchmark(peerRows, selected.id, "current_ratio");
  const debtEquityBenchmark = getBenchmark(peerRows, selected.id, "debt_to_equity", "lower_is_better");
  const inventoryDaysBenchmark = getBenchmark(peerRows, selected.id, "inventory_days", "lower_is_better");
  const receivableDaysBenchmark = getBenchmark(peerRows, selected.id, "receivable_days", "lower_is_better");
  const payableDaysBenchmark = getBenchmark(peerRows, selected.id, "payable_days");
  const cccBenchmark = getBenchmark(peerRows, selected.id, "cash_conversion_cycle", "lower_is_better");

  const ownFYStatements = statements
    .filter((s) => s.workspace_id === selected.id && s.period_type === "FY")
    .sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
  // The statement the peer table used (latest year, on the company's own basis), so the health score,
  // the key figures and the peer ranking all describe the same period.
  const latestOwnStatement =
    ownFYStatements.find((s) => selfRow && s.period_label === selfRow.period_label && s.basis === selfRow.basis) ??
    ownFYStatements[ownFYStatements.length - 1] ??
    null;
  const priorOwnStatement = latestOwnStatement ? findPriorYear(latestOwnStatement, statements) : null;
  const healthScore = latestOwnStatement
    ? computeHealthScore(latestOwnStatement, priorOwnStatement, selected.sector, selected.currency_unit)
    : null;
  const quickSummary = healthScore ? buildQuickSummary(healthScore) : null;

  // Amount columns: the company's own basis only (a standalone and a consolidated year are not the same column),
  // in the display unit, oldest first.
  const trendBasis = latestOwnStatement?.basis ?? selected.comparison_basis;
  const trendStatements = ownFYStatements.filter((st) => st.basis === trendBasis);
  const trendLabels = trendStatements.map((st) => st.period_label);
  const toDisplay = (v: number | null | undefined) => (v == null ? null : du.fromCompany(v, selected.currency_unit));
  const revenueColumns = trendStatements.map((st) => ({ label: st.period_label, date: st.period_end_date, value: toDisplay(st.revenue_from_operations) }));
  const patColumns = trendStatements.map((st) => ({ label: st.period_label, date: st.period_end_date, value: toDisplay(st.profit_after_tax) }));
  const marginSeries = [
    { id: "ebitda", label: "EBITDA margin", subject: true, values: trendStatements.map((st) => (st.ebitda != null && st.revenue_from_operations ? st.ebitda / st.revenue_from_operations : null)) },
    { id: "pat", label: "PAT margin", secondary: true, values: trendStatements.map((st) => (st.revenue_from_operations ? st.profit_after_tax / st.revenue_from_operations : null)) },
  ];

  // Each key figure's change on the year before, and its shape over the years.
  let priorRatios: Record<string, number | null> | null = null;
  try {
    priorRatios = priorOwnStatement ? computeRatios(priorOwnStatement, findPriorYear(priorOwnStatement, statements), selected.sector) : null;
  } catch {
    priorRatios = null;
  }
  const series = (key: string, convert?: (v: number) => number) => buildTimeSeries(selected, statements, key).map((d) => (convert ? convert(d.value) : d.value));
  const own = (v: number) => du.fromCompany(v, selected.currency_unit);
  const vs = priorOwnStatement?.period_label;
  const ratioNow = (id: string) => selfRow?.ratios[id] ?? null;
  const ratioPrev = (id: string) => priorRatios?.[id] ?? null;
  // Read directly rather than through the ratios registry (which only carries a single number per id): the
  // card needs maxScore too, since a criterion the company lacks data for (shares outstanding, cost of
  // goods sold) is left out of the denominator rather than counted as a point not earned.
  const piotroskiNow = latestOwnStatement ? piotroskiF(latestOwnStatement, priorOwnStatement) : null;

  // Balance-sheet mix: two rings, each a true part of one whole (total assets). Drawn only when the named parts fit inside the whole; a statement
  // whose parts overshoot it (a mis-keyed figure, or a debt line that overlaps another) is not drawn rather than drawn wrong.
  const mixOf = (whole: number | null | undefined, named: { id: string; label: string; v: number | null | undefined }[], restLabel: string) => {
    if (whole == null || whole <= 0) return null;
    const have = named.filter((n) => n.v != null && n.v > 0);
    if (have.length === 0) return null;
    const used = have.reduce((acc, n) => acc + (n.v as number), 0);
    if (used > whole * 1.0001 || named.some((n) => n.v != null && n.v < 0)) return null;
    const parts = have.map((n) => ({ id: n.id, label: n.label, value: du.fromCompany(n.v as number, selected.currency_unit) }));
    const rest = whole - used;
    if (rest > whole * 0.0005) parts.push({ id: "rest", label: restLabel, value: du.fromCompany(rest, selected.currency_unit) });
    return { parts, whole: du.fromCompany(whole, selected.currency_unit) };
  };
  const assetMix = latestOwnStatement ? mixOf(latestOwnStatement.total_assets, [
    { id: "fixed", label: "Fixed assets", v: latestOwnStatement.fixed_assets },
    { id: "recv", label: "Trade receivables", v: latestOwnStatement.trade_receivables },
    { id: "inv", label: "Inventory", v: latestOwnStatement.inventory },
    { id: "cash", label: "Cash and equivalents", v: latestOwnStatement.cash_and_equivalents },
  ], "Everything else") : null;
  const fundingMix = latestOwnStatement ? mixOf(latestOwnStatement.total_assets, [
    { id: "equity", label: "Equity", v: latestOwnStatement.total_equity },
    { id: "debt", label: "Debt", v: latestOwnStatement.total_debt },
    { id: "pay", label: "Trade payables", v: latestOwnStatement.trade_payables },
  ], "Other liabilities") : null;

  const tiles = buildKpiTiles({
    du, selected, selfRow, peerRows, latestOwnStatement, priorOwnStatement, piotroskiNow, vs, ratioNow, ratioPrev, series, own,
    revenueBenchmark, ebitdaBenchmark, patBenchmark, yoyBenchmark, patAbsBenchmark, patYoyBenchmark,
    currentRatioBenchmark, debtEquityBenchmark, inventoryDaysBenchmark, receivableDaysBenchmark, payableDaysBenchmark, cccBenchmark,
  });

  const debt = latestOwnStatement?.total_debt ?? null;
  const equity = latestOwnStatement?.total_equity ?? null;
  const capitalTotal = debt != null && equity != null ? debt + equity : null;
  // A split bar needs positive parts; negative equity is shown as figures only (see the stats below it).
  const hasCapitalData = debt != null && equity != null && debt >= 0 && equity > 0 && capitalTotal != null && capitalTotal > 0;

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "1.6rem",
        }}
      >
        <select aria-label="Company" value={selected.id} onChange={(e) => setSelectedId(e.target.value)} style={selectStyle}>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {workspaceOptionLabel(w, userId)}
            </option>
          ))}
        </select>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button onClick={exportPdf} disabled={downloadingPdf} style={{ ...btnQuiet, opacity: downloadingPdf ? 0.6 : 1 }}>
            {downloadingPdf ? "Generating PDF..." : "Export PDF"}
          </button>
          <button onClick={exportPptx} disabled={downloadingPptx} style={{ ...btnQuiet, opacity: downloadingPptx ? 0.6 : 1 }}>
            {downloadingPptx ? "Generating PPTX..." : "Export PPTX"}
          </button>
        </div>
      </div>

      <div style={{ marginBottom: "2rem" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: "0.8rem", flexWrap: "wrap" }}>
          <h1 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "2.1rem", color: T.ink, margin: 0 }}>
            {selected.company_name}
          </h1>
          {latestOwnStatement && (
            <span style={{ fontSize: "0.85rem", color: T.inkSoft }}>{latestOwnStatement.period_label}</span>
          )}
          {healthScore && (
            <span style={{ fontSize: "0.95rem", fontWeight: 600, color: HEALTH_COLORS[healthScore.overall].text }}>
              {HEALTH_COLORS[healthScore.overall].statusLabel}
            </span>
          )}
        </div>
        {quickSummary && (
          <p style={{ fontSize: "1rem", lineHeight: 1.65, color: T.ink, margin: "0.9rem 0 0 0", maxWidth: 720 }}>
            {quickSummary}
          </p>
        )}
        {healthScore && (
          <a
            href={`/sentinel?workspace=${selected.id}`}
            style={{ fontSize: "0.82rem", color: T.accent, textDecoration: "none", marginTop: "0.7rem", display: "inline-block" }}
          >
            View investigations for {selected.company_name} &gt;
          </a>
        )}
      </div>

      {healthScore && (
        <Schedule title="Business health">
          <div>
            {healthScore.categories.map((c, i) => (
              <HealthRow key={c.key} category={c} isLast={i === healthScore.categories.length - 1} />
            ))}
          </div>
        </Schedule>
      )}

      <Schedule title="Key figures">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            borderTop: `1px solid ${T.ink}`,
            borderBottom: `1px solid ${T.rule}`,
          }}
        >
          {tiles.filter((t) => t.value !== "-").map((t, i) => (
            <StatTile key={t.label} ledger index={i} label={t.label} value={t.value} note={t.note} formula={t.formula} delta={t.delta} spark={t.spark} sparkTitle={`${t.label} across the years on file`} />
          ))}
        </div>
        {tiles.some((t) => t.value === "-") && (
          <details data-testid="kpi-unavailable" style={{ marginTop: "0.9rem" }}>
            <summary style={{ cursor: "pointer", fontSize: "0.82rem", color: T.inkSoft }}>
              {tiles.filter((t) => t.value === "-").length} more figures are not available yet, because a figure they need is not on file
            </summary>
            <ul style={{ listStyle: "none", margin: "0.6rem 0 0 0", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", columnGap: "2rem" }}>
              {tiles.filter((t) => t.value === "-").map((t) => (
                <li key={t.label} data-stat={t.label} style={{ display: "flex", justifyContent: "space-between", gap: "1rem", padding: "0.45rem 0", borderBottom: `1px solid ${T.rule}`, fontSize: "0.8rem" }}>
                  <span style={{ fontWeight: 600 }}>{t.label}</span>
                  <span data-stat-value style={{ color: T.inkSoft, textAlign: "right" }}>{t.note ?? "Not available: a figure it needs is not on file"}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Schedule>

      <Schedule
        title="Peer standing"
        subtitle={[`Compared with ${peerSet.byIndustry ? `${peerSet.label.toLowerCase()} companies` : peerSet.label} (${sectorPeers.length} including ${selected.company_name})`, formatIndustryLine(rankingBenchmark, rankingDef.unit, du)].filter(Boolean).join(". ")}
        right={
          <select aria-label="Peer ranking metric" value={rankingMetric} onChange={(e) => setRankingMetric(e.target.value)} style={selectStyle}>
            {PEER_RANKING_METRICS.map((m) => (
              <option key={m.metric} value={m.metric}>
                {m.label}
              </option>
            ))}
          </select>
        }
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: "1rem",
            marginBottom: "1.5rem",
          }}
        >
          <RankStat label="Rank" value={rank ? `${rank.rank} of ${rank.total}` : "-"} />
          <RankStat
            label="Percentile"
            value={rankingBenchmark.percentile != null ? ordinal(rankingBenchmark.percentile) : "-"}
          />
          <RankStat
            label="Closest peer"
            value={rankingBenchmark.closestPeer ? rankingBenchmark.closestPeer.company_name : "-"}
          />
          <RankStat
            label="Gap to closest peer"
            value={formatBenchmarkNote(rankingBenchmark, rankingDef.unit, du) ?? "-"}
          />
          <RankStat
            label="Industry leader"
            value={
              rankingBenchmark.industryLeader
                ? `${rankingBenchmark.industryLeader.company_name} (${formatByUnit(
                    rankingBenchmark.industryLeader.value,
                    rankingDef.unit,
                    du
                  )})`
                : "-"
            }
          />
          <RankStat
            label="Industry average"
            value={
              rankingBenchmark.industryAverage != null
                ? formatByUnit(rankingBenchmark.industryAverage, rankingDef.unit, du)
                : "-"
            }
          />
        </div>
        <RankChart
          rows={rankRows}
          subjectId={selected.id}
          kind={KIND_OF_UNIT[rankingDef.unit]}
          want={rankingDef.direction === "lower_is_better" ? "lower" : "higher"}
          average={rankAverage}
          ariaLabel={`Peer standing: ${rankingDef.label}`}
          caption={rankingDef.unit === "cr" ? `Amounts in ${du.crossLabel}, whatever unit each company reports in. Best first.` : rankingDef.direction === "lower_is_better" ? "Lower is better, so the lowest is first." : "Best first."}
          unitHeader={rankingDef.unit === "cr" ? du.crossLabel : undefined}
        />
      </Schedule>

      <SectorView workspace={selected} workspaces={workspaces} statements={statements} />

      <RatioCheck workspace={selected} statements={statements} />

      <Schedule title="Trend" subtitle={trendStatements.length > 0 ? `${trendBasis} basis, ${trendLabels[0]} to ${trendLabels[trendLabels.length - 1]}` : null}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "2rem" }}>
          <div>
            <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0 0 0.8rem 0" }}>Revenue ({du.ownLabel(selected.currency_unit)})</p>
            <ColumnChart data={revenueColumns} seriesLabel="Revenue" ariaLabel="Revenue by year" unitHeader={du.ownLabel(selected.currency_unit)} />
          </div>
          <div>
            <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0 0 0.8rem 0" }}>Profit after tax ({du.ownLabel(selected.currency_unit)})</p>
            <ColumnChart data={patColumns} seriesLabel="Profit after tax" ariaLabel="Profit after tax by year" unitHeader={du.ownLabel(selected.currency_unit)} />
          </div>
        </div>
        {trendStatements.length >= 2 && (
          <div style={{ marginTop: "2rem" }}>
            <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0 0 0.8rem 0" }}>Margins, as a share of revenue</p>
            <LineChart xLabels={trendLabels} xDates={trendStatements.map((st) => st.period_end_date)} series={marginSeries} kind="percent" ariaLabel="EBITDA and PAT margin by year" height={240} />
          </div>
        )}
      </Schedule>

      <Schedule title="Balance sheet mix" subtitle={latestOwnStatement ? `${latestOwnStatement.period_label}, as a share of total assets` : null}>
        {assetMix || fundingMix ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "2rem" }}>
            {assetMix && (
              <div>
                <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0 0 0.8rem 0" }}>Where the assets sit</p>
                <DonutChart parts={assetMix.parts} format={(v) => num(v)} ariaLabel="Where the assets sit" centreLabel="Total assets" centreValue={num(assetMix.whole)} unitHeader={du.ownLabel(selected.currency_unit)} />
              </div>
            )}
            {fundingMix && (
              <div>
                <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0 0 0.8rem 0" }}>How the assets are funded</p>
                <DonutChart parts={fundingMix.parts} format={(v) => num(v)} ariaLabel="How the assets are funded" centreLabel="Total assets" centreValue={num(fundingMix.whole)} unitHeader={du.ownLabel(selected.currency_unit)} />
              </div>
            )}
          </div>
        ) : (
          <p style={{ fontSize: "0.88rem", color: T.inkSoft, margin: 0 }}>Not drawn: the balance sheet needs total assets and at least one named part that fits inside it. A ring that did not add up would mislead.</p>
        )}
      </Schedule>

      <Schedule title="Capital structure">
        {debt != null && equity != null && capitalTotal != null ? (
          <>
            {hasCapitalData && (
              <div style={{ marginBottom: "1.3rem" }}>
                <SplitBar
                  ariaLabel="Capital structure: debt and equity"
                  unitHeader={du.ownLabel(selected.currency_unit)}
                  segments={[
                    { id: "debt", label: "Debt", value: debt, color: VIZ.subject, display: num(du.fromCompany(debt, selected.currency_unit)) },
                    { id: "equity", label: "Equity", value: equity, color: VIZ.secondary, display: num(du.fromCompany(equity, selected.currency_unit)) },
                  ]}
                />
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "1rem" }}>
              <RankStat label={`Total debt (${du.ownLabel(selected.currency_unit)})`} value={num(du.fromCompany(debt, selected.currency_unit))} />
              <RankStat label={`Total equity (${du.ownLabel(selected.currency_unit)})`} value={num(du.fromCompany(equity, selected.currency_unit))} />
              <RankStat label="Debt-to-equity" value={ratioX(equity > 0 ? debt / equity : null)} />
              <RankStat label="Debt-to-capital" value={capitalTotal > 0 && equity > 0 ? pct(debt / capitalTotal) : "-"} />
            </div>
            {equity <= 0 && <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0.9rem 0 0 0" }}>Equity is zero or negative, so the capital mix is not drawn and the ratios that need it are not computed.</p>}
          </>
        ) : (
          <p style={{ fontSize: "0.88rem", color: T.inkSoft, margin: 0 }}>
            No Balance Sheet data on file yet for this company.
          </p>
        )}
      </Schedule>
    </div>
  );
}
