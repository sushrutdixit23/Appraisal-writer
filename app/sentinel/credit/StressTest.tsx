"use client";

// Sentinel - Credit: if sales fall 10, 20 or 30%, what is left of interest cover, net debt to EBITDA and the covenants on file.
// The model is lib/credit/stress.ts; this draws it and lets the analyst change the share of costs that move with sales.

import { useState } from "react";
import Link from "next/link";
import { covenantFigure, METRIC_INFO, type CovenantRow } from "../lib/covenants";
import { DEFAULT_VARIABLE_SHARE, runStress, stressBase } from "../lib/credit/stress";
import { SERIF, T } from "../lib/theme";
import type { FinancialStatement } from "../lib/types";

const SHARES = [0.4, 0.6, 0.8];

export function StressTest({ statement, covenants, workspaceId, canEditCovenants, amt, unit, today }: { statement: FinancialStatement | null; covenants: CovenantRow[]; workspaceId: string; canEditCovenants: boolean; amt: (x: number | null) => string; unit: string; today: string }) {
  const [share, setShare] = useState(DEFAULT_VARIABLE_SHARE);
  const base = stressBase(statement, share);
  const head = <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.3rem", color: T.ink, margin: "2.2rem 0 0.4rem" }}>If sales fall</h2>;
  if ("missing" in base) {
    return (
      <>
        {head}
        <p data-testid="stress-missing" style={{ fontSize: "0.88rem", color: T.inkSoft, background: T.card, border: `1px dashed ${T.rule}`, borderRadius: 3, padding: "0.8rem 1rem", maxWidth: 760 }}>{base.missing}</p>
      </>
    );
  }
  const r = runStress(base, covenants, today);
  const cell: React.CSSProperties = { padding: "0.45rem 0.7rem", borderTop: `1px solid ${T.rule}`, fontSize: "0.85rem", textAlign: "right", fontVariantNumeric: "tabular-nums" };
  const th: React.CSSProperties = { ...cell, borderTop: "none", fontWeight: 600 };
  const x = (v: number | null) => (v == null ? "n/a" : `${v.toFixed(2)}x`);
  const tone = (status: string) => (status === "breach" ? T.oxblood : status === "tight" ? T.ochre : T.ink);
  const usesCogs = base.variable_basis.startsWith("cost of goods sold");
  return (
    <>
      {head}
      <p style={{ fontSize: "0.9rem", color: T.inkSoft, margin: "0 0 1rem", maxWidth: 760, lineHeight: 1.5 }}>
        {base.statement.period_label} ({base.statement.basis}) with sales 10, 20 and 30% lower. Costs that move with sales fall with them ({base.variable_basis}); the rest stay, so each rupee of sales lost takes {Math.round((base.contribution / base.revenue) * 100)} paise off EBITDA. Finance costs, debt and cash stay where they were, and equity loses the year&apos;s lost profit after tax. A sensitivity on one year&apos;s figures, not a forecast.
      </p>
      {!usesCogs && (
        <div role="group" aria-label="Costs that move with sales" style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center", marginBottom: "0.8rem" }}>
          <span style={{ fontSize: "0.82rem", fontWeight: 600, color: T.inkSoft }}>Costs that move with sales</span>
          {SHARES.map((s) => (
            <button key={s} type="button" aria-pressed={share === s} onClick={() => setShare(s)} style={{ fontFamily: "inherit", fontSize: "0.8125rem", fontWeight: 600, height: 36, padding: "0 0.85rem", borderRadius: 8, cursor: "pointer", border: `1px solid ${share === s ? T.ink : T.rule}`, background: share === s ? T.ink : T.card, color: share === s ? T.background : T.ink }}>
              {Math.round(s * 100)}% of operating costs
            </button>
          ))}
        </div>
      )}
      <div data-testid="stress" style={{ overflowX: "auto", maxWidth: 860 }}>
        <table style={{ borderCollapse: "collapse", width: "100%", background: T.card, border: `1px solid ${T.rule}` }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...th, textAlign: "left" }}>Sales</th>
              {r.cases.map((c) => <th key={c.drop} scope="col" style={th}>{c.drop === 0 ? `As filed` : `${Math.round(c.drop * 100)}% lower`}</th>)}
            </tr>
          </thead>
          <tbody>
            <tr><th scope="row" style={{ ...cell, textAlign: "left", fontWeight: 500 }}>Revenue ({unit})</th>{r.cases.map((c) => <td key={c.drop} style={cell}>{amt(c.revenue)}</td>)}</tr>
            <tr><th scope="row" style={{ ...cell, textAlign: "left", fontWeight: 500 }}>EBITDA ({unit})</th>{r.cases.map((c) => <td key={c.drop} style={cell}>{amt(c.ebitda)}</td>)}</tr>
            <tr data-row="interest-cover"><th scope="row" style={{ ...cell, textAlign: "left", fontWeight: 500 }}>Interest cover</th>{r.cases.map((c) => <td key={c.drop} style={{ ...cell, color: c.interest_cover != null && c.interest_cover < 1 ? T.oxblood : T.ink }}>{x(c.interest_cover)}</td>)}</tr>
            <tr><th scope="row" style={{ ...cell, textAlign: "left", fontWeight: 500 }}>Net debt / EBITDA</th>{r.cases.map((c) => <td key={c.drop} style={cell}>{c.ebitda <= 0 && (base.net_debt ?? 0) > 0 ? "EBITDA not positive" : x(c.net_debt_ebitda)}</td>)}</tr>
            {r.cases[0].covenants.map((_, i) => {
              const cov = covenants[i];
              const side = cov.comparator === "max" ? "at most" : "at least";
              return (
                <tr key={cov.id ?? cov.name} data-row="covenant">
                  <th scope="row" style={{ ...cell, textAlign: "left", fontWeight: 500 }}>{cov.name}: {METRIC_INFO[cov.metric].label} {side} {covenantFigure(cov.metric, cov.limit_value)}</th>
                  {r.cases.map((c) => {
                    const res = c.covenants[i];
                    return <td key={c.drop} data-status={res.status} style={{ ...cell, color: tone(res.status) }}>{res.value == null ? (res.status === "breach" ? "breached" : "n/a") : `${covenantFigure(cov.metric, res.value)}${res.status === "breach" ? ", breached" : res.status === "tight" ? ", tight" : ""}`}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul data-testid="stress-breaks" style={{ fontSize: "0.85rem", color: T.ink, margin: "0.8rem 0 0", paddingLeft: "1.1rem", lineHeight: 1.55, maxWidth: 760 }}>
          <li>
            {r.breakeven_interest === 0
              ? `Operating profit already does not cover finance costs in ${base.statement.period_label}.`
              : r.breakeven_interest == null
                ? "Operating profit covers finance costs on this model however far sales fall."
                : `Operating profit stops covering finance costs (interest cover 1.0x) once sales fall about ${(r.breakeven_interest * 100).toFixed(0)}%.`}
          </li>
          {r.covenant_breaks.map((b) => <li key={b.covenant.id ?? b.covenant.name}>{b.covenant.name}: {b.drop === 0 ? b.why : b.drop == null ? b.why : `breached once sales fall about ${(b.drop * 100).toFixed(0)}%.`}</li>)}
        </ul>
        {covenants.length === 0 && (
          <p style={{ fontSize: "0.82rem", color: T.inkSoft, marginTop: "0.6rem" }}>
            No covenants on file for this company{canEditCovenants ? <>. Add the sanction letter&apos;s limits on <Link href={`/sentinel/covenants?workspace=${workspaceId}`} style={{ color: T.link }}>Covenants</Link> to test them here.</> : "."}
          </p>
        )}
      </div>
    </>
  );
}
