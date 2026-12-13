// Sentinel autofill / notes - real estate developers. A developer's balance sheet is mostly unsold flats, land and work in progress, paid for with customer advances
// and borrowings. It fails when sales stall: stock keeps building, customers stop paying in advance, and the interest is capitalised into the stock instead of
// showing in profit and loss. All three show in the annual report a year or more before a default.
//
// Rules (fixed in sentinel/sectors/sector-signs.md before any developer's report was read; starting assumptions, not calibrated). Stock is inventory plus
// projects in progress shown under other current assets (older Indian GAAP and early Ind AS developers such as Unitech kept most of their work there). Applied
// only when stock is at least 25% of total assets and the report speaks of real estate, residential projects, RERA or development of projects, and never to a
// lender. The 25% bar and the projects in progress were set on Dec 13 2026 after the Jaypee Infratech and Unitech reports, so those two are in-sample:
//   - re_inventory_years: stock / revenue, in years. 4 or more medium, 6 or more high.
//   - re_advances_fall: customer advances down 20% or more on last year while inventory rose: medium.
//   - re_interest_capitalised: interest capitalised at least half of (capitalised + finance costs in profit and loss): medium.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { capitalisedInterest, findRows, fmt, notesWindow, rowsOn, sure, yearOrderOrHeadings, yearsOf, type YearFigures } from "./figures";

const GATE = /\breal estate\b|\bresidential\b|\bRERA\b|\bdevelopment of (?:real estate |residential |commercial )?projects?\b/i;
// The first "Project(s) in progress" row: where a note shows two blocks, the first is the work on which no revenue has been recognised yet, the second
// work already counted in revenue and netted against advances, so only the first is stock.
const PROJECTS = /^projects? in progress$/i;
const ADVANCES = /^(?:advances? (?:received )?from customers|advances? received from customers|advances? received against (?:sale|booking)|customer advances|contract liabilities)\b/i;

type Stock = { current: number; prior: number | null; projects: { current: number; prior: number | null; page: number } | null };

/** Inventory plus the first projects in progress row in the notes. Null when inventory was not read. */
export function stockOf(pages: PdfPage[], figs: YearFigures): Stock | null {
  const inv = sure(figs.current, "inventory");
  if (inv == null) return null;
  const invPrior = sure(figs.prior, "inventory");
  const w = notesWindow(pages, figs);
  let projects: Stock["projects"] = null;
  for (const p of pages) {
    if ((w.from != null && p.num < w.from) || (w.to != null && p.num > w.to)) continue;
    const row = rowsOn(p, PROJECTS).find((r) => r.cells.length >= 2);
    if (!row) continue;
    const order = yearOrderOrHeadings(p, figs);
    const y = order ? yearsOf(row, order, p) : null;
    if (y && y.current > 0) { projects = { current: y.current, prior: y.prior, page: p.num }; break; }
  }
  const add = (a: number, b: number) => Math.round((a + b) * 100) / 100;
  return { current: add(inv, projects?.current ?? 0), prior: invPrior == null ? null : add(invPrior, projects?.prior ?? 0), projects };
}

export function isDeveloper(pages: PdfPage[], figs: YearFigures | null | undefined): boolean {
  if (!figs) return false;
  const stock = stockOf(pages, figs), ta = sure(figs.current, "total_assets");
  return stock != null && ta != null && ta > 0 && stock.current >= 0.25 * ta && pages.some((p) => GATE.test(p.text));
}

export function realEstateFindings(pages: PdfPage[], figs: YearFigures | null | undefined, lender: boolean): NoteFinding[] {
  if (lender || !figs || !isDeveloper(pages, figs)) return [];
  const out: NoteFinding[] = [];
  const stock = stockOf(pages, figs)!, inv = stock.current, rev = sure(figs.current, "revenue_from_operations");
  const invPage = Number(figs.current.inventory?.source.match(/^p\.(\d+)/)?.[1] ?? 0);
  const made = stock.projects ? `Inventory ${fmt(sure(figs.current, "inventory")!)} plus projects in progress ${fmt(stock.projects.current)} (p.${stock.projects.page})` : `Inventory ${fmt(inv)}`;
  if (rev != null && rev > 0) {
    const years = Math.round((inv / rev) * 10) / 10;
    const sev = years >= 6 ? "high" : years >= 4 ? "medium" : null;
    if (sev) out.push({ id: "re_inventory_years", severity: sev, page: invPage, title: `Unsold stock and work in progress equal ${years} years of sales`, detail: `${made} against revenue ${fmt(rev)}. At this year's sales pace the stock takes ${years} years to sell; ask for project-wise sales, collections and approvals.` });
  }
  const adv = findRows(pages, figs, ADVANCES, notesWindow(pages, figs));
  const invPrior = stock.prior;
  if (adv && adv.prior != null && adv.prior > 0 && invPrior != null && inv > invPrior && adv.current <= 0.8 * adv.prior) {
    const fall = Math.round((1 - adv.current / adv.prior) * 100);
    out.push({ id: "re_advances_fall", severity: "medium", page: adv.page, title: `Customer advances fell ${fall}% while inventory rose`, detail: `Advances ${fmt(adv.current)} (last year ${fmt(adv.prior)}); stock ${fmt(inv)} (last year ${fmt(invPrior)}). Fewer bookings are coming in while stock builds. Rows: ${adv.rows.join(" / ")}` });
  }
  const cap = capitalisedInterest(pages, figs), fin = sure(figs.current, "finance_costs");
  if (cap && fin != null && cap.amount / (cap.amount + Math.max(fin, 0)) >= 0.5) {
    const share = Math.round((cap.amount / (cap.amount + Math.max(fin, 0))) * 100);
    out.push({ id: "re_interest_capitalised", severity: "medium", page: cap.page, title: `${share}% of the year's interest was added to the stock instead of charged to profit`, detail: `Interest capitalised ${fmt(cap.amount)} against finance costs in profit and loss ${fmt(fin)}. Profit looks better than the cash cost of the debt; interest cover should be worked on the total. As printed: ${cap.source}` });
  }
  return out;
}
