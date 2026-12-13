// Sentinel autofill / notes - who the company deals with, not only how much. Two layouts the related-party reader (relatedParty.ts) does not read, and the question
// it does not ask: is the money going to people who own or run the company, or to companies they control, rather than to its own subsidiaries?
//
// 1. The party-per-row table. A heading per type of transaction ("1 Sale of Goods / Services :-"), then a line per party, with a pair of columns (this year, last
//    year) for each type of party (subsidiaries, key management personnel, other related parties). The party's type is its column; whether an "other related party"
//    is controlled by the promoters is read from the company's own list of related parties ("Enterprises significantly influenced by Key Management Personnel").
// 2. The particulars of loans, guarantees and investments under section 186(4) of the Companies Act, 2013: a list of who the company lent to or guaranteed for,
//    with the relation ("Subsidiary", "Joint Venture") printed beside each, or left blank when there is none.
//
// Rules (starting assumptions, written down before the back-test reports were run):
//   - Loans, advances or guarantees given in the year to key management personnel, their relatives or an enterprise they control: high.
//   - The largest related-party customer, or supplier, in the year is an enterprise the promoters or management control: high. Selling mostly to a company the
//     promoter owns is the plainest way to book revenue that may not be collected.
//   The first two started at medium (high at 5% of net worth for the loans). They were raised to high by docs/backtest/AMENDMENT-2026-12-13-c.md, after the
//   Gensol FY24 report showed both and was not flagged; net worth is often unread on full annual reports, so a share-of-net-worth test rarely fired.
//   - A guarantee or loan under section 186(4) to a party that is not the company's own subsidiary, joint venture or associate: medium; high at 15% of net worth.
// What it does not do: judge arm's length, or follow the money. A finding says where to look.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { parseRow } from "./numeric";

export type PartyType = "subsidiary" | "associate" | "joint_venture" | "kmp" | "relative" | "promoter_linked" | "holding" | "other";
export type TxKind = "sale" | "purchase" | "loan_given" | "guarantee_given" | "other";
export type PartyRow = { party: string; type: PartyType; kind: TxKind; heading: string; current: number; previous: number; page: number; text: string };
export type Guarantee186 = { party: string; relation: string | null; kind: "guarantee" | "loan"; amount: number; page: number; text: string };

const TYPE_HEADS: [PartyType, RegExp][] = [
  ["kmp", /key\s+management\s+personnel|\bKMP\b/i],
  ["relative", /relatives?\b/i],
  ["joint_venture", /joint\s+ventures?/i],
  ["associate", /associates?\b/i],
  ["holding", /holding\s+compan(?:y|ies)/i],
  ["subsidiary", /(?<!fellow\s)subsidiar(?:y|ies)/i],
  ["other", /other\s+related\s+part(?:y|ies)|enterprises?\s+(?:over\s+which|significantly|controlled|owned)/i],
];
const TX: [TxKind, RegExp][] = [
  ["loan_given", /loans?\s*(?:&|and)?\s*(?:advances?)?\s*(?:given|granted|made)|advances?\s+given|inter-?corporate deposits?\s+(?:given|placed)/i],
  ["guarantee_given", /guarantees?\s+(?:given|provided|issued)|corporate guarantee/i],
  ["sale", /sale\s+of|revenue\s+from|income\s+from\s+(?:sale|services|operations)/i],
  ["purchase", /purchases?\s+of|services\s+received/i],
];
const txOf = (h: string): TxKind => TX.find(([, re]) => re.test(h))?.[0] ?? "other";
const INTRODUCES = /related\s+part/i;

/** Lower-case letters only, with the usual abbreviations spelt out, so "Blu-Smart Mobility Pvt Ltd" matches "Blu-Smart Mobility Private Limited". */
export const normName = (s: string) =>
  s.toLowerCase().replace(/\(.*?\)/g, " ").replace(/\bpvt\b\.?/g, "private").replace(/\bltd\b\.?/g, "limited").replace(/\bco\b\.?/g, "company").replace(/[^a-z]/g, "");

