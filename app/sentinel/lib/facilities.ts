// Sentinel - facilities and the drawing power working. The analyst enters each sanctioned facility and, for working capital, the drawing power
// terms in the sanction letter: the margin on stock, the margin on debtors (or none, when debtors do not count), and whether creditors come
// off stock first. Sentinel then works out drawing power from each month's stock statement and sets it beside the figure the borrower gave.
//
// The method is the paid-stock method: paid stock = stock less creditors (when the terms deduct them), drawing power = paid stock x (1 - stock
// margin) + debtors up to 90 days x (1 - debtors margin), and the drawing power to use is the lower of that and the sanctioned limit. The
// sanction letter's own terms always win; Sentinel ships no default margins, and only the 90-day debtor cut-off the stock statement reader gives.
// RBI's IRACP Directions 2025 (para 15) ask that drawings be covered by drawing power from a current stock statement; the stressed assets
// directions (para 15) measure SMA for cash credit against "the sanctioned limit or drawing power, whichever is lower".

export const FACILITY_KINDS = ["working_capital", "term_loan", "non_fund"] as const;
export type FacilityKind = (typeof FACILITY_KINDS)[number];
export const KIND_LABEL: Record<FacilityKind, string> = { working_capital: "Working capital (fund based)", term_loan: "Term loan", non_fund: "Non-fund based (LC, BG)" };

export type FacilityRow = {
  id?: string;
  workspace_id?: string;
  name: string;
  lender: string | null;
  kind: FacilityKind;
  sanctioned_limit: number; // rupees
  effective_from: string; // YYYY-MM-DD
  review_due_date: string | null;
  margin_stock: number | null; // 0.25 = 25%
  margin_receivables: number | null; // null: debtors do not count
  deduct_creditors: boolean;
  notes: string | null;
};

/** The borrower's drawing power reading this far above Sentinel's working is a finding. A starting assumption, not a market standard. */
export const DP_GAP = { medium: 0.05, high: 0.15 } as const;

/** The terms in force for a month: for each facility name, the version with the latest effective_from on or before the month's end. */
export function termsFor(month: string, facilities: FacilityRow[]): FacilityRow[] {
  return termsOn(monthEnd(month), facilities);
}

/** The terms in force on a day (YYYY-MM-DD): for each facility name, the version with the latest effective_from on or before it. */
export function termsOn(end: string, facilities: FacilityRow[]): FacilityRow[] {
  const latest = new Map<string, FacilityRow>();
  for (const f of facilities) {
    if (f.effective_from > end) continue;
    const key = f.name.trim().toLowerCase();
    const prev = latest.get(key);
    if (!prev || f.effective_from > prev.effective_from) latest.set(key, f);
  }
  return [...latest.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export const monthEnd = (month: string) => {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0));
  return d.toISOString().slice(0, 10);
};

export type DpInputs = { stock_total: number | null; creditors: number | null; receivables: number | null; receivables_over_90: number | null; receivables_upto_90?: number | null };

export type DpWorking = {
  /** Working capital limits in force, summed (rupees). Null when none are in force for the month. */
  sanctioned_limit: number | null;
  margin_stock: number | null;
  margin_receivables: number | null;
  deduct_creditors: boolean | null;
  receivables_upto_90: number | null;
  paid_stock: number | null;
  dp_worked: number | null;
  dp_to_use: number | null;
  /** Why there is no working, in one sentence; null when there is one. */
  note: string | null;
};

const EMPTY: DpWorking = { sanctioned_limit: null, margin_stock: null, margin_receivables: null, deduct_creditors: null, receivables_upto_90: null, paid_stock: null, dp_worked: null, dp_to_use: null, note: null };

/** Drawing power worked out for one month from the stock statement and the terms in force. Missing inputs give no figure and a reason, never a
 * zero: a debtors margin with no ageing on the statement leaves the debtors part unknown, so the whole figure is left out. */
