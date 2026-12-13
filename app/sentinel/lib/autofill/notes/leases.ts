// Sentinel autofill / notes - leases and rent. Since Ind AS 116 (from FY2019-20) a company that rents its stores, offices or aircraft shows the rent as a lease
// liability and splits the payment into depreciation and interest. Two things follow that a lender has to undo:
//   1. The company's own debt-equity usually counts borrowings only ("Debt = Borrowings (excluding Lease Liabilities)"), so the rent it is committed to is left out.
//   2. EBITDA no longer has rent in it. A retailer's EBITDA can look healthy while most of it goes to landlords. What is left after the year's lease payments
//      (taken from the cash flow statement, where they are printed as a financing outflow) is the figure that pays the banks.
// A third, one-off item: during COVID the rent a landlord waived could be booked as income (the Ind AS 116 practical expedient). It is real, but it does not recur.
//
// Rules (fixed before any report was run; thresholds are starting assumptions, not calibrated):
//   - Lease liabilities: every "Lease liabilities" row on the balance-sheet page the statement reader used (Schedule III has printed them on the face since
//     FY2021-22), current and non-current added. Judged only when they are at least 10% of equity.
//   - Debt-equity with leases: 3 or more high, 2 or more medium; up by half a point or more on the company's own and at least 1.5, medium; equity nil or negative high.
//   - EBITDA after lease payments below nil: high. Lease payments half or more of EBITDA: medium.
//   - Rent concessions booked as income of at least 5% of profit (or loss) before tax, or at least 1% of revenue (the usual audit materiality benchmarks): medium.
// Not applied to a lender (its borrowing is its business; the lender reader covers it). Every figure carries its page.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { ebitdaOf, fmt, rowsOn, statementPage, sure, yearOrderOn, yearsOf, type YearFigures } from "./figures";
import { parseRow } from "./numeric";

export type LeaseFigure = { current: number; prior: number | null; page: number; rows: string[] };
export type LeaseRead = {
  liabilities: LeaseFigure | null;
  payments: LeaseFigure | null;
  concessions: LeaseFigure | null;
  /** The company says its own debt figure leaves lease liabilities out. */
  excluded_sentence: { page: number; text: string } | null;
};

const LIABILITY = /^lease liabilit(?:y|ies)\b/i;
const PAYMENT = /^(?:\(?[a-z]\)?\s+)?(?:re)?payments?\s+(?:of|towards|for)\s+(?:the\s+)?(?:principal\s+(?:portion\s+)?(?:of\s+)?|interest\s+(?:portion\s+)?(?:of\s+|on\s+)?)?lease\b|^(?:principal|interest)\s+(?:portion|element|component|paid)\s+(?:of|on)\s+lease|^lease\s+(?:liabilit(?:y|ies)\s+)?(?:payments?|rentals?\s+paid)\b/i;
const CONCESSION = /rent concessions?\b/i;
const EXCLUDED = /(?:debt|borrowings?)[^.]{0,80}\bexclud(?:ing|es?)\b[^.]{0,40}lease liabilit/i;

function sumRows(page: PdfPage, label: RegExp, figs: YearFigures, abs: boolean): LeaseFigure | null {
  const order = yearOrderOn(page.num, figs);
  if (!order) return null;
  let cur = 0, prior = 0, n = 0;
  const rows: string[] = [];
  for (const r of rowsOn(page, label)) {
    const y = yearsOf(r, order);
    if (!y) continue;
    cur += abs ? Math.abs(y.current) : y.current;
    prior += abs ? Math.abs(y.prior) : y.prior;
    n++;
    rows.push(r.text.slice(0, 160));
  }
  return n ? { current: Math.round(cur * 100) / 100, prior: Math.round(prior * 100) / 100, page: page.num, rows } : null;
}

