"use client";

// Sentinel - the warnings across every year on file, as a grid: a row per check, a column per year. Each cell says in words what is known, so colour is never the only
// signal, and a year nobody read is hatched and labelled rather than left blank.

import { patternLine, type NotesTimeline as Timeline, type TimelineCell } from "../notesTimeline";
import { SERIF, T } from "../theme";

const card: React.CSSProperties = { background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "0.9rem 1.1rem" };
const HATCH = `repeating-linear-gradient(135deg, transparent 0 5px, rgba(88,82,69,0.14) 5px 6px)`;
const WORD = { not_raised: "Not there", not_read: "Not read", no_report: "No report" } as const;

function Cell({ c }: { c: TimelineCell }) {
  const base: React.CSSProperties = { padding: "0.35rem 0.5rem", borderTop: `1px solid ${T.rule}`, borderLeft: `1px solid ${T.rule}`, fontSize: "0.76rem", lineHeight: 1.35, whiteSpace: "nowrap", verticalAlign: "top" };
  if (c.state !== "raised") return <td data-state={c.state} style={{ ...base, color: T.inkSoft, background: c.state === "not_raised" ? undefined : HATCH }}>{WORD[c.state]}</td>;
  const high = c.severity === "high";
  return (
    <td data-state="raised" data-severity={c.severity} title={c.title} style={{ ...base, background: high ? "rgba(122,30,44,0.10)" : "rgba(122,82,0,0.10)", color: high ? T.oxblood : T.ochre }}>
      <strong>{high ? "High" : "Medium"}</strong>{c.figure_text ? ` ${c.figure_text}` : ""}
      <span style={{ display: "block", color: T.inkSoft }}>{c.page != null ? `p.${c.page}` : ""}{c.count > 1 ? `, ${c.count} findings` : ""}</span>
    </td>
  );
}

export default function NotesTimeline({ timeline }: { timeline: Timeline }) {
  const { years, rows } = timeline;
  const holes = years.filter((y) => !y.has_report).map((y) => y.label);
  return (
    <section aria-label="Warnings by year" style={{ marginBottom: "1.8rem" }} data-testid="notes-timeline">
      <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Warnings by year, {years[0].label} to {years[years.length - 1].label}</h2>
      <div style={card}>
        <p style={{ margin: 0, fontSize: "0.84rem", color: T.inkSoft, lineHeight: 1.55 }} data-testid="timeline-note">
          &quot;Not there&quot; means the note was read that year and the problem was not in it. &quot;Not read&quot; and &quot;No report&quot; mean nobody knows.
          {holes.length ? ` No annual report is on file for ${holes.join(", ")}.` : ""} The figure is the first one in each finding.
        </p>
        {rows.length === 0 ? (
          <p style={{ margin: "0.6rem 0 0 0", fontSize: "0.88rem" }}>Nothing at medium or high was raised in any year read.</p>
        ) : (
          <div style={{ overflowX: "auto", marginTop: "0.8rem" }} role="region" aria-label="Warnings by year, scrollable table" tabIndex={0}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  <th scope="col" style={{ textAlign: "left", fontSize: "0.72rem", fontWeight: 600, color: T.inkSoft, padding: "0 0.5rem 0.35rem 0", minWidth: 260 }}>Check</th>
                  {years.map((y) => <th key={y.end} scope="col" style={{ textAlign: "left", fontSize: "0.72rem", fontWeight: 600, color: T.inkSoft, padding: "0 0.5rem 0.35rem 0.5rem" }}>{y.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} data-testid="timeline-row" data-key={r.key} data-pattern={r.pattern}>
                    <th scope="row" style={{ textAlign: "left", fontWeight: 400, padding: "0.35rem 0.8rem 0.45rem 0", borderTop: `1px solid ${T.rule}`, fontSize: "0.84rem", lineHeight: 1.4, verticalAlign: "top" }}>
                      {r.title}
                      <span style={{ display: "block", fontSize: "0.76rem", color: T.inkSoft }}>{r.where}. {patternLine(r, years)}</span>
                    </th>
                    {r.cells.map((c, i) => <Cell key={years[i].end} c={c} />)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
