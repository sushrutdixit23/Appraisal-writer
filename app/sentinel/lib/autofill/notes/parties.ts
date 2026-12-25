// Sentinel autofill / notes - the named parties, kept as data. The related-party readers (relatedParty.ts, counterparty.ts) raise findings and then forget the names. This
// keeps the largest named parties with each year, so the same name can be followed across years and across companies (partyGraph.ts).
//
// Three sources, in this order when one name appears in more than one: the party-per-row table (which gives the relation), the list-per-party layout, and the section
// 186(4) particulars. Only sales, purchases, loans and guarantees are kept; pay, dividends and sitting fees are not, so an ordinary director's salary makes no link.

import type { PdfPage } from "../../extraction";
import type { Guarantee186, PartyRow, PartyType } from "./counterparty";
import { normName } from "./counterparty";
import type { RptTable } from "./relatedParty";

export type PartyKind = "sale" | "purchase" | "loan_given" | "guarantee_given";
export type NoteParty = { name: string; /** Null when the page does not say how the party is related. */ relation: PartyType | null; kind: PartyKind; amount: number; previous: number | null; page: number; unit: string | null };

export const MAX_PARTIES = 30;
const UNIT = /\b(crore|lakh|million|billion)s?\b/i;
const KIND: Record<string, PartyKind | undefined> = { sale: "sale", revenue: "sale", purchase: "purchase", loan_given: "loan_given", guarantee_given: "guarantee_given" };
const RELATION: [RegExp, PartyType][] = [[/joint/i, "joint_venture"], [/associate/i, "associate"], [/owned|down|subsidiar/i, "subsidiary"]];

export function collectParties(pages: PdfPage[], rows: PartyRow[], tables: RptTable[], g186: Guarantee186[]): NoteParty[] {
  const unitOn = (n: number) => UNIT.exec(pages.find((p) => p.num === n)?.text.slice(0, 2500) ?? "")?.[1]?.toLowerCase() ?? null;
  const all: NoteParty[] = [];
  for (const r of rows) { const kind = KIND[r.kind]; if (kind) all.push({ name: r.party, relation: r.type, kind, amount: r.current, previous: r.previous, page: r.page, unit: unitOn(r.page) }); }
  const latest = Math.max(0, ...tables.map((t) => t.year_hint ?? 0));
  for (const t of tables) {
    if (t.layout !== "by_party" || (t.year_hint ?? 0) !== latest) continue;
    for (const r of t.rows) { const kind = KIND[r.kind]; if (kind) all.push({ name: r.label, relation: null, kind, amount: r.total, previous: null, page: t.page, unit: t.unit }); }
  }
  for (const g of g186) all.push({ name: g.party, relation: g.relation ? RELATION.find(([re]) => re.test(g.relation!))?.[1] ?? null : null, kind: g.kind === "loan" ? "loan_given" : "guarantee_given", amount: g.amount, previous: null, page: g.page, unit: unitOn(g.page) });
  // One entry per name and kind. The standalone and consolidated notes repeat a party, so amounts are never added across pages: the first is kept, and a relation
  // found later fills a blank one.
  const seen = new Map<string, NoteParty>();
  for (const p of all) {
    const name = p.name.replace(/\s+/g, " ").trim();
    const key = `${normName(name)}|${p.kind}`;
    if (normName(name).length < 4 || (p.amount <= 0 && !(p.previous && p.previous > 0))) continue;
    const was = seen.get(key);
    if (!was) seen.set(key, { ...p, name: name.slice(0, 80) });
    else if (!was.relation && p.relation) was.relation = p.relation;
  }
  return [...seen.values()].sort((a, b) => b.amount - a.amount).slice(0, MAX_PARTIES);
}
