// Sentinel autofill / notes - the named parties, kept as data. The related-party readers (relatedParty.ts, counterparty.ts) raise findings and then forget the names. This
// keeps the largest named parties with each year, so the same name can be followed across years and across companies (partyGraph.ts).
//
// Four sources, in this order when one name appears in more than one: the party-per-row table (which gives the relation), the list-per-party layout, the section 186(4)
// particulars, and company names under a transaction heading (namedRows below). Only sales, purchases, loans and guarantees are kept; pay, dividends and sitting fees are not, so an ordinary director's salary makes no link.

import type { PdfPage } from "../../extraction";
import type { Guarantee186, PartyRow, PartyType } from "./counterparty";
import { normName } from "./counterparty";
import { parseRow } from "./numeric";
import type { RptTable } from "./relatedParty";

export type PartyKind = "sale" | "purchase" | "loan_given" | "guarantee_given";
export type NoteParty = { name: string; /** Null when the page does not say how the party is related. */ relation: PartyType | null; kind: PartyKind; amount: number; previous: number | null; page: number; unit: string | null };

export const MAX_PARTIES = 30;
const IN_CRORE: Record<string, number> = { crore: 1, lakh: 0.01, million: 0.1, billion: 100 };
const UNIT = /\b(crore|lakh|million|billion)s?\b/i;
const KIND: Record<string, PartyKind | undefined> = { sale: "sale", revenue: "sale", purchase: "purchase", loan_given: "loan_given", guarantee_given: "guarantee_given" };
const RELATION: [RegExp, PartyType][] = [[/joint/i, "joint_venture"], [/associate/i, "associate"], [/owned|down|subsidiar/i, "subsidiary"]];

/** A row that names a class of party, not a party ("Joint Ventures", "Others"). */
const A_CLASS = /^(?:\W|\d)*(?:joint vent|associates?\b|(?:fellow |step.?down )?subsidiar|holding compan|(?:ultimate )?parent\b|key manag|relatives?\b|others?\b|enterprises?\b|entit(?:y|ies)\b|related part|directors?\b|kmp\b)/i;

// ---- a heading, then a line per company ----------------------------------------------------------------------------------------------------
// The commonest older layout: "Purchase of goods / services" on its own, then "JSW Energy Limited - - - - - 1,021.43 1,021.43" or "Salzer Electronics Limited 37.33".
// Used for names only: no finding is raised from it. A row counts when it ends its words with a company's legal form, sits under a heading that names one of the four
// kinds, and its figures are one (this year), two (this year, last year), or a set of columns that add up to a printed total.

const RP_PAGE = /(?:transactions?|disclosures?|balances?|dealings?)[^.\n]{0,50}related part|related part[^.\n]{0,50}(?:transactions?|disclosures?|balances?)/i;
const COMPANY = /\b(?:limited|ltd|llp|inc|llc|l\.l\.c|b\.?v|pte|plc|gmbh|s\.?a|corporation|trust)\b\.?[)\s*#@$^&]*$/i;
const HEADING: [PartyKind, RegExp][] = [
  ["guarantee_given", /\bguarantees?\b.{0,30}\b(?:given|provided|issued|on behalf)\b/i],
  ["loan_given", /\b(?:loans?|advances?|inter.?corporate deposits?|deposits?)\b.{0,30}\b(?:given|granted|made|placed|provided to|to (?:related|subsidiar|associate|joint))\b/i],
  ["purchase", /\bpurchases?\b(?! of (?:investments?|shares|equity|securities))|\bservices (?:received|availed)\b|\bsub.?contract\w* (?:charges|expenses|cost)/i],
  ["sale", /^\W*(?:[a-z\d]{1,4}[.)]\s*|\d{1,2}\s+)?(?:sales?\b(?! of (?:investments?|shares|equity|securities))|revenue from|contract revenue|income from (?:services|operations|sale|contract)|rendering of|work bills?)/i],
];
/** Money coming the other way, a balance left at the year end, or an advance for goods not yet bought: not one of the four kinds. */
const OTHER_WAY = /\b(?:advances? (?:towards?|for|against)|taken|received from|repaid|repayments?|refund\w*|recover\w*|receivables?|payables?|outstanding|balances?|written.?off|provision|interest|released|cancelled|closed|collateral|by (?:the )?(?:holding|promoter|director))\b/i;

