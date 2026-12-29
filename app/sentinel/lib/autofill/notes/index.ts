// Sentinel autofill / notes - everything the notes to an annual report say that the statements do not: receivables ageing, the company's own ratio disclosure,
// the auditor's CARO answers, contingent liabilities, liability maturities and related-party transactions. Each reader is in its own file and works from the pages
// alone, with arithmetic (a row adds up, a variance follows from its figures) as its check. This puts them together, hands each the company's own figures where a
// finding needs scale (net worth, revenue), and stores the outcome compactly with the year.
//
// A finding always carries the page it came from and the words as printed. Coverage is stated as well: a report whose related-party note is a layout the reader does
// not handle says "not read", not "nothing found".

import { repairShiftedFont } from "../fontShift";
import type { PdfPage } from "../../extraction";
import type { FinancialStatement } from "../../types";
import { ageingFindings, readReceivablesAgeing, type NoteFinding } from "./ageing";
import { caroFindings, clauseKey, readCaro, type ClauseStatus } from "./caro";
import { counterpartyFindings, read186, readPartyRows } from "./counterparty";
import { contingentFindings, readContingentLiabilities } from "./contingent";
import { disclosureFindings, readDisclosures } from "./disclosures";
import { isLenderReport, leverageFindings, readKeyRatios, statementRatios, type LeverageStatement } from "./leverage";
import { lenderDisclosureFindings, readMaturityPattern } from "./lenderDisclosures";
import { capitalFloor, lenderFindings, readLenderFigures } from "./nbfc";
import { repairFigures, sure, type YearFigures } from "./figures";
import { leaseFindings, readLeases } from "./leases";
import { liquidityFindings, readLiquidity } from "./liquidity";
import { msmeFindings, readMsme } from "./msme";
import { areaInSqft, readStores, storeFindings } from "./stores";
import { readWorkingCapital, workingCapitalFindings } from "./workingCapital";
import { realEstateFindings } from "./realEstate";
import { contractAssetsShare, epcFindings } from "./epc";
import { nbfcCoverFindings } from "./nbfcCover";
import { manufacturingFindings } from "./manufacturing";
import { powerFindings } from "./power";
import { pharmaFindings } from "./pharma";
import { itFindings } from "./itServices";
import { coverMaturityWithCash, maturityFindings, readMaturities } from "./maturity";
import { crossCheck, ratioFindings, readReportedRatios, type RatioId } from "./ratios";
import { collectParties, type NoteParty } from "./parties";
import { readRelatedParties, relatedPartyFindings } from "./relatedParty";
import { creditFigures, type CreditFigures } from "./credit";

export type NoteKind = "ageing" | "ratios" | "caro" | "contingent" | "maturity" | "related_parties" | "disclosures";
export const NOTE_LABEL: Record<NoteKind, string> = {
  ageing: "Receivables ageing", ratios: "Ratios the company discloses", caro: "Auditor's CARO answers", contingent: "Contingent liabilities",
  maturity: "When borrowings fall due", related_parties: "Related-party transactions", disclosures: "Events the company discloses",
};
export const NOTE_KINDS = Object.keys(NOTE_LABEL) as NoteKind[];

export type NoteItem = NoteFinding & { note: NoteKind };
export type AnnualNotes = {
  findings: NoteItem[];
  /** How many tables, rows or clauses each reader found: zero means "not read", which is not the same as "nothing wrong". */
  read: Record<NoteKind, number>;
  /** The company's own ratio figures, as disclosed, kept for the cross-check and the reader. */
  ratios: { id: RatioId; current: number; previous: number; page: number; basis: string | null }[];
  /** Every CARO clause the reader recognised, clean or not (id: the 2020 numeral, or "16:" and the numeral for a CARO 2016 annexure): what lets a checklist say "read and clear" rather than only "nothing raised". Absent on notes stored
   * before it was kept, which a checklist must treat as unknown, not clear. */
  caro_clauses?: { id: string; status: ClauseStatus; page: number; scope: "standalone" | "consolidated" | "unknown" }[];
  /** Retail figures kept as numbers for the Performance page (lease payments and liabilities in the report's own unit, stores, area in sq ft, printed
   * same-store growth). Absent on notes stored before it was kept, and on a report that prints none of them. */
  retail?: RetailFigures;
  /** The largest named related parties and section 186 borrowers, kept so a name can be followed across years and companies. Absent on notes stored before it was kept. */
  parties?: NoteParty[];
  /** Sector figures the sector view uses that the statements do not carry, each a share or ratio from one report so that no unit is involved. */
  sector?: { contract_assets_share?: number; contract_assets_page?: number };
  /** The note figures the Credit page draws: the debt wall, contingent liabilities and related-party lending, as numbers with their pages. Absent on notes stored
   * before it was kept, and on a report that prints none of them. */
  credit?: CreditFigures;
};

