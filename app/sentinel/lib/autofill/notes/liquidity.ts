// Sentinel autofill / notes - can the company meet what falls due this year, and does its cash look like cash. Two checks a credit analyst does by hand:
//   1. The refinancing wall: borrowings due within twelve months against cash, bank balances, current investments and a year's operating cash flow. A company that
//      cannot cover them depends on its lenders rolling the debt over.
//   2. Cash that earns little while debt costs a lot. Large cash sitting beside large borrowings is on RBI's early-warning list; when the cash also earns far less
//      than the debt costs, the analyst should ask whether the cash is free to use, or there at all.
//
// Rules (fixed before any report was run; starting assumptions, not calibrated). Never applied to a lender:
//   - Due within a year: rows "Borrowings" or "Short-term borrowings" under the balance sheet's current liabilities heading; for a layout before FY2021-22, which put
//     current maturities of long-term debt in other financial liabilities, rows "Current maturities of long-term borrowings / debt" read in the same year order.
//   - Liquid: cash and equivalents, bank balances other than cash, and current investments, from the balance sheet's current assets.
//   - Cover = (liquid + operating cash flow if positive) / due within a year. Judged when the amount due is at least 10% of equity (or equity is nil or below):
//     below 0.5 high, below 1 medium.
//   - Cash earning little: liquid at least 10% of total assets, borrowings at least half of liquid, other income under 3% of liquid while finance costs over
//     borrowings and lease liabilities are 5 points or more above that: medium.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { bare, fmt, statementPage, sure, yearOrderOn, yearsOf, type YearFigures } from "./figures";
import { parseRow, type Row } from "./numeric";

export type LiquidityRead = { page: number; due: number; due_rows: string[]; liquid: number; liquid_rows: string[]; cfo: number | null };

const CURRENT_LIAB = /^\s*(?:\(?\d+[.)]?\s*|\(?[ivx]+[.)]?\s*|[a-z][.)]\s*)?current liabilities\s*$/i;
const CURRENT_ASSETS = /^\s*(?:\(?\d+[.)]?\s*|\(?[ivx]+[.)]?\s*|[a-z][.)]\s*)?current assets\s*$/i;
const NON_CURRENT = /^\s*(?:\(?\d+[.)]?\s*|\(?[ivx]+[.)]?\s*|[a-z][.)]\s*)?non[\s-]*current (?:assets|liabilities)\s*$/i;
const ENDS = /^(?:total|equity|total equity and liabilities)\b/i;
const BORROWINGS = /^(?:\(?[a-z0-9ivx]+\)\s*)?(?:short[\s-]*term\s+)?borrowings\b/i;
const MATURITIES = /^(?:\(?[a-z0-9ivx]+\)\s*)?current maturities of long[\s-]*term (?:borrowings|debt|debentures|loans)/i;
const LIQUID = /^(?:\(?[a-z0-9ivx]+\)\s*)?(?:cash and cash equivalents|cash and bank balances|bank balances? other than|other bank balances|(?:current )?investments)\b/i;

/** Figure rows under a heading line, until the next heading or total. */
function section(page: PdfPage, start: RegExp): Row[] {
  const lines = page.text.split("\n");
  const out: Row[] = [];
  let on = false;
  for (const line of lines) {
    const t = line.replace(/\t/g, " ").trim();
    if (start.test(t)) { on = true; continue; }
    if (!on) continue;
    if (NON_CURRENT.test(t) || CURRENT_ASSETS.test(t) || CURRENT_LIAB.test(t)) break;
    const r = parseRow(line);
    if (!r) continue;
    if (ENDS.test(r.label)) break;
    out.push(r);
  }
  return out;
}

