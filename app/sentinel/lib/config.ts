// Sentinel — sector configuration, keyed by sector string instead of a
// hardcoded single sector. COMPANY_CONFIG is gone entirely: which
// companies exist, their comparison basis, and which sector they belong
// to now live in the sentinel_workspaces table, not in code. Adding a
// new company is a database row now, not a code change. Adding a new
// SECTOR still needs an entry here (thresholds and narrative framing
// are genuinely sector-specific judgment calls, not data).

import type { FinancialStatement } from "./types";
import {
  accrualRatio,
  altmanZ,
  assetTurnover,
  cashRatio,
  debtToAssets,
  ebitMargin,
  grossMargin,
  netDebtToEquity,
  quickRatio,
  workingCapitalToRevenue,
  beneishM,
  capexIntensity,
  cashConversionToEbitda,
  cashConversionToPat,
  effectiveTaxRate,
  fcfConversion,
  fcfMargin,
  interestCover,
  netDebtToEbitda,
  piotroskiF,
  returnOnCapitalEmployed,
  returnOnEquity,
} from "./ratios";

export type RatioDef = {
  id: string;
  compute: (
    stmt: FinancialStatement,
    prior: FinancialStatement | null
  ) => number | null;
};

function safeDiv(num: number | null, den: number | null): number | null {
  if (num == null || den == null || den === 0) return null;
  return num / den;
}

/** Days in the period the flows (revenue, expenses) cover. A balance-sheet
 * balance divided by a quarter of flows has to be scaled to a quarter, not
 * a year, or every days ratio on a quarterly statement comes out four times
 * too large. */
export function periodDays(stmt: Pick<FinancialStatement, "period_type">): number {
  return stmt.period_type === "FY" ? 365 : 365 / 4;
}

// Days-outstanding ratio (inventory/receivable/payable days): balance /
// flow * days in the period. Same null-safety as safeDiv, with the day
// count folded in so no call site has to remember it.
function safeDays(num: number | null, den: number | null, days: number): number | null {
  const ratio = safeDiv(num, den);
  return ratio == null ? null : ratio * days;
}

/** Growth against the size of the prior figure, so the sign always means
 * what it says: a loss that narrows from -100 to -50 is +50%, a loss that
 * widens to -200 is -100%. Dividing by the signed prior figure (the old
 * formula) reversed both. A zero prior year has no growth rate. */
function growth(current: number, prior: number): number | null {
  if (prior === 0) return null;
  return (current - prior) / Math.abs(prior);
}

export type SectorConfig = {
  sector_id: string;
  display_name: string;
  anomaly_thresholds: {
    peer_relative_zscore: number;
    yoy_swing_pct: number;
    exceptional_item_pct_of_pbt: number;
    current_ratio_min: number;
    debt_equity_max: number;
    inventory_days_max: number;
    receivable_days_max: number;
    /** Return on capital employed below which capital allocation is a concern. A starting assumption (about a
     * cost of capital), not calibrated against filings. */
    roce_min: number;
    /** Percentage points: unbilled revenue's own YoY growth rate, less revenue's YoY growth rate. A real,
     * specific revenue-recognition red flag when unbilled revenue is growing much faster than the revenue it
     * is meant to turn into - work recognised well ahead of being billed. Needs unbilled_revenue on file for
     * both years, which most filings do not print as its own line. */
    unbilled_revenue_growth_gap_pct: number;
  };
  narrative_context: string;
  derived_ratios: RatioDef[];
};

