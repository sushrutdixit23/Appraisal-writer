"use client";

// Where each figure came from: one period at a time, the page and the line as printed for a figure read from the PDF, the
// method and its lines for a worked-out one, and any printed line a sum needed that Sentinel keeps no field for.

import { useState } from "react";
import { SERIF, T } from "../lib/theme";
import { formatAccounting } from "../lib/viz/format";
import { bridgeLines, figureSources, HOW_LABEL, sourceCounts, type StoredSource } from "../lib/figureSources";
import type { FinancialStatement } from "../lib/types";

const cell: React.CSSProperties = { padding: "0.45rem 0.7rem", borderTop: `1px solid ${T.rule}`, fontSize: "0.8rem", textAlign: "left", verticalAlign: "top" };
const num: React.CSSProperties = { ...cell, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

export function FigureSources({ periods, stored, convert, unitLabel, missingTable }: { periods: FinancialStatement[]; stored: StoredSource[]; convert: (v: number) => number; unitLabel: string; missingTable: boolean }) {
  const latest = periods[periods.length - 1];
  const [chosen, setChosen] = useState<string>(latest?.id ?? "");
  const period = periods.find((p) => p.id === chosen) ?? latest;
  if (!period) return null;
  const rows = figureSources(period, stored);
  const counts = sourceCounts(rows);
  const bridges = bridgeLines(period);
  const said = [
    counts.read && `${counts.read} read from a printed line`,
    counts.worked_out && `${counts.worked_out} worked out from printed lines`,
    counts.ai && `${counts.ai} read by an AI model`,
    counts.typed && `${counts.typed} typed or corrected by hand`,
    counts.none && `${counts.none} with no source on file`,
  ].filter(Boolean).join(", ");
  return (
    <section aria-label="Where each figure came from" data-testid="figure-sources" style={{ background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "1.2rem 1.6rem", marginTop: "1.5rem" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "0.5rem 1rem", marginBottom: "0.3rem" }}>
        <h2 style={{ fontFamily: SERIF, fontWeight: 600, fontSize: "1.05rem", margin: 0 }}>Where each figure came from</h2>
        <span style={{ flex: 1 }} />
        <select aria-label="Period for figure sources" value={period.id} onChange={(e) => setChosen(e.target.value)} style={{ fontFamily: "inherit", fontSize: "0.8125rem", height: 36, padding: "0 0.6rem", border: `1px solid ${T.rule}`, borderRadius: 8, background: T.card, color: T.ink }}>
          {periods.map((p) => <option key={p.id} value={p.id}>{p.period_label} {p.basis}</option>)}
        </select>
      </div>
      <p data-testid="figure-sources-summary" style={{ fontSize: "0.78rem", color: T.inkSoft, margin: "0 0 0.8rem 0", lineHeight: 1.5 }}>
        {period.period_label} {period.basis}{period.source_file ? `, from ${period.source_file}` : ""}: {rows.length} figures, {said}. Open the page to see the line as the filing prints it.
        {missingTable && " Figure sources are not stored yet: the database update 20261028000000_sentinel_audit.sql has not been run."}
      </p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 640 }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...cell, borderTop: "none", fontWeight: 600 }}>Line</th>
              <th scope="col" style={{ ...num, borderTop: "none", fontWeight: 600 }}>{unitLabel}</th>
              <th scope="col" style={{ ...cell, borderTop: "none", fontWeight: 600 }}>How</th>
              <th scope="col" style={{ ...cell, borderTop: "none", fontWeight: 600 }}>Page</th>
              <th scope="col" style={{ ...cell, borderTop: "none", fontWeight: 600 }}>Printed as</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const pages = [...new Set(r.lines.map((l) => l.page).filter((p): p is number => p != null))];
              return (
                <tr key={r.field} data-field={r.field} data-how={r.how}>
                  <th scope="row" style={{ ...cell, fontWeight: 500 }}>{r.label}</th>
                  <td style={num}>{formatAccounting(convert(r.value), 2)}</td>
                  <td style={{ ...cell, color: r.how === "none" ? T.inkSoft : T.ink }}>{HOW_LABEL[r.how]}</td>
                  <td style={cell}>{pages.length ? pages.map((p) => `p.${p}`).join(", ") : "-"}</td>
                  <td style={{ ...cell, color: T.inkSoft }}>
                    {r.method && <div style={{ color: T.ink, marginBottom: r.lines.length ? "0.2rem" : 0 }}>{r.method}</div>}
                    {r.lines.map((l, i) => <div key={i}>&ldquo;{l.line}&rdquo;{l.printed ? ` ${l.printed}` : ""}</div>)}
                    {r.note && <div>{r.note}</div>}
                    {!r.method && r.lines.length === 0 && !r.note && "-"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {bridges.length > 0 && (
        <div data-testid="sum-bridges" style={{ marginTop: "0.9rem" }}>
          <h3 style={{ fontSize: "0.85rem", fontWeight: 600, margin: "0 0 0.3rem 0" }}>Printed lines a sum needed that have no field of their own</h3>
          <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.8rem", lineHeight: 1.55 }}>
            {bridges.map((b, i) => (
              <li key={i}>
                {b.check} adds up with {b.what}, {formatAccounting(b.value, 2)} as printed{b.page ? ` on p.${b.page}` : ""}.
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