/** Names the company lists as enterprises its key management, directors, promoters or their relatives control or influence. */
export function promoterLinkedNames(pages: PdfPage[]): Set<string> {
  const out = new Set<string>();
  const START = /enterprises?[^\n]{0,80}(?:influenced|controlled|owned|interested)[^\n]{0,80}(?:key\s+management|directors?|promoters?|relatives|KMP)/i;
  for (const p of pages) {
    if (!INTRODUCES.test(p.text)) continue;
    const lines = p.text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (!START.test(lines[i])) continue;
      for (let j = i + 1; j < Math.min(lines.length, i + 60); j++) {
        const t = lines[j].trim();
        const m = /^(?:[-–•·*]|\(?[ivx]{1,4}\)|\(?[a-z]\)|\d{1,2}[.)]?)\s+(.{4,120})$/i.exec(t);
        if (!m) { if (t === "" ) continue; break; }
        // A numbered line that names another class of party ends the list.
        if (TYPE_HEADS.some(([, re]) => re.test(m[1])) && !/limited|llp|llc|private|trust|foundation/i.test(m[1])) break;
        out.add(normName(m[1]));
      }
    }
  }
  return out;
}

// ---- the party-per-row table --------------------------------------------------------------------------------------------------

/** The party types in the header, in column order, and whether this year comes first in each pair. Null when the page is not this layout. */
function header(text: string): { types: PartyType[]; currentFirst: boolean } | null {
  const firstFig = text.split("\n").findIndex((l) => { const r = parseRow(l); return !!r && r.cells.length >= 4; });
  const head = text.split("\n").slice(0, firstFig < 0 ? 40 : firstFig).join(" ").replace(/\s+/g, " ");
  const found: { at: number; end: number; type: PartyType }[] = [];
  for (const [type, re] of TYPE_HEADS) {
    const g = new RegExp(re.source, "gi");
    for (let m = g.exec(head); m; m = g.exec(head)) found.push({ at: m.index, end: m.index + m[0].length, type });
  }
  found.sort((a, b) => a.at - b.at);
  // "Relatives of key management personnel" is one column, not two: a type found inside another's words is dropped.
  const types: PartyType[] = [];
  let lastEnd = -1;
  for (const f of found) { if (f.at < lastEnd) continue; types.push(f.type); lastEnd = f.type === "relative" || (f.type === "other" && /^enterprise/i.test(head.slice(f.at))) ? f.end + 60 : f.end; }
  const all = [...head.matchAll(/(?:year\s+ended|as\s+at)[^0-9]{0,30}\d{1,2}\s*,?\s*(20\d\d)/gi)].map((m) => Number(m[1]));
  // The column headings alternate (2024 2023 2024 2023 ...); a page title before them ("for the year ended March 31, 2024") is skipped.
  const alternates = (ys: number[]) => ys.length >= 4 && Math.abs(ys[0] - ys[1]) === 1 && ys.every((y, i) => i < 2 || y === ys[i - 2]);
  const from = all.findIndex((_, i) => alternates(all.slice(i)));
  if (types.length < 2 || from < 0) return null;
  const years = all.slice(from);
  return { types: [...new Set(types)].length === types.length ? types : types.filter((t, i) => types.indexOf(t) === i), currentFirst: years[0] > years[1] };
}

