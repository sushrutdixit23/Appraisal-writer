// Sentinel - the company's own ratios against Sentinel's. Since FY 2021-22 Schedule III makes every company print eleven ratios with last year's figure beside
// them. They are the company's reading of itself, so they are the one check on Sentinel's figures that neither Sentinel nor the analyst wrote: where Sentinel's
// working from the statements it read lands on the printed figure, both are probably right; where it does not, a statement line was misread or the company
// defines the ratio its own way, and the page says which lines to look at.
//
// A ratio can be defined more than one way (year-end or average balances; EBIT or EBITDA; a percentage or a fraction), so each is tried against the usual
// definitions and agrees if any lands within 5% (or 0.05 for a small ratio). Ratios whose inputs Sentinel does not keep (debt service cover needs the year's
// repayments, payables turnover needs purchases, return on investment needs the treasury income) are listed as not checked, with the reason.

import { parseNotes } from "../autofill/notes";
import type { RatioId } from "../autofill/notes/ratios";
import { findPriorYear } from "../engine";
import type { FinancialStatement, Workspace } from "../types";

export const RATIO_LABEL: Record<RatioId, string> = {
  current_ratio: "Current ratio", debt_equity: "Debt to equity", dscr: "Debt service coverage", interest_cover: "Interest coverage", roe: "Return on equity",
  roce: "Return on capital employed", roi: "Return on investment", inventory_turnover: "Inventory turnover", receivables_turnover: "Receivables turnover",
  payables_turnover: "Payables turnover", net_capital_turnover: "Net capital turnover", net_margin: "Net profit margin", operating_margin: "Operating profit margin",
};

export type RatioCheckRow = {
  id: RatioId;
  label: string;
  year: string;
  page: number;
  reported: number;
  /** Sentinel's figure on the definition that came closest, in the same form as the reported one (a percentage when the company prints a percentage). */
  computed: number | null;
  definition: string | null;
  status: "agrees" | "differs" | "not_checked";
  /** For a difference, the statement lines to check; for not checked, why. */
  note: string | null;
};

type S = FinancialStatement;
type Way = { name: string; value: number | null };
const div = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || b === 0 ? null : a / b);
const avg = (a: number | null | undefined, b: number | null | undefined) => (a == null ? null : b == null ? null : (a + b) / 2);
const ebit = (s: S) => (s.profit_before_tax == null || s.finance_costs == null ? null : s.profit_before_tax + s.finance_costs);
const ebitda = (s: S) => s.ebitda ?? (ebit(s) != null && s.depreciation_amortisation != null ? ebit(s)! + s.depreciation_amortisation : null);