export type RetailFigures = {
  /** Revenue from operations as read from the same pages, in the same printed unit as the lease figures. Lease figures are used as a share of it, so a report
   * printed in lakh and a company kept in crore still agree. */
  revenue_ref?: { current: number | null; prior: number | null };
  lease_payments?: { current: number; prior: number | null; page: number };
  lease_liabilities?: { current: number; prior: number | null; page: number };
  stores?: { n: number; page: number; text: string };
  area_sqft?: { value: number; page: number; text: string };
  sssg?: { pct: number; page: number; text: string };
};

/** The company's own figures from the same filing, in the unit the notes are printed in. Everything is optional: a missing figure means a finding is not ranked, not that it is dropped. */
export type NotesContext = {
  net_worth?: number | null;
  revenue?: number | null;
  expenses?: number | null;
  statement?: Pick<FinancialStatement, "current_assets" | "current_liabilities" | "profit_after_tax" | "revenue_from_operations" | "basis"> | null;
  /** Borrowing and interest figures read from the statements with more than low confidence, for the debt checks when the company prints no ratio of its own. */
  leverage?: LeverageStatement | null;
  /** This year's and last year's statement figures as read, with their pages: for readers that go back to a statement page for a line the statements do not keep
   * (leases, current borrowings) and for the working-capital and refinancing checks. */
  figures?: YearFigures | null;
};

const RANK = { high: 0, medium: 1, info: 2 } as const;

