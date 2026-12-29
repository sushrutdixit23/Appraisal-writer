// Sentinel credit view - can this borrower pay us back, from its own report. Pure: the page draws what this returns.
//
//   debt wall      the borrowings the maturity note says fall due in each bucket, against the cash on the balance sheet and the year's operating cash
//   cash bridge    EBITDA -> operating cash -> capex -> finance costs -> borrowings due in the next twelve months -> what is left
//   debt service   operating cash against finance costs plus the borrowings due in the next twelve months (and the classic PAT + D&A form)
//   exposure       contingent liabilities and related-party lending as a share of net worth, for the years the notes print
//
// Every figure is the report's own: a line the report does not print is null and the page says "not read", it is never estimated. Note figures are put on the
// statements' scale from the unit the note prints; where the note prints no unit, the one scale that matches the balance sheet is used and the page says so.
// A lender (bank or NBFC) borrows to lend, so the debt wall and debt service checks do not apply to it; the view says that instead of drawing them.

import { findPriorYear } from "../engine";
import { parseNotes } from "../autofill/notes";
import type { CreditFigures } from "../autofill/notes/credit";
import type { Bridge, BridgeStep } from "../viz/bridge";
import { croreFactor } from "../units";
import type { FinancialStatement, Workspace } from "../types";

export type Sourced = { value: number; page: number | null; from: "statements" | "note"; note?: string };

export type WallView = {
  page: number;
  year: number | null;
  labels: string[];
  /** In the company's own reporting unit, like the statements. */
  values: number[];
  total: number;
  /** How the note's unit was settled. */
  unit_note: string;
  /** The balance sheet's borrowings, for the check that the table is read at the right scale. */
  balance_sheet_debt: number | null;
  /** Due within twelve months (on demand and within a year). */
  within_year: number;
  /** Within a year as a share of the whole wall. */
  due_within_year_share: number;
  rows: string[];
};

export type ExposureYear = { label: string; period_end: string; net_worth: number | null; contingent: number | null; contingent_share: number | null; related: number | null; related_share: number | null };

/** A lender's maturity pattern, bucket by bucket, in the company's own unit. */
export type GapView = {
  page: number;
  labels: string[];
  due_in: number[];
  due_out: number[];
  /** Due in less due out, added up from the first bucket. */
  cumulative: number[];
  within_year: { in: number; out: number; gap: number; share: number };
  within_month: { in: number; out: number; gap: number; share: number };
  unit_note: string;
  /** Rows the report printed one figure short, read in printed order. */
  short_rows: string[];
};

export type CreditView = {
  company: string;
  lender: boolean;
  /** A lender's asset-liability gaps, and why there are none when there are none. */
  gap?: GapView | null;
  gap_missing?: string | null;
  /** A lender's own capital and asset-quality ratios this year, as printed, in per cent. */
  lender_ratios?: { crar: number | null; gnpa: number | null; nnpa: number | null; page: number } | null;
  basis: string | null;
  latest: { label: string; period_end: string } | null;
  wall: WallView | null;
  /** Why there is no wall, in a sentence, when there is none. */
  wall_missing: string | null;
  cash: number | null;
  cfo: number | null;
  bridge: Bridge | null;
  dscr: { cash: number | null; classic: number | null; cfo: number | null; interest: number | null; due: number | null; pat_da: number | null } | null;
  exposure: ExposureYear[];
  /** Page numbers behind the note figures, for the "where this comes from" list. */
  sources: { what: string; page: number }[];
  notes_read: boolean;
};

const PER_CRORE: Record<string, number> = { crore: 1, lakh: 0.01, million: 0.1, rupee: 1e-7 };

/** Factor that turns a note amount into the company's own reporting unit, from the unit the note prints. Null when the note prints none. */
function factorFor(noteUnit: string | null, companyUnit: string): number | null {
  if (!noteUnit) return null;
  const perCrore = PER_CRORE[noteUnit];
  if (perCrore == null) return null;
  return perCrore / croreFactor(companyUnit);
}