/** Rent concessions in the other-income note: the row is read in the year order of the note's own total, which must equal other income on the statement. */
function readConcessions(pages: PdfPage[], figs: YearFigures): LeaseFigure | null {
  const oi = sure(figs.current, "other_income");
  if (oi == null || oi <= 0) return null;
  for (const p of pages) {
    if (!CONCESSION.test(p.text)) continue;
    const lines = p.text.split("\n").map(parseRow).filter((r): r is NonNullable<typeof r> => r != null && r.cells.length >= 2);
    const total = lines.find((r) => {
      const [a, b] = r.cells.slice(-2).map((c) => c.value);
      return Math.abs(a - oi) <= 0.01 || Math.abs(b - oi) <= 0.01;
    });
    if (!total) continue;
    const [a] = total.cells.slice(-2).map((c) => c.value);
    const order = Math.abs(a - oi) <= 0.01 ? "current_first" : "prior_first";
    const hits = lines.filter((r) => CONCESSION.test(r.label));
    if (!hits.length) continue;
    let cur = 0, prior = 0;
    for (const h of hits) { const y = yearsOf(h, order)!; cur += y.current; prior += y.prior; }
    return { current: Math.round(cur * 100) / 100, prior: Math.round(prior * 100) / 100, page: p.num, rows: hits.map((h) => h.text.slice(0, 160)) };
  }
  return null;
}

/** When the balance sheet prints a single lease-liabilities line (the non-current part, with the current part inside "other financial liabilities", as before
 * FY2021-22), the current part is read from the lease note: a "Current lease liabilities" row on the pages after the balance sheet, in the balance sheet's year order. */
const CURRENT_IN_NOTE = /^current (?:portion of )?lease liabilit(?:y|ies)\b/i;
function withCurrentFromNotes(pages: PdfPage[], bs: PdfPage, figs: YearFigures, face: LeaseFigure | null): LeaseFigure | null {
  if (!face || face.rows.length !== 1) return face;
  const order = yearOrderOn(bs.num, figs);
  if (!order) return face;
  for (const p of pages) {
    if (p.num <= bs.num || p.num > bs.num + 60) continue;
    const r = rowsOn(p, CURRENT_IN_NOTE)[0];
    const y = r ? yearsOf(r, order) : null;
    if (!y || y.current < 0) continue;
    return { current: Math.round((face.current + y.current) * 100) / 100, prior: face.prior != null ? Math.round((face.prior + y.prior) * 100) / 100 : null, page: face.page, rows: [...face.rows, `p.${p.num} ${r!.text.slice(0, 140)}`] };
  }
  return face;
}

export function readLeases(pages: PdfPage[], figs: YearFigures | null | undefined): LeaseRead {
  const empty: LeaseRead = { liabilities: null, payments: null, concessions: null, excluded_sentence: null };
  if (!figs) return empty;
  const bs = statementPage(pages, figs, ["total_equity", "current_liabilities", "total_liabilities", "trade_payables"]);
  const cf = statementPage(pages, figs, ["cash_from_operations", "cash_from_financing", "cash_from_investing"]);
  let excluded: LeaseRead["excluded_sentence"] = null;
  for (const p of pages) {
    const m = EXCLUDED.exec(p.text.replace(/\s+/g, " "));
    if (m) { excluded = { page: p.num, text: m[0].slice(0, 200) }; break; }
  }
  return {
    liabilities: bs ? withCurrentFromNotes(pages, bs, figs, sumRows(bs, LIABILITY, figs, false)) : null,
    payments: cf ? sumRows(cf, PAYMENT, figs, true) : null,
    concessions: readConcessions(pages, figs),
    excluded_sentence: excluded,
  };
}