/** The usual ways to work each ratio out, from this year's statement and last year's (for averages). */
function ways(id: RatioId, s: S, p: S | null): Way[] | string {
  const pv = <K extends keyof S>(k: K) => (p ? (p[k] as unknown as number | null) : null);
  switch (id) {
    case "current_ratio":
      return [{ name: "current assets / current liabilities", value: div(s.current_assets, s.current_liabilities) }];
    case "debt_equity":
      return [{ name: "total debt / total equity", value: div(s.total_debt, s.total_equity) }];
    case "interest_cover":
      return [{ name: "(profit before tax + finance costs) / finance costs", value: div(ebit(s), s.finance_costs) }, { name: "EBITDA / finance costs", value: div(ebitda(s), s.finance_costs) }];
    case "roe":
      return [{ name: "profit after tax / average equity", value: div(s.profit_after_tax, avg(s.total_equity, pv("total_equity"))) }, { name: "profit after tax / closing equity", value: div(s.profit_after_tax, s.total_equity) }];
    case "roce": {
      const ce = s.total_equity != null && s.total_debt != null ? s.total_equity + s.total_debt : null;
      const ceP = p && p.total_equity != null && p.total_debt != null ? p.total_equity + p.total_debt : null;
      const ta = s.total_assets != null && s.current_liabilities != null ? s.total_assets - s.current_liabilities : null;
      return [
        { name: "(profit before tax + finance costs) / (equity + debt)", value: div(ebit(s), ce) },
        { name: "(profit before tax + finance costs) / average (equity + debt)", value: div(ebit(s), avg(ce, ceP)) },
        { name: "(profit before tax + finance costs) / (total assets - current liabilities)", value: div(ebit(s), ta) },
        // EBIT without the other income (Suzlon FY2024-25: 1,446.63 + 254.80 - finance income 103.39 = 1,598.04, the EBIT its directors' report prints).
        { name: "(profit before tax + finance costs - other income) / (total assets - current liabilities)", value: div(ebit(s) != null && s.other_income != null ? ebit(s)! - s.other_income : null, ta) },
        { name: "(profit before tax + finance costs - other income) / (equity + debt)", value: div(ebit(s) != null && s.other_income != null ? ebit(s)! - s.other_income : null, ce) },
      ];
    }
    case "inventory_turnover":
      return [
        { name: "cost of goods sold / average inventory", value: div(s.cost_of_goods_sold, avg(s.inventory, pv("inventory"))) },
        { name: "cost of goods sold / closing inventory", value: div(s.cost_of_goods_sold, s.inventory) },
        { name: "revenue / average inventory", value: div(s.revenue_from_operations, avg(s.inventory, pv("inventory"))) }, { name: "revenue / closing inventory", value: div(s.revenue_from_operations, s.inventory) },
      ];
    case "receivables_turnover":
      return [{ name: "revenue / average receivables", value: div(s.revenue_from_operations, avg(s.trade_receivables, pv("trade_receivables"))) }, { name: "revenue / closing receivables", value: div(s.revenue_from_operations, s.trade_receivables) }];
    case "net_capital_turnover": {
      const wc = s.current_assets != null && s.current_liabilities != null ? s.current_assets - s.current_liabilities : null;
      const wcP = p && p.current_assets != null && p.current_liabilities != null ? p.current_assets - p.current_liabilities : null;
      return [{ name: "revenue / (current assets - current liabilities)", value: div(s.revenue_from_operations, wc) }, { name: "revenue / average working capital", value: div(s.revenue_from_operations, avg(wc, wcP)) }];
    }
    case "net_margin":
      return [
        { name: "profit after tax / revenue", value: div(s.profit_after_tax, s.revenue_from_operations) },
        { name: "profit after tax / total income", value: div(s.profit_after_tax, s.total_income) },
        // "Net profit before exceptional items / Sales" (Suzlon FY2023-24: (660.35 + 53.89) / 6,496.84 = 10.99%). Exceptional items carry Sentinel's sign, a charge positive.
        { name: "(profit after tax + exceptional items) / revenue", value: div(s.profit_after_tax != null && s.exceptional_items != null ? s.profit_after_tax + s.exceptional_items : null, s.revenue_from_operations) },
      ];
    case "operating_margin":
      return [{ name: "EBITDA / revenue", value: div(ebitda(s), s.revenue_from_operations) }, { name: "(profit before tax + finance costs) / revenue", value: div(ebit(s), s.revenue_from_operations) }];
    case "dscr":
      return "Needs the year's loan repayments, which the statements Sentinel keeps do not hold.";
    case "payables_turnover":
      return "Needs the year's purchases, which the statements Sentinel keeps do not hold.";
    case "roi":
      return "Return on the company's treasury investments: needs the income on them, which Sentinel does not keep.";
  }
}

const TURNOVER: Partial<Record<RatioId, true>> = { inventory_turnover: true, receivables_turnover: true, net_capital_turnover: true };
const PERCENT: Partial<Record<RatioId, true>> = { roe: true, roce: true, net_margin: true, operating_margin: true, roi: true };
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05 * Math.abs(b), Math.abs(b) < 2 ? 0.05 : 0);
const LINES: Partial<Record<RatioId, string>> = {
  current_ratio: "current assets and current liabilities", debt_equity: "total debt and total equity", interest_cover: "profit before tax and finance costs",
  roe: "profit after tax and total equity", roce: "profit before tax, finance costs, equity and debt", inventory_turnover: "revenue and inventory",
  receivables_turnover: "revenue and trade receivables", net_capital_turnover: "current assets and current liabilities", net_margin: "profit after tax and revenue",
  operating_margin: "EBITDA and revenue",
};