export function readPartyRows(pages: PdfPage[], linked = promoterLinkedNames(pages)): PartyRow[] {
  const out: PartyRow[] = [];
  for (const p of pages) {
    if (!INTRODUCES.test(p.text)) continue;
    const h = header(p.text);
    if (!h) continue;
    const k = h.types.length;
    let heading = "";
    let name: string[] = [];
    let inHeading = false;
    for (const raw of p.text.split("\n")) {
      const t = raw.replace(/\s+/g, " ").trim();
      if (t === "") continue;
      const row = parseRow(raw);
      const startsHeading = /^\d{1,2}\s+[A-Za-z]/.test(t) && !(row && row.cells.length === 2 * k && row.label !== "" && !/^\d/.test(row.label));
      if (startsHeading || inHeading) {
        heading = inHeading ? `${heading} ${t}` : t.replace(/^\d{1,2}\s+/, "");
        inHeading = !/:-?\s*$|:\s*-\s*$/.test(t) && heading.length < 80;
        name = [];
        continue;
      }
      if (!row || row.cells.length !== 2 * k) {
        if (!row) { name.push(t); if (name.length > 4) name.shift(); }
        continue;
      }
      const party = (row.label || name.join(" ")).replace(/\s+/g, " ").trim();
      name = [];
      if (!heading || !/[A-Za-z]{3}/.test(party) || /^(?:total|sub-?total)/i.test(party)) continue;
      const cells = row.cells.map((c) => c.value);
      // The party's column: the pair with a figure in it.
      for (let c = 0; c < k; c++) {
        const cur = cells[2 * c + (h.currentFirst ? 0 : 1)], prev = cells[2 * c + (h.currentFirst ? 1 : 0)];
        if (!cur && !prev) continue;
        let type = h.types[c];
        if (type === "other" && linked.has(normName(party))) type = "promoter_linked";
        out.push({ party, type, kind: txOf(heading), heading, current: cur ?? 0, previous: prev ?? 0, page: p.num, text: row.text });
      }
    }
  }
  return out;
}

// ---- section 186(4) particulars ------------------------------------------------------------------------------------------------

const GROUP = /\b(?:wholly[\s-]*owned|step[\s-]*down|subsidiar(?:y|ies)|joint\s+ventures?|associates?)\b/i;

export function read186(pages: PdfPage[]): Guarantee186[] {
  const out: Guarantee186[] = [];
  for (const p of pages) {
    const at = p.text.search(/section\s*186\s*\(\s*4\s*\)/i);
    if (at < 0) continue;
    const lines = p.text.slice(at).split("\n");
    let kind: "guarantee" | "loan" | null = null;
    let item: string[] = [];
    const flush = () => {
      if (!kind || item.length === 0) { item = []; return; }
      const text = item.join(" ").replace(/\s+/g, " ").trim();
      item = [];
      const amt = /(?:^|\s)(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})|\d+\.\d{1,2})(?=\s|$)/.exec(text);
      if (!amt) return;
      const party = text.slice(0, amt.index).replace(GROUP, "").replace(/\s+for\s+.*$/i, "").replace(/^[IVX]{1,4}\s+|^\(?[a-z0-9]{1,3}[.)]\s+/i, "").trim();
      if (!/[A-Za-z]{3}/.test(party)) return;
      const rel = GROUP.exec(text)?.[0] ?? null;
      out.push({ party: party.slice(0, 100), relation: rel, kind, amount: Number(amt[1].replace(/,/g, "")), page: p.num, text: text.slice(0, 240) });
    };
    for (let i = 1; i < lines.length && i < 120; i++) {
      const t = lines[i].replace(/\s+/g, " ").trim();
      if (/^\d{2,3}\.\s+\S/.test(t)) break; // the next note
      if (/^(?:[a-z]|\([a-z]\))\s+(?:corporate\s+)?guarantees?\b/i.test(t)) { flush(); kind = "guarantee"; continue; }
      if (/^(?:[a-z]|\([a-z]\))\s+(?:loans?|inter-?corporate)/i.test(t)) { flush(); kind = "loan"; continue; }
      if (/^(?:[a-z]|\([a-z]\))\s+investments?/i.test(t)) { flush(); kind = null; continue; }
      if (/^(?:[IVX]{1,4}|\d{1,2})\s+[A-Z]/.test(t)) { flush(); item.push(t); continue; }
      if (item.length) item.push(t);
    }
    flush();
  }
  return out;
}

