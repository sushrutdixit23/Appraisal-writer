"use client";

// Sentinel - who the company deals with: a picture of the latest named year, the same facts as a table for every year, and, on request, the names it shares with the
// other companies the reader can see. The picture never carries anything the table does not.

import { useState } from "react";
import Link from "next/link";
import { supabase } from "../../../lib/supabase";
import { GROUP_LABEL, KIND_WORD, kindsLine, sharedParties, type PartyGraph as Graph, type PartyGroup, type PartyNode, type SharedParty } from "../partyGraph";
import { SANS, SERIF, T } from "../theme";
import type { FinancialStatement, Workspace } from "../types";

const card: React.CSSProperties = { background: T.card, border: `1px solid ${T.rule}`, borderRadius: 3, padding: "0.9rem 1.1rem" };
const COLOUR: Record<PartyGroup, string> = { insider: T.oxblood, group: T.accent, unstated: T.inkSoft };
const SHAPE_WORD: Record<PartyGroup, string> = { insider: "diamond", group: "circle", unstated: "square" };
const PER_SIDE = 7, ROW = 40, W = 760, MID = W / 2;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const money = (a: number, unit: string | null) => `${a.toLocaleString("en-IN", { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ""}`;

function Mark({ x, y, group }: { x: number; y: number; group: PartyGroup }) {
  const fill = COLOUR[group];
  if (group === "insider") return <path d={`M${x} ${y - 7} L${x + 7} ${y} L${x} ${y + 7} L${x - 7} ${y} Z`} fill={fill} />;
  if (group === "unstated") return <rect x={x - 5} y={y - 5} width={10} height={10} fill={fill} />;
  return <circle cx={x} cy={y} r={6} fill={fill} />;
}