export function checkRow(id: RatioId, reported: number, s: S, p: S | null, page: number, year: string): RatioCheckRow {
  const base = { id, label: RATIO_LABEL[id], year, page, reported };
  const w = ways(id, s, p);
  if (typeof w === "string") return { ...base, computed: null, definition: null, status: "not_checked", note: w };
  const tries = w.filter((x) => x.value != null) as { name: string; value: number }[];
  if (tries.length === 0) return { ...base, computed: null, definition: null, status: "not_checked", note: `The ${LINES[id] ?? "lines it needs"} were not all read for ${year}.` };
  // A percentage may be printed as 15.2 or as 0.152, and a turnover as times or as days (KPI Green prints receivables "turnover" of 89.76, which is days):
  // every form is tried, and the figure is shown in the company's form.
  const forms = tries.flatMap((t) =>
    PERCENT[id] ? [{ ...t, value: t.value * 100 }, t]
    : TURNOVER[id] && t.value > 0 ? [t, { name: `365 / (${t.name}), in days`, value: 365 / t.value }]
    : [t]);
  const best = forms.reduce((a, b) => (Math.abs(b.value - reported) < Math.abs(a.value - reported) ? b : a));
  const computed = Math.round(best.value * 100) / 100;
  if (close(best.value, reported)) return { ...base, computed, definition: best.name, status: "agrees", note: null };
  // The company's figure may use averages over two years, which cannot be worked out for the first year Sentinel has.
  if (!p && w.some((x) => /average/.test(x.name))) return { ...base, computed: null, definition: null, status: "not_checked", note: `The company may use averages over two years, and the year before ${year.split(" ")[0]} was not read.` };
  return { ...base, computed, definition: best.name, status: "differs", note: `Check ${LINES[id] ?? "the lines it uses"} for ${year} against the statements, or the company's own definition on page ${page}.` };
}

/** Every printed ratio Sentinel can find for this company, this year's and last year's, against Sentinel's own working. */
export function buildRatioCheck(ws: Workspace, statements: FinancialStatement[]): RatioCheckRow[] {
  const annual = statements.filter((s) => s.workspace_id === ws.id && s.period_type === "FY");
  const withNotes = annual.filter((s) => s.annual_report_notes).sort((a, b) => b.period_end_date.localeCompare(a.period_end_date));
  if (withNotes.length === 0) return [];
  const notes = parseNotes(withNotes[0].annual_report_notes);
  if (!notes || notes.ratios.length === 0) return [];
  const out: RatioCheckRow[] = [];
  const seen = new Set<string>();
  for (const r of notes.ratios) {
    const basis = r.basis ?? ws.comparison_basis;
    const rows = annual.filter((s) => s.basis === basis).sort((a, b) => b.period_end_date.localeCompare(a.period_end_date));
    const cur = rows.find((s) => s.annual_report_notes) ?? rows[0];
    if (!cur) continue;
    const prior = findPriorYear(cur, annual);
    const key = `${r.id}|${basis}`;
    if (seen.has(key)) continue; // a ratio printed twice (standalone table repeated, or both % and fraction) is checked once per basis
    seen.add(key);
    // The table's basis is read from its heading and can be wrong (Bajaj Finserv's standalone ratios on a page that also says consolidated): a figure that
    // differs on the basis read but agrees on the other is reported as agreeing, with the basis it matched.
    const other = basis === "consolidated" ? "standalone" : "consolidated";
    const check = (reported: number, s: FinancialStatement | undefined) => {
      if (!s) return null;
      const row = checkRow(r.id, reported, s, findPriorYear(s, annual), r.page, `${s.period_label} ${basis}`);
      if (row.status !== "differs") return row;
      const alt = annual.find((x) => x.basis === other && x.period_end_date === s.period_end_date);
      if (!alt) return row;
      const again = checkRow(r.id, reported, alt, findPriorYear(alt, annual), r.page, `${alt.period_label} ${other}`);
      return again.status === "agrees" ? { ...again, note: `The table was read as ${basis}; it matches the ${other} statements.` } : row;
    };
    const a = check(r.current, cur);
    if (a) out.push(a);
    const b = prior ? check(r.previous, prior) : null;
    if (b) out.push(b);
  }
  return out;
}
