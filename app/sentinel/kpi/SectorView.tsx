"use client";

// Sentinel KPIs - the sector view (lib/sector/view.ts): the figures that decide credit in this company's line of business, beside its peers' median, and the
// sector warnings the notes raised. A comparison is a word as well as a colour, and is given only when two or more peers have the figure.

import { buildSectorView, formatMetric, type SectorMetric } from "../lib/sector/view";
import { T } from "../lib/theme";
import type { FinancialStatement, Workspace } from "../lib/types";
import { Schedule } from "./kpiShared";

function compare(m: SectorMetric): { word: string; colour: string } | null {
  if (m.value == null || m.peer_median == null || m.peer_count < 2) return null;
  const gap = m.value - m.peer_median;
  const near = Math.abs(gap) <= Math.max(Math.abs(m.peer_median) * 0.1, m.unit === "days" ? 5 : m.unit === "%" ? 0.01 : 0.1);
  if (near) return { word: "in line with its peers", colour: T.inkSoft };
  const better = m.better === "lower" ? gap < 0 : gap > 0;
  return better ? { word: "better than its peers", colour: T.green } : { word: "weaker than its peers", colour: T.oxblood };
}

const SEVERITY: Record<string, { word: string; colour: string }> = {
  high: { word: "High", colour: T.oxblood },
  medium: { word: "Medium", colour: T.ochre },
  info: { word: "Note", colour: T.inkSoft },
};

export function SectorView({ workspace, workspaces, statements }: { workspace: Workspace; workspaces: Workspace[]; statements: FinancialStatement[] }) {
  const v = buildSectorView(workspace, workspaces, statements);
  if (!v) return null;
  const th: React.CSSProperties = { textAlign: "left", fontWeight: 600, fontSize: "0.76rem", color: T.inkSoft, padding: "0.4rem 0.6rem", borderBottom: `1px solid ${T.rule}` };
  const td: React.CSSProperties = { padding: "0.5rem 0.6rem", borderBottom: `1px solid ${T.rule}`, fontSize: "0.86rem", verticalAlign: "top" };
  return (
    <Schedule title={`${v.title}: what decides credit`} subtitle={v.period ? `${v.period}, against ${v.peers_label}` : null}>
      <p style={{ fontSize: "0.88rem", color: T.inkSoft, margin: "0 0 0.9rem", maxWidth: 760 }}>{v.lead}</p>
      <div style={{ overflowX: "auto" }}>
        <table data-testid="sector-view" style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              <th style={th}>Figure</th>
              <th style={{ ...th, textAlign: "right" }}>{workspace.company_name}</th>
              <th style={{ ...th, textAlign: "right" }}>Peers&apos; median</th>
              <th style={th}>Against peers</th>
              <th style={th}>Why it matters</th>
            </tr>
          </thead>
          <tbody>
            {v.metrics.map((m) => {
              const c = compare(m);
              return (
                <tr key={m.id} data-metric={m.id}>
                  <td style={{ ...td, fontWeight: 600 }} title={m.formula}>{m.label}</td>
                  <td style={{ ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", color: m.value == null ? T.inkSoft : T.ink }}>{formatMetric(m.value, m.unit)}</td>
                  <td style={{ ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", color: T.inkSoft }}>
                    {m.peer_count === 0 ? (
                      "no peer has it"
                    ) : (
                      <>
                        {formatMetric(m.peer_median, m.unit)}
                        <span style={{ display: "block", fontSize: "0.72rem" }}>{m.peer_count} {m.peer_count === 1 ? "peer" : "peers"}</span>
                      </>
                    )}
                  </td>
                  <td style={{ ...td, fontWeight: 600, color: c?.colour ?? T.inkSoft }}>{c?.word ?? (m.value == null ? "-" : "too few peers to say")}</td>
                  <td style={{ ...td, color: T.inkSoft, fontSize: "0.8rem" }}>{m.why} <span style={{ whiteSpace: "nowrap" }}>({m.formula.split(":")[0]})</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {v.warnings.length > 0 && (
        <div data-testid="sector-warnings" style={{ marginTop: "1rem" }}>
          <p style={{ fontSize: "0.8rem", fontWeight: 600, color: T.ink, margin: "0 0 0.4rem" }}>What the notes raised for this sector</p>
          <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
            {v.warnings.map((w) => (
              <li key={`${w.id}|${w.page}`} style={{ fontSize: "0.84rem", margin: "0.25rem 0" }}>
                <span style={{ fontWeight: 600, color: SEVERITY[w.severity]?.colour ?? T.inkSoft }}>{SEVERITY[w.severity]?.word ?? w.severity}</span>{" "}
                {w.title} <span style={{ color: T.inkSoft }}>(p.{w.page})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {v.not_yet.length > 0 && (
        <p style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0.9rem 0 0" }}>
          Not read yet for this sector: {v.not_yet.join("; ")}. Sentinel leaves these out rather than guess them.
        </p>
      )}
    </Schedule>
  );
}