export function namedRows(pages: PdfPage[]): Omit<NoteParty, "unit">[] {
  const out: Omit<NoteParty, "unit">[] = [];
  let onNote = 0;
  for (const p of pages) {
    // The note runs over pages: the page after one that introduces it is read too, when it still speaks of related parties.
    onNote = RP_PAGE.test(p.text) ? 2 : onNote > 0 && /related part/i.test(p.text) ? onNote - 1 : 0;
    if (!onNote) continue;
    let words: string[] = [], kind: PartyKind | null = null, relation: PartyType | null = null;
    for (const raw of p.text.split("\n")) {
      const line = raw.replace(/\s+/g, " ").trim();
      if (!line) continue;
      const row = parseRow(raw);
      const label = row?.label.replace(/^\W+/, "").trim() ?? "";
      if (!row || (label && A_CLASS.test(label) && !COMPANY.test(label))) {
        const said = row ? label : line;
        if (A_CLASS.test(said) && !HEADING.some(([, re]) => re.test(said))) { relation = /&|\band\b|\//.test(said) ? null : RELATION.find(([re]) => re.test(said))?.[1] ?? null; words = []; continue; }
        if (row) continue;
        words = [...words, line].slice(-3);
        // A heading can run over lines, so the last few lines with no figures are tried together, the shortest run that names a kind first. A run that starts in the
        // middle of a phrase takes in the line before it, so "Advance towards" / "purchase of coffee" is seen whole. No match closes the group.
        kind = null;
        for (let n = 1; n <= words.length && !kind; n++) {
          const hit = HEADING.find(([, re]) => re.test(words.slice(-n).join(" ")))?.[0];
          if (!hit) continue;
          let from = words.length - n;
          while (from > 0 && (/^[a-z]/.test(words[from]) || /(?:\b(?:towards?|for|of|and|on|to)|[&/,-])$/i.test(words[from - 1]))) from--;
          const heading = words.slice(from).join(" ");
          if (heading.length > 160 || OTHER_WAY.test(heading)) break;
          kind = hit;
        }
        relation = null;
        continue;
      }
      words = [];
      if (!kind || !COMPANY.test(label) || !/^[A-Z]/.test(label) || label.length > 90) continue;
      const cells = row.cells.map((c) => c.value), last = cells[cells.length - 1];
      const adds = cells.length >= 3 && Math.abs(cells.slice(0, -1).reduce((a, b) => a + b, 0) - last) <= Math.max(0.05, Math.abs(last) * 0.002);
      if (cells.length > 2 && !adds) continue;
      const amount = adds ? last : cells[0];
      if (amount > 0) out.push({ name: label, relation, kind, amount, previous: cells.length === 2 ? cells[1] : null, page: p.num });
    }
  }
  return out;
}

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
  for (const r of namedRows(pages)) all.push({ ...r, unit: unitOn(r.page) });
  // One entry per name and kind. The standalone and consolidated notes repeat a party, so amounts are never added across pages: the first is kept, and a relation
  // found later fills a blank one.
  const seen = new Map<string, NoteParty>();
  for (const p of all) {
    const name = p.name.replace(/\s+/g, " ").trim();
    const key = `${normName(name)}|${p.kind}`;
    if (normName(name).length < 4 || (A_CLASS.test(name) && !COMPANY.test(name)) || (p.amount <= 0 && !(p.previous && p.previous > 0))) continue;
    const was = seen.get(key);
    if (!was) seen.set(key, { ...p, name: name.slice(0, 80) });
    else {
      if (!was.relation && p.relation) was.relation = p.relation;
      if (was.previous === null && p.previous !== null && p.amount === was.amount) was.previous = p.previous;
    }
  }
  const size = (p: NoteParty) => p.amount * (IN_CRORE[p.unit ?? ""] ?? 1); // the pages of one report can be in different units
  return [...seen.values()].sort((a, b) => size(b) - size(a)).slice(0, MAX_PARTIES);
}