const DERIVED_RATIOS: RatioDef[] = [
  {
    id: "ebitda_margin",
    compute: (s) => safeDiv(s.ebitda, s.revenue_from_operations),
  },
  {
    id: "pat_margin",
    compute: (s) => safeDiv(s.profit_after_tax, s.revenue_from_operations),
  },
  {
    id: "yoy_revenue_growth",
    compute: (s, p) =>
      p == null ? null : growth(s.revenue_from_operations, p.revenue_from_operations),
  },
  {
    id: "yoy_pat_growth",
    compute: (s, p) => (p == null ? null : growth(s.profit_after_tax, p.profit_after_tax)),
  },
  {
    // Size of the exceptional item against pre-exceptional PBT. Entered as
    // an expense/loss when positive and a gain when negative, so a large
    // exceptional GAIN is measured too (it flatters PAT just as a loss
    // depresses it). Pre-exceptional PBT of zero has no ratio.
    id: "exceptional_item_pct_of_pbt",
    compute: (s) => {
      if (s.exceptional_items == null) return null;
      const preExceptional = s.profit_before_tax + s.exceptional_items;
      if (preExceptional === 0) return null;
      return Math.abs(s.exceptional_items) / Math.abs(preExceptional);
    },
  },
  // Balance Sheet ratios — resolve to null (not zero) until a company's
  // statement actually carries current_assets/current_liabilities/etc.
  // Every detector reading these already treats null as "skip, don't
  // flag" (see anomaly.ts), so these are inert no-ops for any company
  // that hasn't supplied Balance Sheet data yet.
  {
    id: "current_ratio",
    compute: (s) => safeDiv(s.current_assets, s.current_liabilities),
  },
  {
    // Not meaningful once equity is zero or negative: dividing by it gives
    // a negative "ratio" that reads as the safest balance sheet in the
    // peer set. Negative equity is reported separately (anomaly.ts flags
    // it, health.ts grades it Critical).
    id: "debt_to_equity",
    compute: (s) =>
      s.total_equity != null && s.total_equity > 0 ? safeDiv(s.total_debt, s.total_equity) : null,
  },
  {
    id: "inventory_days",
    // total_expenses used as the COGS proxy - the schema doesn't carry
    // a separate COGS line today. Noted as an approximation, not exact.
    compute: (s) => safeDays(s.inventory, s.total_expenses, periodDays(s)),
  },
  {
    id: "receivable_days",
    compute: (s) => safeDays(s.trade_receivables, s.revenue_from_operations, periodDays(s)),
  },
  {
    id: "payable_days",
    compute: (s) => safeDays(s.trade_payables, s.total_expenses, periodDays(s)),
  },
  {
    id: "cash_conversion_cycle",
    // Inventory days + receivable days - payable days, using the exact
    // same three formulas already defined above rather than
    // recomputing them a different way. Null if any of the three
    // inputs is missing - same null-safe convention as the rest of
    // this file.
    compute: (s) => {
      const days = periodDays(s);
      const inv = safeDays(s.inventory, s.total_expenses, days);
      const rec = safeDays(s.trade_receivables, s.revenue_from_operations, days);
      const pay = safeDays(s.trade_payables, s.total_expenses, days);
      if (inv == null || rec == null || pay == null) return null;
      return inv + rec - pay;
    },
  },
  // Returns, coverage and cash conversion: definitions and null rules in ratios.ts.
  { id: "roe", compute: (s, p) => returnOnEquity(s, p) },
  { id: "roce", compute: (s, p) => returnOnCapitalEmployed(s, p) },
  { id: "interest_cover", compute: (s) => interestCover(s) },
  { id: "net_debt_to_ebitda", compute: (s) => netDebtToEbitda(s) },
  { id: "cfo_to_ebitda", compute: (s) => cashConversionToEbitda(s) },
  { id: "cfo_to_pat", compute: (s) => cashConversionToPat(s) },
  { id: "fcf_margin", compute: (s) => fcfMargin(s) },
  { id: "fcf_conversion", compute: (s) => fcfConversion(s) },
  { id: "capex_intensity", compute: (s) => capexIntensity(s) },
  { id: "effective_tax_rate", compute: (s) => effectiveTaxRate(s) },
  { id: "asset_turnover", compute: (s, p) => assetTurnover(s, p) },
  { id: "quick_ratio", compute: (s) => quickRatio(s) },
  { id: "cash_ratio", compute: (s) => cashRatio(s) },
  { id: "ebit_margin", compute: (s) => ebitMargin(s) },
  { id: "gross_margin", compute: (s) => grossMargin(s) },
  { id: "net_debt_to_equity", compute: (s) => netDebtToEquity(s) },
  { id: "debt_to_assets", compute: (s) => debtToAssets(s) },
  { id: "working_capital_to_revenue", compute: (s) => workingCapitalToRevenue(s) },
  { id: "altman_z", compute: (s) => altmanZ(s)?.score ?? null },
  { id: "accrual_ratio", compute: (s, p) => accrualRatio(s, p) },
  { id: "beneish_m", compute: (s, p) => beneishM(s, p)?.score ?? null },
  { id: "piotroski_f", compute: (s, p) => piotroskiF(s, p)?.score ?? null },
];

