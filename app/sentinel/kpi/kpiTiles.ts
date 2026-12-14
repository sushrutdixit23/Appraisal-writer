// Sentinel - KPI dashboard: the key-figure tiles. Moved out of page.tsx unchanged: the page works out the figures it
// already needs (its own row in the peer table, this year's and last year's statements, the benchmarks) and passes them
// in, and this returns the tiles in the order they are drawn.

import type { useDisplayUnit } from "../lib/displayUnit";
import { getBenchmark, type Benchmark } from "../lib/benchmark";
import { altmanZone, BENEISH_THRESHOLD, type piotroskiF } from "../lib/ratios";
import { makeDelta, type TileDelta } from "../lib/viz/delta";
import { bookValuePerShareRupees, epsRupees } from "../lib/valuation";
import { croreFactor } from "../lib/units";
import type { FinancialStatement, PeerRow, Workspace } from "../lib/types";
import { pct, num, days, ratioX, rupees, formatBenchmarkNote } from "./kpiShared";

export type KpiTile = { label: string; value: string; note: string | null; formula: string; delta: TileDelta | null; spark: number[] };

export type KpiTileInputs = {
  du: ReturnType<typeof useDisplayUnit>;
  selected: Workspace;
  selfRow: PeerRow | null;
  peerRows: PeerRow[];
  latestOwnStatement: FinancialStatement | null;
  priorOwnStatement: FinancialStatement | null;
  piotroskiNow: ReturnType<typeof piotroskiF>;
  vs: string | undefined;
  ratioNow: (id: string) => number | null;
  ratioPrev: (id: string) => number | null;
  series: (key: string, convert?: (v: number) => number) => number[];
  own: (v: number) => number;
  revenueBenchmark: Benchmark;
  ebitdaBenchmark: Benchmark;
  patBenchmark: Benchmark;
  yoyBenchmark: Benchmark;
  patAbsBenchmark: Benchmark;
  patYoyBenchmark: Benchmark;
  currentRatioBenchmark: Benchmark;
  debtEquityBenchmark: Benchmark;
  inventoryDaysBenchmark: Benchmark;
  receivableDaysBenchmark: Benchmark;
  payableDaysBenchmark: Benchmark;
  cccBenchmark: Benchmark;
};