export function readAnnualNotes(rawPages: PdfPage[], ctx: NotesContext = {}): AnnualNotes {
  const pages = repairShiftedFont(rawPages).pages; // a no-op unless the font is shifted (fontShift.ts)
  const ageing = readReceivablesAgeing(pages);
  const ratios = readReportedRatios(pages);
  const caro = readCaro(pages);
  const contingent = readContingentLiabilities(pages);
  const maturity = readMaturities(pages);
  const rpt = readRelatedParties(pages);
  const disclosed = readDisclosures(pages);
  const keyRatios = readKeyRatios(pages);
  const partyRows = readPartyRows(pages);
  const g186 = read186(pages);
  const lender = isLenderReport(pages);
  const lenderRead = lender ? readLenderFigures(pages) : { figures: [], text: [] };
  const figures = repairFigures(pages, ctx.figures);
  const leases = readLeases(pages, figures);
  const wc = readWorkingCapital(pages, figures);
  const liquidity = readLiquidity(pages, figures);
  const msme = readMsme(pages);
  const stores = readStores(pages);

  const tag = (note: NoteKind, fs: NoteFinding[]): NoteItem[] => fs.map((f) => ({ ...f, note }));
  const findings: NoteItem[] = [
    ...tag("ageing", ageingFindings(ageing)),
    ...tag("ratios", ratioFindings(ratios)),
    ...tag("ratios", leverageFindings({ key: keyRatios, table: ratios, statement: statementRatios(ctx.leverage), lender })),
    ...tag("caro", caroFindings(caro)),
    ...tag("contingent", contingentFindings(contingent, ctx.net_worth)),
    ...tag("maturity", coverMaturityWithCash(maturityFindings(maturity), ctx.leverage?.cash, ctx.leverage?.total_debt)),
    ...tag("related_parties", relatedPartyFindings(rpt, { net_worth: ctx.net_worth, revenue: ctx.revenue, expenses: ctx.expenses })),
    ...tag("related_parties", counterpartyFindings(partyRows, g186, ctx.net_worth)),
    ...tag("disclosures", disclosureFindings(disclosed.hits)),
    ...tag("disclosures", lender ? lenderFindings(lenderRead, capitalFloor(pages)) : []),
    ...tag("disclosures", lenderDisclosureFindings(pages, lender)),
    ...tag("ratios", leaseFindings(leases, figures, lender)),
    ...tag("ratios", workingCapitalFindings(wc, figures, lender)),
    ...tag("ratios", liquidityFindings(liquidity, figures, leases.liabilities?.current ?? null, lender)),
    ...tag("disclosures", msmeFindings(msme)),
    ...tag("disclosures", storeFindings(stores)),
    ...tag("ratios", realEstateFindings(pages, figures, lender)),
    ...tag("ratios", epcFindings(pages, figures, lender)),
    ...tag("ratios", nbfcCoverFindings(pages, figures, lenderRead.figures, lender)),
    ...tag("ratios", manufacturingFindings(pages, figures, lender)),
    ...tag("ratios", powerFindings(pages, figures, lender)),
    ...tag("disclosures", pharmaFindings(pages, figures, lender)),
    ...tag("ratios", itFindings(pages, figures, lender)),
  ];
  // The company's own current ratio and net margin against what Sentinel computed from the statements it read: a disagreement is worth a look either way.
  if (ctx.statement) {
    for (const c of crossCheck(ratios, ctx.statement)) {
      if (c.agrees) continue;
      findings.push({ note: "ratios", id: `ratio_check_${c.id}`, severity: "medium", page: c.page, title: `Sentinel's ${c.id === "current_ratio" ? "current ratio" : "net margin"} does not match the company's own disclosure`, detail: `${c.detail} Either a statement line was misread or the company defines it differently: check both pages.` });
    }
  }
  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity]);

  return {
    findings,
    read: { ageing: ageing.length, ratios: ratios.length + keyRatios.length, caro: caro.reduce((n, r) => n + r.clauses.length, 0), contingent: contingent.length, maturity: maturity.reduce((n, t) => n + t.rows.length, 0), related_parties: rpt.reduce((n, t) => n + t.rows.length, 0) + partyRows.length + g186.length, disclosures: disclosed.sentences },
    ratios: ratios.map((r) => ({ id: r.id, current: r.current, previous: r.previous, page: r.page, basis: r.basis })),
    caro_clauses: caro.flatMap((r) => r.clauses.map((c) => ({ id: clauseKey(c), status: c.status, page: c.page, scope: r.scope }))),
    parties: collectParties(pages, partyRows, rpt, g186),
    ...(() => {
      const ca = contractAssetsShare(pages, figures, lender);
      return ca ? { sector: { contract_assets_share: ca.share, contract_assets_page: ca.page } } : {};
    })(),
    ...(() => {
      const credit = creditFigures(maturity, contingent, rpt, lender ? { pattern: readMaturityPattern(pages), ratios: lenderRead.figures } : undefined);
      return credit ? { credit } : {};
    })(),
    ...(() => {
      const retail: RetailFigures = {};
      const rev = { current: sure(figures?.current, "revenue_from_operations"), prior: sure(figures?.prior, "revenue_from_operations") };
      if (!lender && (leases.payments || leases.liabilities) && (rev.current !== null || rev.prior !== null)) retail.revenue_ref = rev;
      if (!lender && leases.payments) retail.lease_payments = { current: leases.payments.current, prior: leases.payments.prior, page: leases.payments.page };
      if (!lender && leases.liabilities) retail.lease_liabilities = { current: leases.liabilities.current, prior: leases.liabilities.prior, page: leases.liabilities.page };
      if (stores.stores) retail.stores = stores.stores;
      const sqft = stores.area ? areaInSqft(stores.area.text) : null;
      if (stores.area && sqft !== null) retail.area_sqft = { value: sqft, page: stores.area.page, text: stores.area.text };
      if (stores.sssg) retail.sssg = stores.sssg;
      return Object.keys(retail).length ? { retail } : {};
    })(),
  };
}

export const summarise = (n: AnnualNotes): string => {
  const high = n.findings.filter((f) => f.severity === "high").length, medium = n.findings.filter((f) => f.severity === "medium").length;
  const read = NOTE_KINDS.filter((k) => n.read[k] > 0).map((k) => NOTE_LABEL[k].toLowerCase());
  return `Notes read: ${read.length ? read.join(", ") : "none recognised"}. ${high} high and ${medium} medium finding${high + medium === 1 ? "" : "s"}, each with its page.`;
};

// ---- storage ----------------------------------------------------------------------------------------------------------------