/** With no printed unit: the one scale (as is, lakh, million or rupees) at which the amount lands within a factor of `band` of the reference figure. */
function inferFactor(amount: number, reference: number | null, companyUnit: string, band: number): number | null {
  if (reference == null || !(reference > 0) || !(amount > 0)) return null;
  const fits = [1, ...Object.values(PER_CRORE).map((p) => p / croreFactor(companyUnit))]
    .filter((f, i, all) => all.indexOf(f) === i)
    .filter((f) => {
      const r = (amount * f) / reference;
      return r >= 1 / band && r <= band;
    });
  return fits.length === 1 ? fits[0] : null;
}

const num = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round = (v: number) => Math.round(v * 100) / 100;

function pickBasis(ws: Workspace, annual: FinancialStatement[]): string | null {
  const bases = new Set(annual.map((s) => s.basis));
  if (bases.has(ws.comparison_basis)) return ws.comparison_basis;
  return annual[0]?.basis ?? null;
}

export function buildCreditView(ws: Workspace, statements: FinancialStatement[]): CreditView {
  const lender = ws.sector === "nbfc";
  const annual = statements.filter((s) => s.workspace_id === ws.id && s.period_type === "FY");
  const basis = pickBasis(ws, annual);
  const rows = annual.filter((s) => s.basis === basis).sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
  const latest = rows[rows.length - 1] ?? null;
  const empty: CreditView = { company: ws.company_name, lender, basis, latest: null, wall: null, wall_missing: "No annual statement yet.", cash: null, cfo: null, bridge: null, dscr: null, exposure: [], sources: [], notes_read: false };
  if (!latest) return empty;

  // The notes belong to the report they were read from; the latest row that carries them is the latest report.
  const withNotes = [...rows].reverse().find((s) => s.annual_report_notes);
  const notes = withNotes ? parseNotes(withNotes.annual_report_notes) : null;
  const credit: CreditFigures = notes?.credit ?? {};
  const unit = ws.currency_unit;
  const sources: CreditView["sources"] = [];

  const cash = num(latest.cash_and_equivalents);
  const cfo = num(latest.cash_from_operations);
  const debt = num(latest.total_debt);
  const fin = num(latest.finance_costs);

  // ---- debt wall -------------------------------------------------------------------------------------------------------------
  let wall: WallView | null = null;
  let wallMissing: string | null = null;
  const w = credit.debt_wall;
  if (lender) wallMissing = "A lender borrows to lend, so its maturity table is read against its loans in the asset-liability statement, not as a debt wall.";
  else if (!notes) wallMissing = "No annual report has been read for this company yet. Import its PDF on Import files.";
  else if (!w) wallMissing = "The report's maturity table for borrowings was not found, or it prints the maturities in prose.";
  else {
    let f = factorFor(w.unit, unit);
    let unitNote = w.unit ? `Printed in ${w.unit}${w.unit !== String(unit).toLowerCase() ? `, shown here in ${String(unit).toLowerCase()}` : ""}.` : "";
    if (f == null) {
      // Only a close match settles the scale: within a quarter of the balance sheet's borrowings.
      f = inferFactor(w.total, debt, unit, 1.25);
      unitNote = f == null ? "" : `The table prints no unit; it is read at the one scale that matches the balance sheet's borrowings.`;
    }
    if (f == null) wallMissing = `The maturity table on page ${w.page} prints no unit, and no scale makes it match the balance sheet's borrowings, so it is not drawn.`;
    else {
      const values = w.borrowings.map((v) => round(v * f!));
      const total = round(w.total * f);
      // A contractual maturity table can include future interest, so it may run above the balance sheet; far above or below means a misread.
      const off = debt != null && debt > 0 && (total / debt > 3 || total / debt < 1 / 3);
      if (off) wallMissing = `The maturity table on page ${w.page} adds up to ${total.toLocaleString("en-IN")}, far from the balance sheet's borrowings of ${debt!.toLocaleString("en-IN")}, so it is not drawn. Check the page.`;
      else {
        const within = values.slice(0, w.within_year_buckets ?? 1).reduce((a, b) => a + b, 0);
        wall = { page: w.page, year: w.year, labels: w.labels, values, total, within_year: round(within), unit_note: unitNote, balance_sheet_debt: debt, due_within_year_share: total > 0 ? within / total : 0, rows: w.rows };
        sources.push({ what: "When borrowings fall due", page: w.page });
      }
    }
  }

  // ---- cash bridge and debt service --------------------------------------------------------------------------------------------
  const da = num(latest.depreciation_amortisation);
  const pbt = num(latest.profit_before_tax);
  const pat = num(latest.profit_after_tax);
  const exceptional = num(latest.exceptional_items) ?? 0;
  const ebitdaRead = num(latest.ebitda);
  const ebitda = ebitdaRead ?? (pbt != null && fin != null && da != null ? round(pbt + fin + da + exceptional) : null);
  const capex = num(latest.capex);
  const due = wall ? wall.within_year : null;
  let bridge: Bridge | null = null;
  if (!lender && ebitda != null && cfo != null) {
    const steps: BridgeStep[] = [{ id: "ebitda", label: "EBITDA", value: ebitda, kind: "total", implied: ebitdaRead == null }];
    steps.push({ id: "wc", label: "Working capital, tax and other", value: round(cfo - ebitda), kind: "delta" });
    steps.push({ id: "cfo", label: "Operating cash", value: cfo, kind: "total" });
    let left = cfo;
    if (capex != null) { steps.push({ id: "capex", label: "Capex", value: -Math.abs(capex), kind: "delta" }); left -= Math.abs(capex); }
    if (fin != null) { steps.push({ id: "interest", label: "Finance costs", value: -fin, kind: "delta" }); left -= fin; }
    if (due != null) { steps.push({ id: "due", label: "Debt due in 12 months", value: -due, kind: "delta" }); left -= due; }
    steps.push({ id: "left", label: "Left over", value: round(left), kind: "total" });
    const notesB: string[] = [];
    if (ebitdaRead == null) notesB.push("EBITDA is profit before tax plus finance costs, depreciation and exceptional items, as read.");
    if (capex == null) notesB.push("Capex was not read, so it is not taken off.");
    if (due == null) notesB.push("The borrowings due in the next twelve months were not read, so they are not taken off.");
    bridge = { steps, reconciled: true, notes: notesB };
  }
  const dscr = lender
    ? null
    : {
        cash: cfo != null && fin != null && due != null && fin + due > 0 ? round(cfo / (fin + due)) : null,
        classic: pat != null && da != null && fin != null && due != null && fin + due > 0 ? round((pat + da + fin) / (fin + due)) : null,
        cfo, interest: fin, due, pat_da: pat != null && da != null ? round(pat + da) : null,
      };

  // ---- exposure ----------------------------------------------------------------------------------------------------------------
  const exposure: ExposureYear[] = [];
  const report = withNotes ?? latest;
  const prior = findPriorYear(report, rows);
  const yearRows = [prior, report].filter((s): s is FinancialStatement => !!s);
  const cont = credit.contingent;
  const rel = credit.related_exposure;
  // A note with no unit of its own is in the report's unit, which is the statements' unit.
  const scale = (amount: number | null, noteUnit: string | null) => (amount == null ? null : round(amount * (factorFor(noteUnit, unit) ?? 1)));
  for (const s of yearRows) {
    const isReport = s === report;
    const nw = num(s.total_equity);
    const assets = num(s.total_assets);
    // A figure above three times net worth, or above the company's total assets when net worth is negative or not read, is far more often a misread
    // (a misprinted amount, a unit taken from the wrong line) than a fact: it is shown as not read rather than as an alarm.
    const plausible = (v: number | null) => v != null && (nw != null && nw > 0 ? v / nw <= 3 : assets != null && assets > 0 ? v <= assets : false);
    const c0 = cont ? scale(isReport ? cont.current : cont.prior, cont.unit) : null;
    const r0 = rel && isReport ? scale(rel.given, rel.unit) : null;
    const c = plausible(c0) ? c0 : null;
    const r = plausible(r0) ? r0 : null;
    const share = (v: number | null) => (v == null || nw == null || nw <= 0 ? null : v / nw);
    exposure.push({ label: s.period_label, period_end: s.period_end_date, net_worth: nw, contingent: c, contingent_share: share(c), related: r, related_share: share(r) });
  }
  if (cont) sources.push({ what: "Contingent liabilities", page: cont.page });
  if (rel) sources.push({ what: "Loans and guarantees to related parties", page: rel.page });

  // ---- a lender's asset-liability gaps ------------------------------------------------------------------------------------------
  let gap: GapView | null = null;
  let gapMissing: string | null = null;
  let lenderRatios: CreditView["lender_ratios"] = null;
  if (lender) {
    const a = credit.alm;
    if (!notes) gapMissing = "No annual report has been read for this company yet. Import its PDF on Import files.";
    else if (!a) gapMissing = "The maturity pattern of assets and liabilities was not found in a layout Sentinel reads (it can be printed sideways, or only as prose).";
    else {
      const outTotal = a.out.reduce((x, y) => x + y, 0);
      let f = factorFor(a.unit, unit);
      let unitNote = a.unit ? `Printed in ${a.unit}${a.unit !== String(unit).toLowerCase() ? `, shown here in ${String(unit).toLowerCase()}` : ""}.` : "";
      if (f == null) {
        f = inferFactor(outTotal, debt, unit, 1.5);
        unitNote = f == null ? "" : "The table prints no unit; it is read at the one scale that matches the balance sheet's borrowings.";
      }
      if (f == null) gapMissing = `The maturity table on page ${a.page} prints no unit, and no scale makes it match the balance sheet's borrowings, so it is not drawn.`;
      else {
        const din = a.in.map((v) => round(v * f!)), dout = a.out.map((v) => round(v * f!));
        const cumulative: number[] = [];
        din.reduce((c, v, i) => { const next = round(c + v - dout[i]); cumulative.push(next); return next; }, 0);
        const part = (k: number) => {
          const i = din.slice(0, k).reduce((x, y) => x + y, 0), o = dout.slice(0, k).reduce((x, y) => x + y, 0);
          return { in: round(i), out: round(o), gap: round(i - o), share: o > 0 ? (i - o) / o : 0 };
        };
        gap = { page: a.page, labels: bucketLabels(a.in.length, a.month, a.year), due_in: din, due_out: dout, cumulative, within_year: part(a.year), within_month: part(a.month), unit_note: unitNote, short_rows: a.short_rows ?? [] };
        sources.push({ what: "Maturity pattern of assets and liabilities", page: a.page });
      }
    }
    const r = credit.lender;
    if (r) {
      lenderRatios = { crar: r.crar?.[0] ?? null, gnpa: r.gnpa?.[0] ?? null, nnpa: r.nnpa && (r.nnpa[0] > 0 || r.gnpa) ? r.nnpa[0] : null, page: r.page };
      sources.push({ what: "Capital and bad-loan ratios", page: r.page });
    }
  }

  return { company: ws.company_name, lender, gap, gap_missing: gapMissing, lender_ratios: lenderRatios, basis, latest: { label: latest.period_label, period_end: latest.period_end_date }, wall, wall_missing: wall ? null : wallMissing, cash, cfo, bridge, dscr, exposure, sources, notes_read: !!notes };
}

/** The bucket names for a maturity pattern of n buckets, `month` of them within a month and `year` within a year (RBI's NBFC layouts, and the housing-finance one). */
export function bucketLabels(n: number, month: number, year: number): string[] {
  const first = month === 3 ? ["1-7 days", "8-14 days", "15-30 days"] : ["Up to 1 month"];
  const toYear = ["1-2 months", "2-3 months", "3-6 months", "6-12 months"];
  const long = n - year === 5 ? ["1-3 years", "3-5 years", "5-7 years", "7-10 years", "Over 10 years"] : n - year === 3 ? ["1-3 years", "3-5 years", "Over 5 years"] : [];
  const labels = [...first, ...toYear, ...long];
  return labels.length === n && first.length + toYear.length === year ? labels : Array.from({ length: n }, (_, i) => `Bucket ${i + 1}`);
}
