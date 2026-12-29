// Sentinel - the sector view: the few figures a credit analyst checks first for a company's line of business, each worked out from the statements Sentinel
// read, beside the median of its peers (lib/peers.ts: its industry when three or more companies share it, else its sector). Nothing here is estimated: a figure
// whose inputs were not read is "not read". The warnings are the sector checks the notes readers already raised (notes/epc.ts, realEstate.ts, power.ts, ...),
// each with its page.
//
// What it does not do: read volumes, order books or plant load factors, which Indian reports print in prose in the directors' report. Those need their own
// readers and are named as not yet read, not left out silently.

import { computeRatios } from "../engine";
import { parseNotes } from "../autofill/notes";
import { peersOf } from "../peers";
import type { FinancialStatement, Workspace } from "../types";

export type SectorMetricId =
  | "receivable_days" | "inventory_days" | "cash_conversion_cycle" | "net_debt_to_ebitda" | "interest_cover" | "capex_intensity" | "cfo_to_ebitda"
  | "cfo_to_pat" | "ebitda_margin" | "net_debt_to_equity" | "roe" | "debt_to_equity" | "inventory_months" | "unbilled_to_revenue" | "crar" | "gnpa" | "nnpa";

export type SectorMetric = {
  id: SectorMetricId;
  label: string;
  /** The company's own figure for its latest year, or null when an input was not read. */
  value: number | null;
  unit: "days" | "x" | "%" | "months";
  /** The median of its peers' latest years, and how many peers had the figure. */
  peer_median: number | null;
  peer_count: number;
  better: "lower" | "higher";
  formula: string;
  /** Why an analyst in this sector looks at it, in a sentence. */
  why: string;
};

export type SectorView = {
  sector: string;
  title: string;
  /** What decides credit in this sector, in a sentence or two. */
  lead: string;
  period: string | null;
  peers_label: string;
  metrics: SectorMetric[];
  warnings: { id: string; severity: string; title: string; page: number }[];
  /** Figures this sector needs that Sentinel does not read yet. */
  not_yet: string[];
};

type Def = { id: SectorMetricId; label: string; unit: SectorMetric["unit"]; better: SectorMetric["better"]; formula: string; why: string };

const D: Record<SectorMetricId, Omit<Def, "why">> = {
  receivable_days: { id: "receivable_days", label: "Receivable days", unit: "days", better: "lower", formula: "trade receivables / revenue x 365" },
  inventory_days: { id: "inventory_days", label: "Inventory days", unit: "days", better: "lower", formula: "inventory / total expenses x 365 (total expenses stands in for cost of goods)" },
  cash_conversion_cycle: { id: "cash_conversion_cycle", label: "Working capital cycle", unit: "days", better: "lower", formula: "inventory days + receivable days - payable days" },
  net_debt_to_ebitda: { id: "net_debt_to_ebitda", label: "Net debt to EBITDA", unit: "x", better: "lower", formula: "(borrowings - cash) / EBITDA" },
  interest_cover: { id: "interest_cover", label: "Interest cover", unit: "x", better: "higher", formula: "EBIT / finance costs" },
  capex_intensity: { id: "capex_intensity", label: "Capex to revenue", unit: "%", better: "lower", formula: "capital expenditure / revenue" },
  cfo_to_ebitda: { id: "cfo_to_ebitda", label: "Cash from EBITDA", unit: "%", better: "higher", formula: "operating cash flow / EBITDA" },
  cfo_to_pat: { id: "cfo_to_pat", label: "Cash from profit", unit: "x", better: "higher", formula: "operating cash flow / profit after tax" },
  ebitda_margin: { id: "ebitda_margin", label: "EBITDA margin", unit: "%", better: "higher", formula: "EBITDA / revenue" },
  net_debt_to_equity: { id: "net_debt_to_equity", label: "Net debt to equity", unit: "x", better: "lower", formula: "(borrowings - cash) / net worth" },
  roe: { id: "roe", label: "Return on equity", unit: "%", better: "higher", formula: "profit after tax / average net worth" },
  debt_to_equity: { id: "debt_to_equity", label: "Leverage", unit: "x", better: "lower", formula: "borrowings / net worth" },
  inventory_months: { id: "inventory_months", label: "Months of stock", unit: "months", better: "lower", formula: "inventory / revenue x 12: how many months of this year's sales the unsold stock would take" },
  unbilled_to_revenue: { id: "unbilled_to_revenue", label: "Unbilled revenue to revenue", unit: "%", better: "lower", formula: "unbilled revenue (contract assets) / revenue" },
  crar: { id: "crar", label: "Capital adequacy (CRAR)", unit: "%", better: "higher", formula: "as printed by the lender: capital / risk-weighted assets" },
  gnpa: { id: "gnpa", label: "Gross bad loans", unit: "%", better: "lower", formula: "as printed: gross NPA (stage 3) / gross advances" },
  nnpa: { id: "nnpa", label: "Net bad loans", unit: "%", better: "lower", formula: "as printed: net NPA / net advances" },
};
const m = (id: SectorMetricId, why: string): Def => ({ ...D[id], why });