export function leaseFindings(read: LeaseRead, figs: YearFigures | null | undefined, lender: boolean): NoteFinding[] {
  if (lender || !figs) return [];
  const out: NoteFinding[] = [];
  const cur = figs.current;
  // Borrowings added from their parts are kept at low confidence; they are still the best figure there is, so they are used and the detail says so.
  const debtHit = cur.total_debt;
  const debt = debtHit && Number.isFinite(debtHit.value) ? debtHit.value : null, eq = sure(cur, "total_equity");
  const debtNote = debtHit?.confidence === "low" ? " (added up from its parts, low confidence)" : "";
  const L = read.liabilities;
  if (L && L.current > 0 && eq != null && debt != null && (eq <= 0 || L.current >= 0.1 * eq)) {
    const own = debt != null && eq > 0 ? Math.round((debt / eq) * 100) / 100 : null;
    const adj = eq > 0 ? Math.round((((debt ?? 0) + L.current) / eq) * 100) / 100 : null;
    let sev: "high" | "medium" | null = null, why = "";
    if (adj == null) { sev = "high"; why = "net worth is nil or negative while the company owes lease liabilities"; }
    else if (adj >= 3) { sev = "high"; why = `debt with leases is ${adj} times equity`; }
    else if (adj >= 2) { sev = "medium"; why = `debt with leases is ${adj} times equity`; }
    else if (own != null && adj - own >= 0.5 && adj >= 1.5) { sev = "medium"; why = `counting leases lifts debt-equity from ${own} to ${adj}`; }
    if (sev) {
      out.push({
        id: "lease_debt_equity", severity: sev, page: L.page,
        title: `Lease liabilities of ${fmt(L.current)} are left out of debt: ${why}`,
        detail: `Lease liabilities ${fmt(L.current)} (last year ${fmt(L.prior ?? 0)}) on p.${L.page}; borrowings ${debt == null ? "not read" : fmt(debt) + debtNote}; equity ${fmt(eq)}.${own != null ? ` Debt-equity on borrowings alone ${own}.` : ""}${read.excluded_sentence ? ` The company's own debt figure excludes them (p.${read.excluded_sentence.page}: "${read.excluded_sentence.text}").` : ""} Rows: ${L.rows.join(" / ")}`,
      });
    }
  }
  const P = read.payments;
  const ebitda = ebitdaOf(cur);
  if (P && P.current > 0 && ebitda != null) {
    const after = Math.round((ebitda - P.current) * 100) / 100;
    const priorE = ebitdaOf(figs.prior);
    const priorLine = priorE != null && P.prior != null ? ` Last year: EBITDA ${fmt(priorE)}, lease payments ${fmt(P.prior)}, after them ${fmt(Math.round((priorE - P.prior) * 100) / 100)}.` : "";
    const base = `EBITDA ${fmt(ebitda)} (profit before tax + exceptional items + finance costs + depreciation, from the statements) less lease payments ${fmt(P.current)} from the cash flow statement p.${P.page}.${priorLine} Rows: ${P.rows.join(" / ")}`;
    if (after < 0) out.push({ id: "lease_ebitda", severity: "high", page: P.page, title: `EBITDA after lease payments is ${fmt(after)}: earnings do not cover the rent`, detail: base });
    else if (ebitda > 0 && P.current >= 0.5 * ebitda) out.push({ id: "lease_ebitda", severity: "medium", page: P.page, title: `Lease payments of ${fmt(P.current)} take ${Math.round((P.current / ebitda) * 100)}% of EBITDA; ${fmt(after)} is left`, detail: base });
  }
  const C = read.concessions;
  const pbt = sure(cur, "profit_before_tax"), rev = sure(cur, "revenue_from_operations");
  if (C && C.current > 0 && ((pbt != null && pbt !== 0 && C.current >= 0.05 * Math.abs(pbt)) || (rev != null && rev > 0 && C.current >= 0.01 * rev))) {
    out.push({
      id: "lease_concessions", severity: "medium", page: C.page,
      title: `Rent concessions of ${fmt(C.current)} were booked as income this year, and will not recur`,
      detail: `Read from the other-income note p.${C.page}${pbt != null ? `; profit before tax ${fmt(pbt)}` : ""}${rev != null ? `; revenue ${fmt(rev)}` : ""}. Rows: ${C.rows.join(" / ")}`,
    });
  }
  return out;
}