// ---- what they say -------------------------------------------------------------------------------------------------------------

const PERSONAL: PartyType[] = ["kmp", "relative", "promoter_linked"];
const WHO: Record<PartyType, string> = { kmp: "key management personnel", relative: "a relative of key management", promoter_linked: "an enterprise its management or promoters control", subsidiary: "a subsidiary", associate: "an associate", joint_venture: "a joint venture", holding: "the holding company", other: "another related party" };

export function counterpartyFindings(rows: PartyRow[], g186: Guarantee186[], netWorth?: number | null): NoteFinding[] {
  const out: NoteFinding[] = [];
  const nw = netWorth && netWorth > 0 ? netWorth : null;
  const sev = (amount: number, highShare: number): "high" | "medium" => (nw != null && amount / nw >= highShare && amount / nw <= 1.5 ? "high" : "medium");
  // Rows can repeat across the standalone and consolidated notes: one finding per kind, from the first page that shows it.
  const firstPage = (rs: PartyRow[]) => Math.min(...rs.map((r) => r.page));

  const lent = rows.filter((r) => (r.kind === "loan_given" || r.kind === "guarantee_given") && PERSONAL.includes(r.type) && r.current > 0);
  if (lent.length) {
    const page = firstPage(lent);
    const on = lent.filter((r) => r.page === page).sort((a, b) => b.current - a.current);
    const total = on.reduce((n, r) => n + r.current, 0);
    out.push({
      id: "rpt_loans_to_insiders", severity: "high", page,
      title: `Loans, advances or guarantees given in the year to management, their relatives or companies they control: ${on.length} part${on.length === 1 ? "y" : "ies"}, ${Math.round(total * 100) / 100} in all`,
      detail: `${on.slice(0, 6).map((r) => `${r.party} (${WHO[r.type]}): ${r.current}`).join("; ")}. Under "${on[0].heading}", in the table's own unit. Loans to directors and their concerns are restricted by section 185 of the Companies Act; check the approvals and whether they were repaid.`,
    });
  }

  for (const kind of ["sale", "purchase"] as const) {
    const rs = rows.filter((r) => r.kind === kind && r.current > 0);
    if (!rs.length) continue;
    const page = firstPage(rs);
    const on = rs.filter((r) => r.page === page).sort((a, b) => b.current - a.current);
    const top = on[0];
    if (top.type !== "promoter_linked") continue;
    out.push({
      id: `rpt_top_${kind}_insider`, severity: "high", page,
      title: `The largest related-party ${kind === "sale" ? "customer" : "supplier"} in the year is a company the management or promoters control: ${top.party}, ${top.current} (last year ${top.previous})`,
      detail: `Next largest: ${on.slice(1, 4).map((r) => `${r.party} (${WHO[r.type]}): ${r.current}`).join("; ") || "none"}. Under "${top.heading}", in the table's own unit. ${kind === "sale" ? "Sales to a promoter's own company need to be collected in cash to count; check the receivable from it." : "Purchases from a promoter's own company can move cash out; check the prices and what was delivered."}`,
    });
  }

  const outside = g186.filter((g) => !g.relation && g.amount > 0);
  if (outside.length) {
    const top = [...outside].sort((a, b) => b.amount - a.amount)[0];
    out.push({
      id: "s186_outside_group", severity: sev(top.amount, 0.15), page: top.page,
      title: `${top.kind === "guarantee" ? "Guarantee" : "Loan"} under section 186 to a company that is not its own subsidiary, joint venture or associate: ${top.party}, ${top.amount.toLocaleString("en-IN")}`,
      detail: `As printed: "${top.text}". ${outside.length > 1 ? `${outside.length - 1} more such entr${outside.length === 2 ? "y" : "ies"} on the page. ` : ""}The company carries this risk without owning the borrower; a call on it lands on the company's own lenders.`,
    });
  }
  return out;
}