export const SECTOR_CONFIGS: Record<string, SectorConfig> = {
  tyre: {
    sector_id: "tyre",
    display_name: "Tyre Manufacturing",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 15.0,
      exceptional_item_pct_of_pbt: 20.0,
      // Starting assumptions, not calibrated against real tyre-sector
      // filings yet - revisit once real Balance Sheet data comes in
      // through New Project/Add Period for actual peer companies.
      current_ratio_min: 1.0,
      debt_equity_max: 2.0,
      inventory_days_max: 60,
      receivable_days_max: 60,
      roce_min: 0.1,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "Tyre manufacturers are exposed to natural rubber and crude-derivative " +
      "input cost cycles, which can swing margins independent of demand. " +
      "Distinguish margin moves driven by realization/mix from those driven " +
      "by raw material cost pass-through lag. Segment mix (replacement vs. " +
      "OEM vs. export) and standalone-vs-consolidated basis differences are " +
      "common sources of apparent-but-not-real anomalies in this sector.",
    derived_ratios: DERIVED_RATIOS,
  },
  technology: {
    sector_id: "technology",
    display_name: "Technology (IT services and software)",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 20.0,
      exceptional_item_pct_of_pbt: 20.0,
      // Asset-light: little inventory and little debt, so the balance-sheet lines are tighter than
      // general, and receivables run longer than FMCG because services are billed in arrears.
      // Starting assumptions, not calibrated against real filings.
      current_ratio_min: 1.5,
      debt_equity_max: 0.5,
      inventory_days_max: 15,
      // Receivables here are billed PLUS unbilled revenue (how TCS, Wipro, HCLTech and Tech Mahindra print them; Infosys
      // prints unbilled separately and is added in). On that basis the large IT-services names ran about 87-108 days in
      // FY26 (TCS 94, Infosys 108 standalone), so a ceiling of 90 flagged ordinary companies; 105 sits above the group.
      // A billed-only measure would run about 30 days lower and need a ceiling nearer 75.
      receivable_days_max: 105,
      roce_min: 0.2,
      // Tighter than the other sectors: unbilled revenue is a routine, named line for IT services (work
      // done, not yet invoiced against a milestone), so a real gap here is the most diagnostic in this sector.
      unbilled_revenue_growth_gap_pct: 15.0,
    },
    narrative_context:
      "Technology companies (IT services, software, platforms) are asset-light and people-heavy: " +
      "employee cost is the main expense, so margins move with utilisation, attrition, wage " +
      "increases and the pyramid, not with raw materials. Many report most revenue in foreign " +
      "currency, so rupee moves change reported revenue and margin without any change in the " +
      "business; separate constant-currency growth from reported growth where the filing allows. " +
      "Acquisitions drive step changes in revenue, goodwill and amortisation; share-based pay " +
      "and capitalised development cost can flatter or depress profit. Do not assume a " +
      "manufacturing-style working-capital story: inventory is small or absent and receivable " +
      "days reflect billing terms and unbilled revenue. Reason from the numbers given, and say " +
      "when an explanation (attrition, deal ramp, currency) is not evidenced in this company's own data.",
    derived_ratios: DERIVED_RATIOS,
  },
  fmcg: {
    sector_id: "fmcg",
    display_name: "FMCG / Consumer Staples",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 12.0,
      exceptional_item_pct_of_pbt: 20.0,
      current_ratio_min: 1.0,
      debt_equity_max: 1.0,
      inventory_days_max: 60,
      receivable_days_max: 30,
      roce_min: 0.15,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "FMCG companies are exposed to commodity input cost cycles (milk, wheat, " +
      "sugar, edible oils) that can move margins independent of volume growth. " +
      "Distinguish price-led growth from volume-led growth, and watch for " +
      "seasonal demand patterns. Strong distribution/brand moats mean revenue " +
      "swings are more often company-specific than sector-wide - be cautious " +
      "about attributing a single company's move to a sector effect without " +
      "peer confirmation. Starting thresholds below are unvalidated assumptions, " +
      "not calibrated against real FMCG filings yet.",
    derived_ratios: DERIVED_RATIOS,
  },
  retail: {
    sector_id: "retail",
    display_name: "Retail",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 15.0,
      exceptional_item_pct_of_pbt: 20.0,
      current_ratio_min: 1.0,
      debt_equity_max: 1.5,
      inventory_days_max: 90,
      receivable_days_max: 15,
      roce_min: 0.12,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "Retailers carry store leases (Ind AS 116) that are debt in all but name, " +
      "so judge leverage and EBITDA after lease payments. Watch inventory and " +
      "payables days together: stock that builds while suppliers are paid later " +
      "is the usual path to distress, as is a large refinancing need against " +
      "thin cash. Starting thresholds are unvalidated assumptions, not " +
      "calibrated against real filings yet.",
    derived_ratios: DERIVED_RATIOS,
  },
  realestate: {
    sector_id: "realestate",
    display_name: "Real Estate",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 25.0,
      exceptional_item_pct_of_pbt: 20.0,
      current_ratio_min: 1.2,
      debt_equity_max: 1.5,
      inventory_days_max: 1460,
      receivable_days_max: 90,
      roce_min: 0.08,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "Developers hold most assets as land and unsold or unfinished units. " +
      "Revenue is lumpy under project completion accounting, so judge stock " +
      "against sales, customer advances (a fall signals weak bookings) and " +
      "interest capitalised into inventory rather than single-year margins. " +
      "Starting thresholds are unvalidated assumptions, not calibrated against " +
      "real filings yet.",
    derived_ratios: DERIVED_RATIOS,
  },
  epc: {
    sector_id: "epc",
    display_name: "Infrastructure / EPC",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 20.0,
      exceptional_item_pct_of_pbt: 20.0,
      current_ratio_min: 1.1,
      debt_equity_max: 1.5,
      inventory_days_max: 60,
      receivable_days_max: 120,
      roce_min: 0.1,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "Contractors book revenue ahead of billing and collection. Weigh contract " +
      "assets, claims and arbitration awards, retention money and bank " +
      "guarantees against equity; these, not reported profit, decide whether " +
      "the cash ever arrives. Starting thresholds are unvalidated assumptions, " +
      "not calibrated against real filings yet.",
    derived_ratios: DERIVED_RATIOS,
  },
  nbfc: {
    sector_id: "nbfc",
    display_name: "NBFC / Lender",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 20.0,
      exceptional_item_pct_of_pbt: 20.0,
      // Borrower-style liquidity and working-capital limits do not apply to a lender, so these are set where they can never fire.
      current_ratio_min: 0,
      debt_equity_max: 6.0,
      inventory_days_max: 9999,
      receivable_days_max: 9999,
      roce_min: 0.02,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "For lenders, borrower-style ratios (current ratio, inventory or " +
      "receivable days, ROCE) do not apply. Read capital adequacy, gross and " +
      "net NPA (Stage 3), provision cover and the asset-liability maturity gap, " +
      "and how much funding is short-term commercial paper. Starting thresholds " +
      "are unvalidated assumptions, not calibrated against real filings yet.",
    derived_ratios: DERIVED_RATIOS,
  },
  manufacturing: {
    sector_id: "manufacturing",
    display_name: "Manufacturing / Capital Goods",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 20.0,
      exceptional_item_pct_of_pbt: 20.0,
      current_ratio_min: 1.1,
      debt_equity_max: 1.5,
      inventory_days_max: 120,
      receivable_days_max: 90,
      roce_min: 0.1,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "Capital-heavy manufacturers fail on projects that never finish. Track " +
      "capital work in progress against the plant base, its ageing, and " +
      "interest capitalised into it, alongside commodity-driven swings in " +
      "material costs. Starting thresholds are unvalidated assumptions, not " +
      "calibrated against real filings yet.",
    derived_ratios: DERIVED_RATIOS,
  },
  power: {
    sector_id: "power",
    display_name: "Power",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 20.0,
      exceptional_item_pct_of_pbt: 20.0,
      current_ratio_min: 1.0,
      debt_equity_max: 3.0,
      inventory_days_max: 30,
      receivable_days_max: 120,
      roce_min: 0.08,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "Generators and distributors depend on state distribution companies that " +
      "often pay late. Look past reported profit to receivable days, late " +
      "payment surcharge booked but not collected, and regulatory assets " +
      "awaiting tariff approval. Starting thresholds are unvalidated " +
      "assumptions, not calibrated against real filings yet.",
    derived_ratios: DERIVED_RATIOS,
  },
  pharma: {
    sector_id: "pharma",
    display_name: "Pharmaceuticals",
    anomaly_thresholds: {
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 15.0,
      exceptional_item_pct_of_pbt: 20.0,
      current_ratio_min: 1.2,
      debt_equity_max: 1.0,
      inventory_days_max: 150,
      receivable_days_max: 120,
      roce_min: 0.12,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "US-focused generic makers carry regulatory risk: a US FDA warning letter " +
      "or import alert can stop a plant's US sales for years. Also watch " +
      "development spending capitalised as intangibles, which can hide pipeline " +
      "failures. Starting thresholds are unvalidated assumptions, not " +
      "calibrated against real filings yet.",
    derived_ratios: DERIVED_RATIOS,
  },
  general: {
    sector_id: "general",
    display_name: "General / Other",
    anomaly_thresholds: {
      // Wider swing threshold than tyre's 15% - without sector-specific
      // tuning, a narrower band would false-positive on normal variation
      // for a business type we haven't calibrated against.
      peer_relative_zscore: 2.0,
      yoy_swing_pct: 20.0,
      exceptional_item_pct_of_pbt: 20.0,
      current_ratio_min: 1.0,
      debt_equity_max: 2.5,
      inventory_days_max: 75,
      receivable_days_max: 75,
      roce_min: 0.1,
      unbilled_revenue_growth_gap_pct: 30.0,
    },
    narrative_context:
      "No sector-specific tuning has been applied for this company's industry " +
      "yet. Do not assume a specific cost cycle, seasonality, or margin driver " +
      "that hasn't been evidenced in this company's own data across the periods " +
      "available - reason from the numbers given, not from sector priors.",
    derived_ratios: DERIVED_RATIOS,
  },
};

export function getSectorConfig(sector: string): SectorConfig {
  const cfg = SECTOR_CONFIGS[sector];
  if (!cfg) {
    throw new Error(
      `No sector config for "${sector}" yet \u2014 add one to SECTOR_CONFIGS in config.ts ` +
        `before creating a workspace with this sector.`
    );
  }
  return cfg;
}

/** The sector's own name for display ("NBFC / Lender", not "nbfc"), or the code itself for a sector this build does not know (an old row). */
export function sectorLabel(sector: string): string {
  try {
    return getSectorConfig(sector).display_name;
  } catch {
    return sector;
  }
}
