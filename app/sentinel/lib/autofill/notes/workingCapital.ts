// Sentinel autofill / notes - stock and suppliers. A trader or retailer runs on its working capital: stock bought on supplier credit and sold before the bill is
// due. When sales fall, stock piles up and suppliers wait longer; both show in two plain figures a year before a default, and neither needs the company to say so.
//
// Rules (fixed before any report was run; starting assumptions, not calibrated). Applied only when inventory is at least 5% of revenue, so a services company with a
// little stationery in stock is left alone, and never to a lender:
//   - Cost of goods: the statement's own cost-of-goods line, else the profit and loss rows cost of materials consumed, purchases of stock-in-trade and changes in
//     inventories, added. It must be above nil and no more than 1.2 times revenue; otherwise days are counted on revenue and the finding says so.
//   - Inventory days (inventory / cost of goods x 365): at least doubled on last year and up by 60 days or more, high; up by half and by 30 days or more, medium.
//     Inventory growing 25 percentage points faster than revenue, when days were not flagged, medium.
//   - Payables days (trade payables / cost of goods x 365): up by half and by 30 days or more, medium.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import { fmt, rowsOn, statementPage, sure, yearOrderOn, yearsOf, type Figures, type YearFigures } from "./figures";

const COGS_ROWS = /^(?:cost of materials? consumed|purchases? of (?:stock[\s-]*in[\s-]*trade|traded goods)|changes? in inventor(?:y|ies)\b)/i;

type Cogs = { current: number; prior: number | null; how: string; page: number | null };

function cogsOf(pages: PdfPage[], figs: YearFigures): Cogs | null {
  const rev = sure(figs.current, "revenue_from_operations");
  const own = sure(figs.current, "cost_of_goods_sold");
  if (own != null && rev != null && own > 0 && own <= 1.2 * rev) return { current: own, prior: sure(figs.prior, "cost_of_goods_sold"), how: "the cost-of-goods line", page: null };
  const pl = statementPage(pages, figs, ["revenue_from_operations", "profit_before_tax", "finance_costs"]);
  if (!pl) return null;
  const order = yearOrderOn(pl.num, figs);
  if (!order) return null;
  let cur = 0, prior = 0, n = 0;
  for (const r of rowsOn(pl, COGS_ROWS)) {
    const y = yearsOf(r, order);
    if (!y) continue;
    cur += y.current; prior += y.prior; n++;
  }
  if (!n || rev == null || cur <= 0 || cur > 1.2 * rev) return null;
  const prev = sure(figs.prior, "revenue_from_operations");
  return { current: Math.round(cur * 100) / 100, prior: prev != null && prior > 0 && prior <= 1.2 * prev ? Math.round(prior * 100) / 100 : null, how: `materials consumed, purchases of stock-in-trade and changes in inventories on p.${pl.num}`, page: pl.num };
}

const days = (bal: number | null, base: number | null) => (bal != null && base != null && base > 0 ? Math.round((bal / base) * 365) : null);

export type WorkingCapitalRead = { cogs: Cogs | null; inventory_days: [number | null, number | null]; payables_days: [number | null, number | null]; on: "cost of goods" | "revenue" };

export function readWorkingCapital(pages: PdfPage[], figs: YearFigures | null | undefined): WorkingCapitalRead | null {
  if (!figs) return null;
  const c: Figures = figs.current, p = figs.prior;
  const cogs = cogsOf(pages, figs);
  const base = (f: Figures | null, which: "current" | "prior") => (cogs ? (which === "current" ? cogs.current : cogs.prior) : sure(f, "revenue_from_operations"));
  return {
    cogs,
    on: cogs ? "cost of goods" : "revenue",
    inventory_days: [days(sure(c, "inventory"), base(c, "current")), days(sure(p, "inventory"), base(p, "prior"))],
    payables_days: [cogs ? days(sure(c, "trade_payables"), cogs.current) : null, cogs ? days(sure(p, "trade_payables"), cogs.prior) : null],
  };
}

export function workingCapitalFindings(read: WorkingCapitalRead | null, figs: YearFigures | null | undefined, lender: boolean): NoteFinding[] {
  if (!read || !figs || lender) return [];
  const inv = sure(figs.current, "inventory"), rev = sure(figs.current, "revenue_from_operations");
  if (inv == null || rev == null || rev <= 0 || inv < 0.05 * rev) return [];
  const out: NoteFinding[] = [];
  const page = (k: "inventory" | "trade_payables") => Number(figs.current[k]?.source.match(/^p\.(\d+)/)?.[1] ?? 0);
  const [id, ip] = read.inventory_days;
  const basis = read.on === "cost of goods" ? `cost of goods (${read.cogs!.how})` : "revenue (cost of goods not read)";
  let flagged = false;
  if (id != null && ip != null && ip > 0) {
    const sev = id >= 2 * ip && id - ip >= 60 ? "high" : id >= 1.5 * ip && id - ip >= 30 ? "medium" : null;
    if (sev) {
      flagged = true;
      out.push({ id: "wc_inventory_days", severity: sev, page: page("inventory"), title: `Inventory days rose from ${ip} to ${id}: stock is piling up against sales`, detail: `Inventory ${fmt(inv)} (last year ${fmt(sure(figs.prior, "inventory") ?? 0)}), counted on ${basis}.` });
    }
  }
  const invP = sure(figs.prior, "inventory"), revP = sure(figs.prior, "revenue_from_operations");
  if (!flagged && invP != null && revP != null && invP > 0 && revP > 0) {
    const gi = (inv / invP - 1) * 100, gr = (rev / revP - 1) * 100;
    if (gi - gr >= 25) out.push({ id: "wc_inventory_growth", severity: "medium", page: page("inventory"), title: `Inventory changed ${Math.round(gi)}% while revenue changed ${Math.round(gr)}%`, detail: `Inventory ${fmt(invP)} to ${fmt(inv)}; revenue ${fmt(revP)} to ${fmt(rev)}.` });
  }
  const [pd, pp] = read.payables_days;
  if (pd != null && pp != null && pp > 0 && pd >= 1.5 * pp && pd - pp >= 30) {
    out.push({ id: "wc_payables_days", severity: "medium", page: page("trade_payables"), title: `Suppliers are waiting longer: payables days rose from ${pp} to ${pd}`, detail: `Trade payables ${fmt(sure(figs.current, "trade_payables") ?? 0)} (last year ${fmt(sure(figs.prior, "trade_payables") ?? 0)}), counted on ${basis}. A fall in purchases also raises this figure, so read it with the revenue trend.` });
  }
  return out;
}
