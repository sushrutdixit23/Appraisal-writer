// Sentinel - who the company deals with, year after year, and who else in your book deals with them. The notes name the related parties one year at a time; a promoter's
// company that buys a little more each year, or that borrows from three of your borrowers, only shows when the years and the companies are laid side by side.
//
// What it is built from: the named parties stored with each annual report (autofill/notes/parties.ts). A report stored before the names were kept has none, and is listed
// as "not kept", never as "no related parties".
//
// Two things it does not claim. A shared name is a matching name, not proof of the same person or company: common names collide, so every match shows the pages to check.
// And amounts are shown in each report's own printed unit and never added across years or companies.

import { parseNotes } from "./autofill/notes";
import { normName, type PartyType } from "./autofill/notes/counterparty";
import type { NoteParty, PartyKind } from "./autofill/notes/parties";
import type { FinancialStatement, Workspace } from "./types";

export type PartyGroup = "insider" | "group" | "unstated";
export const GROUP_LABEL: Record<PartyGroup, string> = { insider: "Management, relatives and companies they control", group: "Holding company, subsidiaries, associates and joint ventures", unstated: "Relation not printed beside the name" };
export const KIND_WORD: Record<PartyKind, string> = { sale: "sold to", purchase: "bought from", loan_given: "lent to", guarantee_given: "guaranteed" };
const INSIDER: (PartyType | null)[] = ["kmp", "relative", "promoter_linked"];
export const groupOf = (r: PartyType | null): PartyGroup => (INSIDER.includes(r) ? "insider" : r === null || r === "other" ? "unstated" : "group");

export type PartyYear = { kind: PartyKind; amount: number; unit: string | null; page: number };
export type PartyNode = { key: string; name: string; relation: PartyType | null; group: PartyGroup; /** One list per year, aligned with `years`. */ by_year: PartyYear[][]; years_seen: number; in_latest: boolean };
export type PartyGraph = { years: { label: string; names: "kept" | "not_kept" }[]; parties: PartyNode[]; basis: string };

type Row = Pick<FinancialStatement, "workspace_id" | "period_type" | "period_label" | "period_end_date" | "basis" | "annual_report_notes">;
const annual = (rows: Row[], w: Pick<Workspace, "id" | "comparison_basis">) => {
  const fy = rows.filter((s) => s.workspace_id === w.id && s.period_type === "FY" && s.annual_report_notes);
  const on = fy.filter((s) => s.basis === w.comparison_basis);
  return [...(on.length ? on : fy)].sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
};

/** Null when no annual report on file has notes at all. */
export function buildPartyGraph(workspace: Pick<Workspace, "id" | "comparison_basis">, statements: Row[]): PartyGraph | null {
  const pool = annual(statements, workspace);
  const read = pool.map((s) => ({ s, notes: parseNotes(s.annual_report_notes) })).filter((x) => x.notes);
  if (read.length === 0) return null;
  const nodes = new Map<string, PartyNode>();
  read.forEach(({ notes }, y) => {
    for (const p of notes!.parties ?? []) {
      const key = normName(p.name);
      const n = nodes.get(key) ?? { key, name: p.name, relation: p.relation, group: "unstated" as PartyGroup, by_year: read.map(() => []), years_seen: 0, in_latest: false };
      n.name = p.name; // the latest year's spelling
      if (p.relation) n.relation = p.relation;
      if (p.amount > 0) n.by_year[y].push({ kind: p.kind, amount: p.amount, unit: p.unit, page: p.page });
      nodes.set(key, n);
    }
  });
  const parties = [...nodes.values()].map((n) => ({ ...n, group: groupOf(n.relation), years_seen: n.by_year.filter((x) => x.length).length, in_latest: n.by_year[read.length - 1].length > 0 })).filter((n) => n.years_seen > 0);
  const G: Record<PartyGroup, number> = { insider: 0, unstated: 1, group: 2 };
  const size = (n: PartyNode) => Math.max(0, ...n.by_year[read.length - 1].map((x) => x.amount));
  parties.sort((a, b) => Number(b.in_latest) - Number(a.in_latest) || G[a.group] - G[b.group] || b.years_seen - a.years_seen || size(b) - size(a) || a.name.localeCompare(b.name));
  return { years: read.map(({ s, notes }) => ({ label: s.period_label, names: notes!.parties ? "kept" : "not_kept" })), parties, basis: pool[pool.length - 1].basis };
}

export type SharedParty = { key: string; name: string; group: PartyGroup; companies: { workspace_id: string; company: string; dealings: { label: string; kind: PartyKind; page: number }[] }[] };

/** Names that appear as a related party of two or more of these companies. A company in the book that is itself a related party of another is included: it is the
 * plainest kind of group exposure. Insiders and unstated relations first. */
export function sharedParties(workspaces: Pick<Workspace, "id" | "company_name" | "comparison_basis">[], statements: Row[]): SharedParty[] {
  const found = new Map<string, SharedParty>();
  const touch = (key: string, name: string, group: PartyGroup) => { const x = found.get(key) ?? { key, name, group, companies: [] }; if (group === "insider") x.group = "insider"; found.set(key, x); return x; };
  for (const w of workspaces) {
    const g = buildPartyGraph(w, statements);
    for (const p of g?.parties ?? []) {
      const dealings = p.by_year.flatMap((ys, i) => ys.map((y) => ({ label: g!.years[i].label, kind: y.kind, page: y.page })));
      touch(p.key, p.name, p.group).companies.push({ workspace_id: w.id, company: w.company_name, dealings });
    }
  }
  for (const w of workspaces) {
    const hit = found.get(normName(w.company_name));
    if (hit && !hit.companies.some((c) => c.workspace_id === w.id)) hit.companies.push({ workspace_id: w.id, company: w.company_name, dealings: [] });
  }
  const G: Record<PartyGroup, number> = { insider: 0, unstated: 1, group: 2 };
  return [...found.values()].filter((x) => x.companies.length >= 2).sort((a, b) => b.companies.length - a.companies.length || G[a.group] - G[b.group] || a.name.localeCompare(b.name));
}

/** Kinds of dealing in words: "sold to, lent to". */
export const kindsLine = (xs: { kind: PartyKind }[]): string => [...new Set(xs.map((x) => KIND_WORD[x.kind]))].join(", ");
export type { NoteParty };