export function workDrawingPower(row: DpInputs, month: string, facilities: FacilityRow[]): DpWorking {
  const wc = termsFor(month, facilities).filter((f) => f.kind === "working_capital");
  if (!wc.length) return EMPTY;
  const limit = wc.reduce((a, f) => a + f.sanctioned_limit, 0);
  const withTerms = wc.filter((f) => f.margin_stock != null);
  if (!withTerms.length) return { ...EMPTY, sanctioned_limit: limit, note: "No stock margin is entered for the working capital facility." };
  const t = withTerms[0];
  const differ = withTerms.some((f) => f.margin_stock !== t.margin_stock || f.margin_receivables !== t.margin_receivables || f.deduct_creditors !== t.deduct_creditors);
  const base = { ...EMPTY, sanctioned_limit: limit, margin_stock: t.margin_stock, margin_receivables: t.margin_receivables, deduct_creditors: t.deduct_creditors };
  if (differ) return { ...base, note: "The working capital facilities carry different margins, so one drawing power cannot be worked out; enter one set of terms." };
  if (row.stock_total == null) return { ...base, note: "The statement gives no total stock." };
  if (t.deduct_creditors && row.creditors == null) return { ...base, note: "The terms deduct creditors, and the statement gives none." };
  const paid = Math.max(0, row.stock_total - (t.deduct_creditors ? row.creditors ?? 0 : 0));
  let upto90: number | null = null;
  if (t.margin_receivables != null) {
    upto90 = row.receivables_upto_90 ?? (row.receivables != null && row.receivables_over_90 != null ? Math.max(0, row.receivables - row.receivables_over_90) : null);
    if (upto90 == null) return { ...base, paid_stock: paid, note: "The terms count debtors up to 90 days, and the statement gives no ageing." };
  }
  const dp = paid * (1 - t.margin_stock!) + (upto90 != null ? upto90 * (1 - t.margin_receivables!) : 0);
  return { ...base, receivables_upto_90: upto90, paid_stock: paid, dp_worked: dp, dp_to_use: Math.min(limit, dp), note: null };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const realDate = (v: unknown) => typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const margin = (v: unknown): number | null | "bad" => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 && n < 1 ? n : "bad";
};

export function validateFacility(input: Record<string, unknown>): { ok: true; row: Omit<FacilityRow, "id" | "workspace_id"> } | { ok: false; error: string } {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  if (!name) return { ok: false, error: "Give the facility a name, such as Cash credit." };
  const lender = typeof input.lender === "string" ? input.lender.trim().slice(0, 80) || null : null;
  if (!(FACILITY_KINDS as readonly unknown[]).includes(input.kind)) return { ok: false, error: "Pick the kind of facility." };
  const kind = input.kind as FacilityKind;
  const limit = typeof input.sanctioned_limit === "number" ? input.sanctioned_limit : NaN;
  if (!Number.isFinite(limit) || limit <= 0 || limit > 1e13) return { ok: false, error: "The sanctioned limit must be a positive amount in rupees." };
  if (!realDate(input.effective_from)) return { ok: false, error: "Give the date these terms take effect from, as YYYY-MM-DD." };
  const review = input.review_due_date;
  if (review != null && review !== "" && !realDate(review)) return { ok: false, error: "The review due date must be a real date as YYYY-MM-DD." };
  const ms = margin(input.margin_stock), mr = margin(input.margin_receivables);
  if (ms === "bad" || mr === "bad") return { ok: false, error: "A margin must be a share from 0 up to (not including) 1, such as 0.25 for 25%." };
  if (kind !== "working_capital" && (ms != null || mr != null)) return { ok: false, error: "Margins apply to working capital facilities only." };
  if (ms == null && mr != null) return { ok: false, error: "Enter the stock margin too; the debtors margin alone gives no drawing power." };
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 500) || null : null;
  return {
    ok: true,
    row: { name, lender, kind, sanctioned_limit: limit, effective_from: input.effective_from as string, review_due_date: typeof review === "string" && review ? review : null, margin_stock: ms, margin_receivables: mr, deduct_creditors: input.deduct_creditors !== false, notes },
  };
}
