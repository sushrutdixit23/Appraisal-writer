// Sentinel - do a period's figures add up? Four sums every statement has to satisfy, checked on the stored figures, so an analyst sees at a glance
// which period and which line to look at before relying on a ratio built from it.
//
//   income    revenue from operations + other income = total income
//   profit    total income - total expenses - exceptional items = profit before tax
//   tax       profit before tax - tax = profit for the year
//   balance   total assets = total liabilities + total equity
//
// Group statements are laid out two ways. Under Ind AS the associates' share sits between the exceptional items and profit before tax, so "profit"
// is also tried with it added. Before Ind AS the associates' and minority shares sit between tax and the profit for the year, so "tax" is also tried
// with them (profit before tax - tax + associates - minority interest), and with the associates' share alone where the minority share is printed as a
// split of the profit ("Attributable to:", GVK). Exceptional items follow Sentinel's sign: a charge is positive, a gain negative.

import type { FinancialStatement } from "./types";

export type SumCheckId = "income" | "profit" | "tax" | "balance";
export type SumCheck = {
  id: SumCheckId;
  name: string;
  status: "adds_up" | "off" | "not_on_file";
  /** The stored figure the sum should equal, and what the other lines give. Absent when not on file. */
  printed?: number;
  worked?: number;
  /** printed - worked */
  gap?: number;
  /** Which layout made it add up, when it was not the plain one. */
  how?: string;
  /** The lines to look at when it is off. */
  check: string;
};

const v = (s: FinancialStatement, k: keyof FinancialStatement) => {
  const x = s[k];
  return typeof x === "number" && Number.isFinite(x) ? x : null;
};
/** Printed figures are rounded, so two sums a rupee or 0.05% apart are taken as the same. */
export const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.0005);
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Lines the reader found that no field holds but that close a sum: "Sum bridge (profit): 3769 | profit before tax from discontinued operations | p.113",
 * written into the extraction notes by the reader (autofill/derive.ts). The value is in the units the report was printed in, which the notes do not tie
 * to a field, so it is matched against the gap at each unit Sentinel converts between (crore, lakh, million, thousand, rupees, billion). */
export function sumBridges(notes: string | null | undefined): { id: SumCheckId; value: number; what: string; where: string }[] {
  const out: { id: SumCheckId; value: number; what: string; where: string }[] = [];
  for (const m of (notes ?? "").matchAll(/Sum bridge \((income|profit|tax|balance)\): (-?\d+(?:\.\d+)?) \| ([^|]+?) \| (p\.\d+)/g)) {
    out.push({ id: m[1] as SumCheckId, value: Number(m[2]), what: m[3].trim(), where: m[4] });
  }
  return out;
}
const UNIT_TO_CRORE = [1, 0.01, 0.1, 0.0001, 1e-7, 100];

export function sumChecks(s: FinancialStatement): SumCheck[] {
  const out: SumCheck[] = [];
  const bridges = sumBridges(s.extraction_notes);
  // A sum that is off by exactly a printed line the reader recorded is shown as adding up, with that line named.
  const bridged = (c: SumCheck): SumCheck => {
    if (c.status !== "off" || c.gap == null) return c;
    const b = bridges.find((x) => x.id === c.id && UNIT_TO_CRORE.some((u) => close(x.value * u, c.gap!)));
    return b ? { ...c, status: "adds_up", how: `with a printed line Sentinel keeps no field for: ${b.what} (${b.where})` } : c;
  };
  const assoc = v(s, "share_of_associates"), minority = v(s, "minority_interest");

  const rev = v(s, "revenue_from_operations"), oi = v(s, "other_income"), ti = v(s, "total_income");
  if (rev != null && ti != null && oi != null) {
    const worked = rev + oi;
    out.push({ id: "income", name: "Revenue + other income = total income", status: close(worked, ti) ? "adds_up" : "off", printed: ti, worked: r2(worked), gap: r2(ti - worked), check: "Check revenue, other income and total income." });
  } else out.push({ id: "income", name: "Revenue + other income = total income", status: "not_on_file", check: "" });

  const te = v(s, "total_expenses"), pbt = v(s, "profit_before_tax"), ex = v(s, "exceptional_items") ?? 0;
  if (ti != null && te != null && pbt != null) {
    const plain = ti - te - ex;
    const withAssoc = assoc != null ? plain + assoc : null;
    const ok = close(plain, pbt);
    const okAssoc = !ok && withAssoc != null && close(withAssoc, pbt);
    const worked = okAssoc ? withAssoc! : plain;
    out.push({
      id: "profit", name: "Total income - total expenses - exceptional items = profit before tax", status: ok || okAssoc ? "adds_up" : "off",
      printed: pbt, worked: r2(worked), gap: r2(pbt - worked), how: okAssoc ? "with the associates' share, printed above profit before tax" : undefined,
      check: "Check total expenses (finance costs and depreciation included) and exceptional items.",
    });
  } else out.push({ id: "profit", name: "Total income - total expenses - exceptional items = profit before tax", status: "not_on_file", check: "" });

  const tax = v(s, "tax_expense"), pat = v(s, "profit_after_tax");
  if (pbt != null && tax != null && pat != null) {
    const plain = pbt - tax;
    const tries: { worked: number; how: string }[] = [{ worked: plain, how: "" }];
    if (assoc != null || minority != null) tries.push({ worked: plain + (assoc ?? 0) - (minority ?? 0), how: "after the associates' and minority shares, printed below tax" });
    if (assoc != null) tries.push({ worked: plain + assoc, how: "after the associates' share, printed below tax" });
    const hit = tries.find((t) => close(t.worked, pat));
    out.push({
      id: "tax", name: "Profit before tax - tax = profit for the year", status: hit ? "adds_up" : "off",
      printed: pat, worked: r2((hit ?? tries[0]).worked), gap: r2(pat - (hit ?? tries[0]).worked), how: hit?.how || undefined,
      check: "Check the tax lines, and in a group statement the associates' and minority shares.",
    });
  } else out.push({ id: "tax", name: "Profit before tax - tax = profit for the year", status: "not_on_file", check: "" });

  const ta = v(s, "total_assets"), tl = v(s, "total_liabilities"), eq = v(s, "total_equity");
  if (ta != null && tl != null && eq != null) {
    const worked = tl + eq;
    out.push({ id: "balance", name: "Total assets = total liabilities + total equity", status: close(worked, ta) ? "adds_up" : "off", printed: ta, worked: r2(worked), gap: r2(ta - worked), check: "Check total liabilities, total equity and any minority interest printed between them." });
  } else out.push({ id: "balance", name: "Total assets = total liabilities + total equity", status: "not_on_file", check: "" });

  return out.map(bridged);
}