export function buildKpiTiles(inputs: KpiTileInputs): KpiTile[] {
  const {
    du,
    selected,
    selfRow,
    peerRows,
    latestOwnStatement,
    priorOwnStatement,
    piotroskiNow,
    vs,
    ratioNow,
    ratioPrev,
    series,
    own,
    revenueBenchmark,
    ebitdaBenchmark,
    patBenchmark,
    yoyBenchmark,
    patAbsBenchmark,
    patYoyBenchmark,
    currentRatioBenchmark,
    debtEquityBenchmark,
    inventoryDaysBenchmark,
    receivableDaysBenchmark,
    payableDaysBenchmark,
    cccBenchmark,
  } = inputs;
  return [
    {
      label: `Revenue (latest FY, ${du.crossLabel})`,
      value: selfRow ? num(du.fromCrore(selfRow.revenue_cr)) : "-",
      note: formatBenchmarkNote(revenueBenchmark, "cr", du),
      formula: "As reported: Revenue from Operations",
      delta: makeDelta("amount", "higher", latestOwnStatement?.revenue_from_operations ?? null, priorOwnStatement?.revenue_from_operations ?? null, vs),
      spark: series("revenue_from_operations", own),
    },
    {
      label: "EBITDA margin",
      value: pct(ratioNow("ebitda_margin")),
      note: formatBenchmarkNote(ebitdaBenchmark, "pp", du),
      formula: "EBITDA / Revenue from Operations",
      delta: makeDelta("percent", "higher", ratioNow("ebitda_margin"), ratioPrev("ebitda_margin"), vs),
      spark: series("ebitda_margin"),
    },
    {
      label: "PAT margin",
      value: pct(ratioNow("pat_margin")),
      note: formatBenchmarkNote(patBenchmark, "pp", du),
      formula: "Profit After Tax / Revenue from Operations",
      delta: makeDelta("percent", "higher", ratioNow("pat_margin"), ratioPrev("pat_margin"), vs),
      spark: series("pat_margin"),
    },
    {
      label: "Revenue YoY",
      value: pct(ratioNow("yoy_revenue_growth")),
      note: formatBenchmarkNote(yoyBenchmark, "pp", du),
      formula: "(Current Revenue - Prior Revenue) / Prior Revenue",
      delta: null,
      spark: series("yoy_revenue_growth"),
    },
    {
      label: `PAT (latest FY, ${du.crossLabel})`,
      value: selfRow ? num(du.fromCrore(selfRow.pat_cr)) : "-",
      note: formatBenchmarkNote(patAbsBenchmark, "cr", du),
      formula: "As reported: Profit After Tax",
      delta: makeDelta("amount", "higher", latestOwnStatement?.profit_after_tax ?? null, priorOwnStatement?.profit_after_tax ?? null, vs),
      spark: series("profit_after_tax", own),
    },
    {
      label: "PAT YoY",
      value: pct(ratioNow("yoy_pat_growth")),
      note: formatBenchmarkNote(patYoyBenchmark, "pp", du),
      formula: "(Current PAT - Prior PAT) / |Prior PAT| - measured against the size of the prior figure, so a loss that narrows reads as growth",
      delta: null,
      spark: series("yoy_pat_growth"),
    },
    {
      label: "Current ratio",
      value: ratioX(ratioNow("current_ratio")),
      note: formatBenchmarkNote(currentRatioBenchmark, "x", du),
      formula: "Current Assets / Current Liabilities",
      delta: makeDelta("multiple", "higher", ratioNow("current_ratio"), ratioPrev("current_ratio"), vs),
      spark: series("current_ratio"),
    },
    {
      label: "Debt-to-equity",
      value: ratioX(ratioNow("debt_to_equity")),
      note: formatBenchmarkNote(debtEquityBenchmark, "x", du),
      formula: "Total Debt / Total Equity",
      delta: makeDelta("multiple", "lower", ratioNow("debt_to_equity"), ratioPrev("debt_to_equity"), vs),
      spark: series("debt_to_equity"),
    },
    {
      label: "Inventory days",
      value: days(ratioNow("inventory_days")),
      note: formatBenchmarkNote(inventoryDaysBenchmark, "d", du),
      formula: "(Inventory / Total Expenses) x 365 - Total Expenses used as a COGS proxy",
      delta: makeDelta("days", "lower", ratioNow("inventory_days"), ratioPrev("inventory_days"), vs),
      spark: series("inventory_days"),
    },
    {
      label: "Receivable days",
      value: days(ratioNow("receivable_days")),
      note: formatBenchmarkNote(receivableDaysBenchmark, "d", du),
      formula: "(Trade Receivables / Revenue from Operations) x 365",
      delta: makeDelta("days", "lower", ratioNow("receivable_days"), ratioPrev("receivable_days"), vs),
      spark: series("receivable_days"),
    },
    {
      label: "Payable days",
      value: days(ratioNow("payable_days")),
      note: formatBenchmarkNote(payableDaysBenchmark, "d", du),
      formula: "(Trade Payables / Total Expenses) x 365 - Total Expenses used as a COGS proxy",
      delta: makeDelta("days", "neutral", ratioNow("payable_days"), ratioPrev("payable_days"), vs),
      spark: series("payable_days"),
    },
    {
      label: "Cash conversion cycle",
      value: days(ratioNow("cash_conversion_cycle")),
      note: formatBenchmarkNote(cccBenchmark, "d", du),
      formula: "Inventory Days + Receivable Days - Payable Days",
      delta: makeDelta("days", "lower", ratioNow("cash_conversion_cycle"), ratioPrev("cash_conversion_cycle"), vs),
      spark: series("cash_conversion_cycle"),
    },
    {
      label: "ROE",
      value: pct(ratioNow("roe")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "roe"), "pp", du),
      formula: "PAT / average equity (opening and closing; closing only when there is no prior year). Full years only; blank when equity is zero or negative",
      delta: makeDelta("percent", "higher", ratioNow("roe"), ratioPrev("roe"), vs),
      spark: series("roe"),
    },
    {
      label: "ROCE",
      value: pct(ratioNow("roce")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "roce"), "pp", du),
      formula: "EBIT / average capital employed, where EBIT = profit before tax + finance costs and capital employed = total assets - current liabilities. Full years only",
      delta: makeDelta("percent", "higher", ratioNow("roce"), ratioPrev("roce"), vs),
      spark: series("roce"),
    },
    {
      label: "Interest cover",
      value: ratioX(ratioNow("interest_cover")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "interest_cover"), "x", du),
      formula: "EBIT / finance costs: how many times the year's interest was earned",
      delta: makeDelta("multiple", "higher", ratioNow("interest_cover"), ratioPrev("interest_cover"), vs),
      spark: series("interest_cover"),
    },
    {
      label: "Net debt / EBITDA",
      value: ratioX(ratioNow("net_debt_to_ebitda")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "net_debt_to_ebitda", "lower_is_better"), "x", du),
      formula: "(Total debt - cash and equivalents) / EBITDA. Negative means more cash than debt. Full years only",
      delta: makeDelta("multiple", "lower", ratioNow("net_debt_to_ebitda"), ratioPrev("net_debt_to_ebitda"), vs),
      spark: series("net_debt_to_ebitda"),
    },
    {
      label: "Cash from operations / PAT",
      value: ratioX(ratioNow("cfo_to_pat")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "cfo_to_pat"), "x", du),
      formula: "Cash from operations / PAT. Persistently below 1x means profit is not turning into cash",
      delta: makeDelta("multiple", "higher", ratioNow("cfo_to_pat"), ratioPrev("cfo_to_pat"), vs),
      spark: series("cfo_to_pat"),
    },
    {
      label: `Free cash flow (${du.crossLabel})`,
      value: ratioNow("fcf_cr") == null ? "-" : num(du.fromCrore(ratioNow("fcf_cr")!)),
      note: ratioNow("fcf_cr") == null ? "Needs cash from operations and capital expenditure for a full year" : null,
      formula: "Cash from operations - capital expenditure. Negative means the year's investment was not covered by operating cash. Full years only",
      delta: makeDelta("amount", "higher", ratioNow("fcf_cr"), ratioPrev("fcf_cr"), vs),
      spark: series("fcf_cr", (v) => du.fromCrore(v)),
    },
    {
      label: "Free cash flow margin",
      value: pct(ratioNow("fcf_margin")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "fcf_margin"), "pp", du),
      formula: "Free cash flow / revenue from operations",
      delta: makeDelta("percent", "higher", ratioNow("fcf_margin"), ratioPrev("fcf_margin"), vs),
      spark: series("fcf_margin"),
    },
    {
      label: "Free cash flow / PAT",
      value: ratioX(ratioNow("fcf_conversion")),
      note: null,
      formula: "Free cash flow / profit after tax: how much of the profit was left as free cash. Blank for a loss-making year",
      delta: makeDelta("multiple", "higher", ratioNow("fcf_conversion"), ratioPrev("fcf_conversion"), vs),
      spark: series("fcf_conversion"),
    },
    {
      label: "Capex intensity",
      value: pct(ratioNow("capex_intensity")),
      note: null,
      formula: "Capital expenditure / revenue from operations: how much of sales is reinvested in the asset base. Neither high nor low is good by itself; read it with growth and returns",
      delta: makeDelta("percent", "lower", ratioNow("capex_intensity"), ratioPrev("capex_intensity"), vs),
      spark: series("capex_intensity"),
    },
    {
      label: "Effective tax rate",
      value: pct(ratioNow("effective_tax_rate")),
      note: null,
      formula: "Tax expense / profit before tax. Blank for a loss or zero-profit year. A rate far from the statutory one is worth a question about deferred tax and one-off items",
      delta: makeDelta("percent", "lower", ratioNow("effective_tax_rate"), ratioPrev("effective_tax_rate"), vs),
      spark: series("effective_tax_rate"),
    },
    {
      label: "Asset turnover",
      value: ratioX(ratioNow("asset_turnover")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "asset_turnover"), "x", du),
      formula: "Revenue / average total assets (closing only when there is no prior year). Full years only",
      delta: makeDelta("multiple", "higher", ratioNow("asset_turnover"), ratioPrev("asset_turnover"), vs),
      spark: series("asset_turnover"),
    },
    {
      label: "Quick ratio",
      value: ratioX(ratioNow("quick_ratio")),
      note: null,
      formula: "(Current assets - inventory) / current liabilities: the short-term cushion without stock",
      delta: makeDelta("multiple", "higher", ratioNow("quick_ratio"), ratioPrev("quick_ratio"), vs),
      spark: series("quick_ratio"),
    },
    {
      label: "Cash ratio",
      value: ratioX(ratioNow("cash_ratio")),
      note: null,
      formula: "Cash and equivalents / current liabilities: the strictest short-term test",
      delta: makeDelta("multiple", "higher", ratioNow("cash_ratio"), ratioPrev("cash_ratio"), vs),
      spark: series("cash_ratio"),
    },
    {
      label: "EBIT margin",
      value: pct(ratioNow("ebit_margin")),
      note: null,
      formula: "(Profit before tax + finance costs) / revenue from operations, as reported (other income and exceptional items stay in)",
      delta: makeDelta("percent", "higher", ratioNow("ebit_margin"), ratioPrev("ebit_margin"), vs),
      spark: series("ebit_margin"),
    },
    {
      label: "Gross margin",
      value: pct(ratioNow("gross_margin")),
      note: null,
      formula: "(Revenue - cost of goods sold) / revenue. Only where the filing prints a cost-of-goods line; no proxy is used",
      delta: makeDelta("percent", "higher", ratioNow("gross_margin"), ratioPrev("gross_margin"), vs),
      spark: series("gross_margin"),
    },
    {
      label: "Net debt / equity",
      value: ratioX(ratioNow("net_debt_to_equity")),
      note: null,
      formula: "(Total debt - cash) / total equity. Negative means more cash than debt. Blank when equity is not positive",
      delta: makeDelta("multiple", "lower", ratioNow("net_debt_to_equity"), ratioPrev("net_debt_to_equity"), vs),
      spark: series("net_debt_to_equity"),
    },
    {
      label: "Debt / assets",
      value: pct(ratioNow("debt_to_assets")),
      note: null,
      formula: "Total debt / total assets: how much of the asset base is funded by borrowing",
      delta: makeDelta("percent", "lower", ratioNow("debt_to_assets"), ratioPrev("debt_to_assets"), vs),
      spark: series("debt_to_assets"),
    },
    {
      label: "Working capital / revenue",
      value: pct(ratioNow("working_capital_to_revenue")),
      note: null,
      formula: "(Current assets - current liabilities) / revenue. Negative means suppliers fund the business. Full years only; neither direction is good by itself",
      delta: makeDelta("percent", "lower", ratioNow("working_capital_to_revenue"), ratioPrev("working_capital_to_revenue"), vs),
      spark: series("working_capital_to_revenue"),
    },
    {
      label: "Altman Z\u2033",
      value: ratioNow("altman_z") == null ? "-" : ratioNow("altman_z")!.toFixed(2),
      note: ratioNow("altman_z") == null ? "Needs retained earnings, current assets and liabilities, total liabilities" : `${altmanZone(ratioNow("altman_z")!)} zone (above 2.6 safe, 1.1 to 2.6 grey, below 1.1 distress)`,
      formula: "6.56 x working capital/assets + 3.26 x retained earnings/assets + 6.72 x EBIT/assets + 1.05 x book equity/total liabilities. The version for non-manufacturers; a screen, not a verdict. Full years only",
      delta: makeDelta("multiple", "higher", ratioNow("altman_z"), ratioPrev("altman_z"), vs),
      spark: series("altman_z"),
    },
    {
      label: "Accruals ratio",
      value: pct(ratioNow("accrual_ratio")),
      note: ratioNow("accrual_ratio") == null ? "Needs profit after tax, cash from operations and total assets, for a full year" : ratioNow("accrual_ratio")! > 0 ? "Profit is ahead of operating cash; compare with earlier years and with peers" : "Operating cash is at or above profit",
      formula: "(Profit after tax - cash from operations) / average total assets. Sloan (1996) found profit that is not backed by cash persists less; the cash-flow form follows Hribar and Collins (2002). No published cutoff is applied, so read it against this company's own years and its peers. Not meaningful for a bank or NBFC. Full years only",
      delta: makeDelta("percent", "lower", ratioNow("accrual_ratio"), ratioPrev("accrual_ratio"), vs),
      spark: series("accrual_ratio"),
    },
    {
      label: "Beneish M score",
      value: ratioNow("beneish_m") == null ? "-" : ratioNow("beneish_m")!.toFixed(2),
      note: ratioNow("beneish_m") == null ? "Needs cost of goods sold and SG&A for this and last year, which many filings do not print" : ratioNow("beneish_m")! > BENEISH_THRESHOLD ? `Above ${BENEISH_THRESHOLD}: the pattern resembles earnings manipulators - look closer` : `Below ${BENEISH_THRESHOLD}: the pattern does not resemble manipulators`,
      formula: "Beneish's eight-variable model on receivables, gross margin, asset quality, sales growth, depreciation, SG&A, leverage and accruals, against last year. Leverage uses total liabilities / assets and accruals use (PAT - cash from operations) / assets. A screen, not a verdict",
      delta: makeDelta("multiple", "lower", ratioNow("beneish_m"), ratioPrev("beneish_m"), vs),
      spark: series("beneish_m"),
    },
    {
      label: "Piotroski F-Score",
      value: piotroskiNow == null ? "-" : `${piotroskiNow.score}/${piotroskiNow.maxScore}`,
      note:
        piotroskiNow == null
          ? "Needs this and last year's profit, assets, cash from operations, debt, current assets and liabilities, and revenue"
          : piotroskiNow.score >= Math.ceil(piotroskiNow.maxScore * 0.75)
            ? "Most signals point the right way"
            : piotroskiNow.score <= Math.floor(piotroskiNow.maxScore * 0.25)
              ? "Most signals point the wrong way"
              : "A mixed picture",
      formula:
        "One point each for: positive ROA, positive cash from operations, ROA up on the year, cash from operations above profit after tax, " +
        "leverage (debt / assets) down, current ratio up, no new shares issued, gross margin up, asset turnover up. The last two need cost of " +
        "goods sold and shares outstanding respectively; out of 9 when both are on file, fewer otherwise. A screen, not a verdict",
      delta: makeDelta("multiple", "higher", ratioNow("piotroski_f"), ratioPrev("piotroski_f"), vs),
      spark: series("piotroski_f"),
    },
    {
      label: `Market cap (${du.crossLabel})`,
      value: ratioNow("market_cap_cr") == null ? "-" : num(du.fromCrore(ratioNow("market_cap_cr")!)),
      note: selected.market_price == null ? "Needs a share price - set one on this project's Settings page" : `${selected.market_price_as_of ? `As of ${selected.market_price_as_of}` : "No date set"}; needs shares outstanding too`,
      formula: "Share price x shares outstanding. The price is your own entry (Settings), not a live feed",
      delta: makeDelta("amount", "higher", ratioNow("market_cap_cr"), ratioPrev("market_cap_cr"), vs),
      spark: series("market_cap_cr", (v) => du.fromCrore(v)),
    },
    {
      label: `Enterprise value (${du.crossLabel})`,
      value: ratioNow("ev_cr") == null ? "-" : num(du.fromCrore(ratioNow("ev_cr")!)),
      formula: "Market cap + total debt - cash and equivalents",
      note: null,
      delta: makeDelta("amount", "higher", ratioNow("ev_cr"), ratioPrev("ev_cr"), vs),
      spark: series("ev_cr", (v) => du.fromCrore(v)),
    },
    {
      label: "P/E",
      value: ratioX(ratioNow("pe_ratio")),
      formula: "Market cap / profit after tax. Blank for a loss-making year - a negative P/E is not a meaningful multiple",
      note: null,
      delta: makeDelta("multiple", "lower", ratioNow("pe_ratio"), ratioPrev("pe_ratio"), vs),
      spark: series("pe_ratio"),
    },
    {
      label: "EV/EBITDA",
      value: ratioX(ratioNow("ev_ebitda")),
      formula: "Enterprise value / EBITDA",
      note: null,
      delta: makeDelta("multiple", "lower", ratioNow("ev_ebitda"), ratioPrev("ev_ebitda"), vs),
      spark: series("ev_ebitda"),
    },
    {
      label: "EV/Sales",
      value: ratioX(ratioNow("ev_sales")),
      formula: "Enterprise value / Revenue from operations",
      note: null,
      delta: makeDelta("multiple", "lower", ratioNow("ev_sales"), ratioPrev("ev_sales"), vs),
      spark: series("ev_sales"),
    },
    {
      label: "Price / book",
      value: ratioX(ratioNow("pb_ratio")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "pb_ratio", "lower_is_better"), "x", du),
      formula: "Market cap / total equity. Blank for zero or negative equity. Uses today's price, so past years are not shown against it",
      delta: null,
      spark: [],
    },
    {
      label: "Free cash flow yield",
      value: pct(ratioNow("fcf_yield")),
      note: formatBenchmarkNote(getBenchmark(peerRows, selected.id, "fcf_yield"), "pp", du),
      formula: "Free cash flow / market cap: the cash return at today's price. Negative when free cash flow is negative",
      delta: null,
      spark: [],
    },
    {
      label: "Earnings per share",
      value: rupees(ratioNow("eps")),
      note: ratioNow("eps") == null ? "Needs shares outstanding (on the statement). Dividend per share, and so dividend yield, is not held in Sentinel" : "Profit after tax / shares outstanding. Dividend per share, and so dividend yield, is not held in Sentinel",
      formula: "Profit after tax / shares outstanding, in rupees",
      delta: makeDelta("amount", "higher", ratioNow("eps"), latestOwnStatement && priorOwnStatement ? epsRupees(priorOwnStatement, croreFactor(selected.currency_unit)) : null, vs),
      spark: series("eps"),
    },
    {
      label: "Book value per share",
      value: rupees(ratioNow("bvps")),
      note: null,
      formula: "Total equity / shares outstanding, in rupees. Blank for zero or negative equity",
      delta: makeDelta("amount", "higher", ratioNow("bvps"), priorOwnStatement ? bookValuePerShareRupees(priorOwnStatement, croreFactor(selected.currency_unit)) : null, vs),
      spark: series("bvps"),
    },
  ];
}
