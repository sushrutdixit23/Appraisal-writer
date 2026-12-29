"use client";

// Sentinel KPIs - the company's own printed ratios beside Sentinel's working (lib/credit/ratioCheck.ts). The check on Sentinel's figures that neither Sentinel
// nor the analyst wrote. A status is always a word, with the colour only repeating it.

import { buildRatioCheck, type RatioCheckRow } from "../lib/credit/ratioCheck";
import { T } from "../lib/theme";
import type { FinancialStatement, Workspace } from "../lib/types";
import { Schedule } from "./kpiShared";

const STATUS: Record<RatioCheckRow["status"], { word: string; colour: string }> = {
  agrees: { word: "Agrees", colour: T.green },
  differs: { word: "Differs", colour: T.oxblood },
  not_checked: { word: "Not checked", colour: T.inkSoft },
};

export function RatioCheck({ workspace, statements }: { workspace: Workspace; statements: FinancialStatement[] }) {
  const rows = buildRatioCheck(workspace, statements);
  const agree = rows.filter((r) => r.status === "agrees").length;
  const differ = rows.filter((r) => r.status === "differs").length;
  const th: React.CSSProperties = { textAlign: "left", fontWeight: 600, fontSize: "0.76rem", color: T.inkSoft, padding: "0.4rem 0.6rem", borderBottom: `1px solid ${T.rule}` };
  const td: React.CSSProperties = { padding: "0.42rem 0.6rem", borderBottom: `1px solid ${T.rule}`, fontSize: "0.84rem", verticalAlign: "top" };
  const n = (v: number | null) => (v == null ? "-" : v.toLocaleString("en-IN", { maximumFractionDigits: 2 }));
  return (
    <Schedule title="The company's own ratios" subtitle={rows.length ? `${agree} agree and ${differ} differ of ${rows.length} printed figures` : null}>
      {rows.length === 0 ? (
        <p data-testid="ratio-check-none" style={{ fontSize: "0.88rem", color: T.inkSoft, margin: 0 }}>
          Reports for years from 2021-22 print the company&apos;s own ratios, and Sentinel checks its figures against them. None was found in the report read for this company.
        </p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <p style={{ fontSize: "0.85rem", color: T.inkSoft, margin: "0 0 0.8rem", maxWidth: 760 }}>
            The ratios the company prints about itself, against Sentinel&apos;s working from the statements it read. Where they agree, both are probably right. Where they differ, a line was misread or the company defines the ratio its own way.
          </p>
          <table data-testid="ratio-check" style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={th}>Ratio</th>
                <th style={th}>Year</th>
                <th style={{ ...th, textAlign: "right" }}>Company prints</th>
                <th style={{ ...th, textAlign: "right" }}>Sentinel works out</th>
                <th style={th}>Result</th>
                <th style={th}>How, or what to check</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.id}|${r.year}`} data-status={r.status}>
                  <td style={{ ...td, fontWeight: 600 }}>{r.label}</td>
                  <td style={td}>{r.year}</td>
                  <td style={{ ...td, textAlign: "right" }}>{n(r.reported)} <span style={{ color: T.inkSoft, fontSize: "0.74rem" }}>(p.{r.page})</span></td>
                  <td style={{ ...td, textAlign: "right" }}>{n(r.computed)}</td>
                  <td style={{ ...td, color: STATUS[r.status].colour, fontWeight: 600 }}>{STATUS[r.status].word}</td>
                  <td style={{ ...td, color: T.inkSoft, fontSize: "0.8rem" }}>{r.note ?? r.definition}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Schedule>
  );
}