type Pack = { title: string; lead: string; metrics: Def[]; warn: RegExp; not_yet: string[] };

const PACKS: Record<string, Pack> = {
  nbfc: {
    title: "Lender", lead: "A lender fails when its borrowers stop paying or its own lenders stop rolling its debt. Capital, bad loans and the maturity gap decide it, not margins.",
    metrics: [m("crar", "The RBI's floor is 15% for most NBFCs; the cushion above it is what absorbs bad loans."), m("gnpa", "How much of the book has stopped paying."), m("nnpa", "Bad loans left after provisions, against what is lent."), m("debt_to_equity", "How many rupees of borrowing each rupee of capital carries."), m("roe", "Whether the lending pays for the risk.")],
    warn: /^(?:lender_|nbfc_|crar$|moratorium$|standstill$|unhedged$)/, not_yet: ["Stage 1, 2 and 3 split of the loan book", "Commercial paper's share of borrowings, drawn by year"],
  },
  epc: {
    title: "Contractor", lead: "A contractor books revenue as work progresses, long before it is paid. Credit turns on whether the receivables and unbilled work turn into cash.",
    metrics: [m("receivable_days", "Government and private clients that pay late show here first."), m("unbilled_to_revenue", "Work booked but not yet billed; it can sit for years under dispute."), m("cfo_to_ebitda", "How much of the year's earnings arrived as cash."), m("net_debt_to_ebitda", "Years of earnings the debt would take to repay.")],
    warn: /^(?:epc_|liquidity_)/, not_yet: ["Order book and book-to-bill, printed in the directors' report"],
  },
  realestate: {
    title: "Developer", lead: "A developer's balance sheet is mostly unsold flats and land, paid for with advances and debt. It fails when sales stall and stock keeps building.",
    metrics: [m("inventory_months", "Months of this year's sales the stock would take; it rises as sales slow."), m("net_debt_to_equity", "Debt carried by each rupee of net worth."), m("interest_cover", "Whether earnings meet interest, which developers often capitalise into stock instead."), m("cfo_to_ebitda", "Whether earnings arrive as cash.")],
    warn: /^re_/, not_yet: ["Customer advances by year, a fall in which shows weak bookings"],
  },
  power: {
    title: "Power", lead: "A power company's buyers are state distribution companies that often pay a year late, so profit can sit for long in receivables.",
    metrics: [m("receivable_days", "Dues from state distribution companies; over 180 days is a warning sign."), m("net_debt_to_ebitda", "Plants are built on debt; this is how long earnings take to repay it."), m("interest_cover", "Whether earnings meet interest."), m("cfo_to_ebitda", "How much of the earnings arrived as cash.")],
    warn: /^pwr_/, not_yet: ["Plant load factor, printed in the directors' report"],
  },
  manufacturing: {
    title: "Manufacturer", lead: "A capital-heavy manufacturer fails on borrowed plants that never earn. Debt against earnings and the cash the plants produce decide it.",
    metrics: [m("net_debt_to_ebitda", "Years of earnings the debt would take to repay."), m("interest_cover", "Whether earnings meet interest."), m("capex_intensity", "How much of revenue goes back into plant; high for long means a project still building."), m("cash_conversion_cycle", "Days of cash tied up in stock and dues.")],
    warn: /^(?:mfg_|wc_|liquidity_)/, not_yet: ["Sales volume and EBITDA per tonne, printed in the directors' report"],
  },
  pharma: {
    title: "Pharma", lead: "A generic maker's risk is regulatory: one US FDA action can stop a plant's US sales. Working capital and margins show the strain first.",
    metrics: [m("ebitda_margin", "Price erosion in the US market shows here first."), m("inventory_days", "Stock building up can mean a plant that cannot ship."), m("receivable_days", "Distributor dues, often stretched when sales are pushed."), m("net_debt_to_ebitda", "Debt against earnings.")],
    warn: /^(?:pharma_|wc_)/, not_yet: ["Research and development as a share of sales"],
  },
  technology: {
    title: "IT and software", lead: "A software company needs almost no plant or stock, so its cash should follow its profit. Where it does not, the gap is the question.",
    metrics: [m("receivable_days", "Days to collect from clients; a rise can mean disputed or unbilled work."), m("cfo_to_pat", "Cash from profit; persistently under 1 is the classic warning (Brightcom, Satyam)."), m("ebitda_margin", "Pricing power."), m("roe", "Returns on the capital kept in the business.")],
    warn: /^it_/, not_yet: ["Unbilled revenue and client concentration"],
  },
  retail: {
    title: "Retailer", lead: "A retailer lives on stock turning into cash before the suppliers and landlords are paid.",
    metrics: [m("inventory_days", "Days of stock on hand."), m("cash_conversion_cycle", "Days of cash tied up in stock and dues, net of what suppliers wait for."), m("net_debt_to_ebitda", "Debt against earnings, before lease liabilities."), m("cfo_to_ebitda", "How much of the earnings arrived as cash.")],
    warn: /^(?:lease_|stores_|wc_)/, not_yet: ["Sales per square foot, from store counts and area"],
  },
};
// Textiles, wind and consumer goods makers use the manufacturing pack with the working-capital cycle first: their failures (Alok, Sintex) were stock and dues.
const BY_INDUSTRY: [RegExp, Partial<Pack>][] = [
  [/textile/i, { title: "Textiles", lead: "A textile maker's risk is stock and dues: a slow cycle ties up cash that debt then has to fund.", metrics: [m("cash_conversion_cycle", "Days of cash tied up in stock and dues."), m("inventory_days", "Unsold yarn, fabric and garments."), m("net_debt_to_ebitda", "Years of earnings the debt would take to repay."), m("interest_cover", "Whether earnings meet interest.")] }],
  [/steel/i, { title: "Steel" }],
];

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