function Picture({ company, parties, at, label }: { company: string; parties: PartyNode[]; at: number; label: string }) {
  // Insiders on the left, everyone else on the right, so the side is a signal as well as the shape.
  const left = parties.filter((p) => p.group === "insider").slice(0, PER_SIDE), right = parties.filter((p) => p.group !== "insider").slice(0, PER_SIDE);
  const rows = Math.max(left.length, right.length, 2), H = rows * ROW + 24;
  const biggest = Math.max(1, ...[...left, ...right].flatMap((p) => p.by_year[at].map((d) => d.amount)));
  const draw = (list: PartyNode[], side: -1 | 1) => list.map((p, i) => {
    const x = MID + side * 170, y = 12 + ROW / 2 + (i + (rows - list.length) / 2) * ROW, from = MID + side * 82;
    const top = Math.max(...p.by_year[at].map((d) => d.amount));
    return (
      <g key={p.key}>
        <path d={`M${from} ${H / 2} C${from + side * 45} ${H / 2} ${x - side * 45} ${y} ${x} ${y}`} fill="none" stroke={COLOUR[p.group]} strokeOpacity={0.55} strokeWidth={1.25 + 6 * Math.sqrt(top / biggest)} />
        <Mark x={x} y={y} group={p.group} />
        <text x={x + side * 13} y={y - 2} textAnchor={side < 0 ? "end" : "start"} fontSize={12.5} fontWeight={600} fill={T.ink}>{cut(p.name, 30)}</text>
        <text x={x + side * 13} y={y + 13} textAnchor={side < 0 ? "end" : "start"} fontSize={11.5} fill={T.inkSoft}>{cut(p.by_year[at].map((d) => `${KIND_WORD[d.kind]} ${money(d.amount, d.unit)}`).join("; "), 34)}</text>
      </g>
    );
  });
  const shown = left.length + right.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${company} and ${shown} named related parties in ${label}. The table below lists the same names and amounts.`} style={{ width: "100%", height: "auto", display: "block", fontFamily: SANS }} data-testid="party-picture">
      {draw(left, -1)}
      {draw(right, 1)}
      <rect x={MID - 82} y={H / 2 - 21} width={164} height={42} rx={3} fill={T.accent} />
      <text x={MID} y={H / 2 + 1} textAnchor="middle" fontSize={13} fontWeight={600} fill={T.card}>{cut(company, 22)}</text>
      <text x={MID} y={H / 2 + 15} textAnchor="middle" fontSize={11} fill={T.card}>{label}</text>
    </svg>
  );
}

type Shared = { state: "idle" | "loading" } | { state: "error"; message: string } | { state: "done"; found: SharedParty[]; companies: number };

export default function PartyGraph({ graph, workspace, workspaces }: { graph: Graph; workspace: Workspace; workspaces: Workspace[] }) {
  const [shared, setShared] = useState<Shared>({ state: "idle" });
  const { years, parties } = graph;
  let at = years.length - 1;
  while (at > 0 && !parties.some((p) => p.by_year[at].length)) at--;
  const drawn = parties.filter((p) => p.by_year[at].length);
  const notKept = years.filter((y) => y.names === "not_kept").map((y) => y.label);
  const groups = (["insider", "group", "unstated"] as PartyGroup[]).filter((g) => drawn.some((p) => p.group === g));

  async function look() {
    setShared({ state: "loading" });
    const { data, error } = await supabase.from("sentinel_statements").select("workspace_id,period_type,period_label,period_end_date,basis,annual_report_notes").eq("period_type", "FY").in("workspace_id", workspaces.map((w) => w.id));
    if (error) return setShared({ state: "error", message: error.message });
    const rows = (data ?? []) as FinancialStatement[];
    const found = sharedParties(workspaces, rows).filter((s) => s.companies.some((c) => c.workspace_id === workspace.id));
    setShared({ state: "done", found, companies: new Set(rows.filter((r) => r.annual_report_notes).map((r) => r.workspace_id)).size });
  }

  const th: React.CSSProperties = { textAlign: "left", fontSize: "0.72rem", fontWeight: 600, color: T.inkSoft, padding: "0 0.6rem 0.35rem 0" };
  const td: React.CSSProperties = { padding: "0.35rem 0.6rem 0.4rem 0", borderTop: `1px solid ${T.rule}`, fontSize: "0.8rem", lineHeight: 1.4, verticalAlign: "top" };
  return (
    <section aria-label="Related parties by name" style={{ marginBottom: "1.8rem" }} data-testid="party-graph">
      <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: "1.15rem", margin: "0 0 0.6rem 0" }}>Who it deals with</h2>
      <div style={card}>
        {parties.length === 0 ? (
          <p style={{ margin: 0, fontSize: "0.88rem", lineHeight: 1.6 }} data-testid="party-none">
            {notKept.length === years.length ? "These annual reports were stored before party names were kept. Import one again to list them." : `No named party was read in ${years.filter((y) => y.names === "kept").map((y) => y.label).join(", ")}. Many reports print related parties in a layout with no names beside the amounts; this is not a statement that there are none.`}
          </p>
        ) : (
          <>
            <Picture company={workspace.company_name} parties={drawn} at={at} label={years[at].label} />
            <p style={{ margin: "0.4rem 0 0 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.55 }}>
              {groups.map((g) => <span key={g} style={{ marginRight: "1rem", whiteSpace: "nowrap" }}><svg width={14} height={14} viewBox="0 0 14 14" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-2px", marginRight: 4 }}><Mark x={7} y={7} group={g} /></svg>{GROUP_LABEL[g]} ({SHAPE_WORD[g]})</span>)}
            </p>
            <div style={{ overflowX: "auto", marginTop: "0.8rem" }} role="region" aria-label="Related parties by year, scrollable table" tabIndex={0}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead><tr><th scope="col" style={{ ...th, minWidth: 220 }}>Party</th>{years.map((y) => <th key={y.label} scope="col" style={th}>{y.label}</th>)}</tr></thead>
                <tbody>
                  {parties.map((p) => (
                    <tr key={p.key} data-testid="party-row" data-group={p.group}>
                      <th scope="row" style={{ ...td, textAlign: "left", fontWeight: 600 }}>{p.name}<span style={{ display: "block", fontWeight: 400, fontSize: "0.76rem", color: p.group === "insider" ? T.oxblood : T.inkSoft }}>{GROUP_LABEL[p.group]}</span></th>
                      {p.by_year.map((ds, i) => <td key={years[i].label} style={{ ...td, color: ds.length ? T.ink : T.inkSoft }}>{ds.length ? ds.map((d, k) => <span key={k} style={{ display: "block" }}>{KIND_WORD[d.kind]} {money(d.amount, d.unit)} <span style={{ color: T.inkSoft }}>p.{d.page}</span></span>) : years[i].names === "not_kept" ? "Names not kept" : "Not named"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p style={{ margin: "0.7rem 0 0 0", fontSize: "0.78rem", color: T.inkSoft, lineHeight: 1.55 }}>
              The largest named parties for sales, purchases, loans and guarantees, in each report&apos;s own unit. {notKept.length ? `${notKept.join(", ")} ${notKept.length === 1 ? "was" : "were"} stored before names were kept; import again to fill ${notKept.length === 1 ? "it" : "them"}. ` : ""}Pay and dividends are left out.
            </p>
            {workspaces.length > 1 && (
              <div style={{ marginTop: "0.8rem", paddingTop: "0.7rem", borderTop: `1px solid ${T.rule}` }}>
                {shared.state !== "done" && <button type="button" onClick={look} disabled={shared.state === "loading"} data-testid="party-shared-look" style={{ fontFamily: "inherit", fontSize: "0.82rem", fontWeight: 600, padding: "0.4rem 0.9rem", border: `1px solid ${T.accent}`, borderRadius: 3, background: "transparent", color: T.accent, cursor: "pointer" }}>{shared.state === "loading" ? "Looking..." : "Find these names in your other companies"}</button>}
                <div aria-live="polite" data-testid="party-shared">
                  {shared.state === "error" && <p role="alert" style={{ margin: "0.5rem 0 0 0", fontSize: "0.82rem", color: T.oxblood }}>Could not load the other companies: {shared.message}</p>}
                  {shared.state === "done" && (shared.found.length === 0
                    ? <p style={{ margin: 0, fontSize: "0.84rem", lineHeight: 1.55 }}>None of these names appears in the notes of your other companies ({shared.companies} with an annual report on file). Only reports whose names were kept can match.</p>
                    : <>
                      <p style={{ margin: "0 0 0.3rem 0", fontSize: "0.84rem", lineHeight: 1.55 }}><strong>{shared.found.length} name{shared.found.length === 1 ? "" : "s"} in more than one company.</strong> A matching name is not proof it is the same party: check the pages.</p>
                      <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.82rem", lineHeight: 1.6 }}>
                        {shared.found.map((s) => <li key={s.key} data-testid="party-shared-item"><strong>{s.name}</strong>: {s.companies.map((c, i) => <span key={c.workspace_id}>{i ? "; " : ""}<Link href={`/sentinel/projects/${c.workspace_id}`} style={{ color: T.accent }}>{c.company}</Link>{c.dealings.length ? ` (${kindsLine(c.dealings)}, ${c.dealings.map((d) => `${d.label} p.${d.page}`).join(", ")})` : " (a company in your list)"}</span>)}</li>)}
                      </ul>
                    </>)}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