export function readLiquidity(pages: PdfPage[], figs: YearFigures | null | undefined): LiquidityRead | null {
  if (!figs) return null;
  const bs = statementPage(pages, figs, ["total_equity", "current_liabilities", "current_assets", "total_assets"]);
  if (!bs) return null;
  const order = yearOrderOn(bs.num, figs);
  if (!order) return null;
  const take = (rows: Row[], re: RegExp) => rows.filter((r) => re.test(bare(r.label))).map((r) => ({ r, y: yearsOf(r, order) })).filter((x) => x.y != null);
  const liab = section(bs, CURRENT_LIAB);
  const borrow = take(liab, BORROWINGS);
  let maturities = take(liab, MATURITIES);
  // Before FY2021-22 the current maturities sat in other financial liabilities, on a note page; read there only when the borrowings row does not include them.
  if (!maturities.length && borrow.length && !/includ(?:es|ing) current maturities/i.test(bs.text)) {
    // The notes follow their own balance sheet, so only pages after it are read. A "Current maturities of long-term debt" heading with no figures of its own is
    // followed by dash lines (debentures, term loans), which are added.
    for (const p of pages) {
      if (p.num <= bs.num || p.num > bs.num + 120) continue;
      const o = yearOrderOn(p.num, figs) ?? order;
      const lines = p.text.split("\n");
      const found: { r: Row; y: ReturnType<typeof yearsOf> }[] = [];
      lines.forEach((line, i) => {
        const head = line.replace(/\t/g, " ").replace(/\*/g, "").trim();
        const r = parseRow(line);
        if (r && MATURITIES.test(bare(r.label))) { found.push({ r, y: yearsOf(r, o) }); return; }
        if (!r && MATURITIES.test(head)) {
          for (const next of lines.slice(i + 1, i + 6)) {
            const sub = parseRow(next);
            if (!sub || !/^[-\u2013\u2022]/.test(sub.label)) break;
            found.push({ r: sub, y: yearsOf(sub, o) });
          }
        }
      });
      maturities = found.filter((x) => x.y != null);
      if (maturities.length) break;
    }
  }
  if (!borrow.length && !maturities.length) return null;
  const due = [...borrow, ...maturities];
  const liquid = take(section(bs, CURRENT_ASSETS), LIQUID);
  const sum = (xs: { y: { current: number } | null }[]) => Math.round(xs.reduce((a, x) => a + (x.y?.current ?? 0), 0) * 100) / 100;
  return { page: bs.num, due: sum(due), due_rows: due.map((x) => x.r.text.slice(0, 140)), liquid: sum(liquid), liquid_rows: liquid.map((x) => x.r.text.slice(0, 140)), cfo: sure(figs.current, "cash_from_operations") };
}

export function liquidityFindings(read: LiquidityRead | null, figs: YearFigures | null | undefined, leaseLiabilities: number | null, lender: boolean): NoteFinding[] {
  if (!read || !figs || lender) return [];
  const out: NoteFinding[] = [];
  const eq = sure(figs.current, "total_equity");
  if (read.due > 0 && eq != null && (eq <= 0 || read.due >= 0.1 * eq)) {
    const cover = Math.round(((read.liquid + Math.max(read.cfo ?? 0, 0)) / read.due) * 100) / 100;
    const sev = cover < 0.5 ? "high" : cover < 1 ? "medium" : null;
    if (sev) out.push({
      id: "liquidity_due_in_year", severity: sev, page: read.page,
      title: `Borrowings of ${fmt(read.due)} fall due within a year against ${fmt(read.liquid)} of cash and liquid investments: cover ${cover}`,
      detail: `Cover = (cash, bank balances and current investments ${fmt(read.liquid)} + operating cash flow ${read.cfo == null ? "not read" : fmt(Math.max(read.cfo, 0))}) / borrowings due within a year ${fmt(read.due)}. Working-capital lines are often renewed each year, so ask whether the limits are renewed and drawn. Rows: ${[...read.due_rows, ...read.liquid_rows].join(" / ")}`,
    });
  }
  const assets = sure(figs.current, "total_assets"), debt = figs.current.total_debt?.value ?? null, oi = sure(figs.current, "other_income"), fin = sure(figs.current, "finance_costs");
  if (assets != null && debt != null && oi != null && fin != null && read.liquid > 0 && read.liquid >= 0.1 * assets && debt >= 0.5 * read.liquid) {
    const yieldPct = (oi / read.liquid) * 100;
    const costPct = (fin / (debt + (leaseLiabilities ?? 0))) * 100;
    if (yieldPct < 3 && costPct - yieldPct >= 5) out.push({
      id: "liquidity_cash_cost_gap", severity: "medium", page: read.page,
      title: `Cash of ${fmt(read.liquid)} earns about ${yieldPct.toFixed(1)}% while borrowings of ${fmt(debt)} cost about ${costPct.toFixed(1)}%`,
      detail: `Other income ${fmt(oi)} against cash, bank balances and current investments ${fmt(read.liquid)}; finance costs ${fmt(fin)} against borrowings${leaseLiabilities ? " and lease liabilities" : ""}. Year-end balances, not averages. Ask whether the cash is restricted, pledged or held for a stated purpose.`,
    });
  }
  return out;
}