function latestOf(ws: Workspace, statements: FinancialStatement[]): { stmt: FinancialStatement; prior: FinancialStatement | null } | null {
  const own = statements.filter((s) => s.workspace_id === ws.id && s.period_type === "FY");
  const bases = new Set(own.map((s) => s.basis));
  const basis = bases.has(ws.comparison_basis) ? ws.comparison_basis : own[0]?.basis;
  const rows = own.filter((s) => s.basis === basis).sort((a, b) => a.period_end_date.localeCompare(b.period_end_date));
  if (!rows.length) return null;
  return { stmt: rows[rows.length - 1], prior: rows.length > 1 ? rows[rows.length - 2] : null };
}

function valueOf(id: SectorMetricId, stmt: FinancialStatement, prior: FinancialStatement | null, sector: string): number | null {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  if (id === "inventory_months") {
    const inv = n(stmt.inventory), rev = n(stmt.revenue_from_operations);
    return inv != null && rev != null && rev > 0 ? (inv / rev) * 12 : null;
  }
  if (id === "unbilled_to_revenue") {
    const u = n(stmt.unbilled_revenue), rev = n(stmt.revenue_from_operations);
    if (u != null && rev != null && rev > 0) return u / rev;
    // Read from the notes as a share of the same report's revenue (notes/epc.ts), when the statements carry no line for it.
    return n(parseNotes(stmt.annual_report_notes ?? null)?.sector?.contract_assets_share);
  }
  if (id === "crar" || id === "gnpa" || id === "nnpa") {
    const lender = parseNotes(stmt.annual_report_notes ?? null)?.credit?.lender;
    const v = lender?.[id]?.[0];
    return typeof v === "number" ? v / 100 : null;
  }
  return n(computeRatios(stmt, prior, sector)[id]);
}

export function buildSectorView(ws: Workspace, workspaces: Workspace[], statements: FinancialStatement[]): SectorView | null {
  const base = PACKS[ws.sector];
  if (!base) return null;
  const extra = BY_INDUSTRY.find(([re]) => re.test(ws.industry ?? ""))?.[1] ?? {};
  const pack: Pack = { ...base, ...extra } as Pack;
  const own = latestOf(ws, statements);
  const { peers, label } = peersOf(ws, workspaces);
  const peerLatest = peers.filter((p) => p.id !== ws.id).map((p) => ({ p, l: latestOf(p, statements) })).filter((x) => x.l);

  const metrics: SectorMetric[] = pack.metrics.map((d) => {
    const value = own ? valueOf(d.id, own.stmt, own.prior, ws.sector) : null;
    const vals = peerLatest.map((x) => valueOf(d.id, x.l!.stmt, x.l!.prior, x.p.sector)).filter((v): v is number => v != null);
    return { id: d.id, label: d.label, value, unit: d.unit, peer_median: median(vals), peer_count: vals.length, better: d.better, formula: d.formula, why: d.why };
  });

  const notes = own ? parseNotes([...statements].filter((s) => s.workspace_id === ws.id && s.annual_report_notes).sort((a, b) => b.period_end_date.localeCompare(a.period_end_date))[0]?.annual_report_notes ?? null) : null;
  const warnings = (notes?.findings ?? []).filter((f) => pack.warn.test(f.id)).map((f) => ({ id: f.id, severity: f.severity, title: f.title, page: f.page }));

  return { sector: ws.sector, title: pack.title, lead: pack.lead, period: own ? `${own.stmt.period_label}, ${own.stmt.basis}` : null, peers_label: label, metrics, warnings, not_yet: pack.not_yet };
}

/** A figure for display: days and months whole, multiples to two places, shares as per cent. */
export function formatMetric(v: number | null, unit: SectorMetric["unit"]): string {
  if (v == null) return "not read";
  if (unit === "%") return `${(v * 100).toFixed(1)}%`;
  if (unit === "x") return `${v.toFixed(2)}x`;
  if (unit === "months") return `${v.toFixed(1)} months`;
  return `${Math.round(v)} days`;
}