const MAX_FINDINGS = 40;
const MAX_DETAIL = 420;
/** Shorten at a word boundary and say so, so a stored excerpt never ends mid-word ("According to th"). The result is never longer than `n`. */
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, Math.max(s.lastIndexOf(" ", n - 4), Math.floor(n / 2))).trim()} ...`);

/** The notes as saved with the year: findings (title, detail, page), what each reader found, and the disclosed ratios. Bounded so it fits one text column. */
export function serialiseNotes(n: AnnualNotes, maxChars = 24000): string {
  const build = (limit: number, parties: number) =>
    JSON.stringify({
      v: 1,
      r: n.read,
      f: n.findings.slice(0, limit).map((f) => ({ n: f.note, i: f.id, s: f.severity === "high" ? "h" : f.severity === "medium" ? "m" : "i", t: clip(f.title, 200), d: clip(f.detail, MAX_DETAIL), p: f.page })),
      q: n.ratios.slice(0, 30).map((r) => ({ i: r.id, c: r.current, v: r.previous, p: r.page, b: r.basis })),
      ...(n.retail ? { x: n.retail } : {}),
      ...(n.credit ? { k: n.credit } : {}),
      ...(n.sector ? { s: n.sector } : {}),
      ...(n.parties ? { g: n.parties.slice(0, parties).map((p) => ({ n: p.name, r: p.relation, k: p.kind, a: p.amount, v: p.previous, p: p.page, u: p.unit })) } : {}),
      ...(n.caro_clauses ? { c: n.caro_clauses.slice(0, 60).map((c) => ({ i: c.id, s: c.status === "clear" ? "c" : c.status === "adverse" ? "a" : "r", p: c.page, k: c.scope === "standalone" ? "s" : c.scope === "consolidated" ? "c" : "u" })) } : {}),
    });
  let limit = MAX_FINDINGS, parties = n.parties?.length ?? 0;
  let s = build(limit, parties);
  // The findings matter more than the list of names: the names give way first.
  while (s.length > maxChars && parties > 0) { parties = Math.floor(parties / 2); s = build(limit, parties); }
  while (s.length > maxChars && limit > 1) { limit = Math.floor(limit * 0.7); s = build(limit, parties); }
  return s;
}

export function parseNotes(raw: string | null | undefined): AnnualNotes | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as { v?: number; r?: Record<string, number>; f?: { n: NoteKind; i: string; s: string; t: string; d: string; p: number }[]; q?: { i: RatioId; c: number; v: number; p: number; b: string | null }[]; c?: { i: string; s: string; p: number; k: string }[]; x?: RetailFigures; k?: CreditFigures; s?: AnnualNotes["sector"]; g?: { n: string; r: NoteParty["relation"]; k: NoteParty["kind"]; a: number; v: number | null; p: number; u: string | null }[] };
    if (j.v !== 1 || !Array.isArray(j.f)) return null;
    const read = Object.fromEntries(NOTE_KINDS.map((k) => [k, Number(j.r?.[k] ?? 0)])) as Record<NoteKind, number>;
    return {
      read,
      findings: j.f.filter((f) => NOTE_KINDS.includes(f.n)).map((f) => ({ note: f.n, id: String(f.i), severity: f.s === "h" ? "high" : f.s === "m" ? "medium" : "info", title: String(f.t), detail: String(f.d), page: Number(f.p) })),
      ratios: (j.q ?? []).map((r) => ({ id: r.i, current: r.c, previous: r.v, page: r.p, basis: r.b })),
      ...(j.x && typeof j.x === "object" ? { retail: j.x } : {}),
      ...(j.k && typeof j.k === "object" ? { credit: j.k } : {}),
      ...(j.s && typeof j.s === "object" ? { sector: j.s } : {}),
      ...(Array.isArray(j.g) ? { parties: j.g.map((p) => ({ name: String(p.n), relation: p.r ?? null, kind: p.k, amount: Number(p.a), previous: p.v == null ? null : Number(p.v), page: Number(p.p), unit: p.u ?? null })) } : {}),
      ...(Array.isArray(j.c) ? { caro_clauses: j.c.map((c) => ({ id: String(c.i), status: (c.s === "c" ? "clear" : c.s === "a" ? "adverse" : "read_it") as ClauseStatus, page: Number(c.p), scope: (c.k === "s" ? "standalone" : c.k === "c" ? "consolidated" : "unknown") as "standalone" | "consolidated" | "unknown" })) } : {}),
    };
  } catch {
    return null;
  }
}

