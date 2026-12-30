// Sentinel autofill - which printed line is which field. Indian financial statements (Ind AS / Schedule III)
// use a small, stable vocabulary, so a rule table does the job deterministically and, unlike a model, gives
// the same answer every time and can say exactly which line it used.
//
// The traps this has to get right (each has a test):
//   "Profit before tax"                        vs  "Profit before exceptional items and tax"
//   "Profit for the year"                      vs  "Profit attributable to owners of the company"
//   "Revenue from operations"                  vs  "Other income" and the sub-lines that explain it
//   "Total equity"                             vs  "Total equity and liabilities" (which equals total assets)
//   "Net cash generated from operating activities" vs "Cash generated from operations" (before tax)
//   "Borrowings", printed once as non-current and once as current, which together are total debt

import type { NumericField } from "../fields";

export type StatementKind = "pl" | "bs" | "cf";

/** Lines that are read for a cross-check or summed into a field, but are not fields themselves. */
export type HelperKey =
  | "share_capital"
  | "other_equity"
  | "pre_exceptional_pbt"
  | "post_exceptional_pbt"
  | "total_non_current_liabilities"
  | "total_equity_and_liabilities"
  | "borrowings"
  | "payables_micro"
  | "payables_other"
  | "tax_current"
  | "tax_deferred"
  | "tax_mat_credit"
  | "tax_mat_reversal"
  | "tax_earlier_years"
  | "debt_securities"
  | "lender_deposits"
  | "subordinated_liabilities"
  | "income_extra_revenue"
  | "income_extra_other"
  | "share_of_jv"
  | "bs_non_controlling"
  | "pbt_discontinued"
  | "below_pbt_other";

export type Target = NumericField | HelperKey;

type Rule = {
  target: Target;
  /** Restrict to one statement; null applies anywhere (spreadsheets often have no statement headings). */
  statement: StatementKind | null;
  pattern: RegExp;
  /** Higher wins when several lines could be the same field. */
  weight: number;
  /** Add every matching line together instead of choosing one (borrowings are printed twice). */
  sum?: boolean;
};

/** Lower-case, drop qualifiers in brackets, "/", numbering and punctuation, so "Profit/(loss) before tax (A)"
 * and "profit before tax" compare equal. */
export function normaliseLabel(raw: string): string {
  let s = raw.toLowerCase();
  // Line enumerators printed in front of a label: "IV. Total expenses", "(a) Cash", "1) Revenue".
  s = s.replace(/^\s*(?:\(?(?:[ivx]{1,4}|[a-f]|\d{1,2})\)|(?:[ivx]{1,4}|[a-f]|\d{1,2})\.)\s+/, "");
  s = s.replace(/\u2019|\u2018|`/g, "'");
  // A ligature split by the text extraction: "Profi t", "Benefi ts", "infl ows".
  s = s.replace(/([a-z])(fi|fl) (?=[a-z])/g, "$1$2");
  s = s.replace(/\([^)]*\)/g, " "); // (loss), (net), (refer note 35), (A)
  s = s.replace(/(?:\s+\d{1,2}\.\d{1,2},?)+\s*$/, " "); // trailing dotted note references: "expenses 2.1, 2.3"
  s = s.replace(/\bnote\s*(no\.?)?\s*\d+[a-z]?\b/g, " ");
  s = s.replace(/&/g, " and ");
  s = s.replace(/amortization/g, "amortisation");
  s = s.replace(/[^a-z0-9 ]+/g, " ");
  return s.replace(/\s+/g, " ").trim();
}

const R = (target: Target, statement: StatementKind | null, pattern: RegExp, weight: number, sum = false): Rule => ({ target, statement, pattern, weight, sum });

export const RULES: Rule[] = [
  // ---- profit and loss -------------------------------------------------------------------------
  R("cost_of_goods_sold", "pl", /^(cost of goods sold|cost of sales|cost of revenue|cost of services)$/, 4),
  R("sga_expense", "pl", /^(selling general and administrative expenses?|selling and distribution expenses|sg and a expenses?)$/, 4),
  R("revenue_from_operations", "pl", /^(total|net) revenue from operations$/, 5), // "Net Revenue from Operations" (Videocon): after excise duty
  R("revenue_from_operations", "pl", /^revenue from operations?$/, 4),
  R("revenue_from_operations", "pl", /^(total )?income from operations$/, 4),
  R("revenue_from_operations", "pl", /^(net )?sales( and other operating income)?$/, 3),
  R("revenue_from_operations", "pl", /^(total )?revenue$/, 2),
  R("other_income", "pl", /^other income$/, 4),
  R("other_income", "pl", /^other income,? net$/, 4), // "Other income, net" (Infosys)
  R("total_income", "pl", /^total income$/, 5),
  R("total_income", "pl", /^total revenue$/, 3),
  R("total_expenses", "pl", /^total expenses$/, 5),
  R("total_expenses", "pl", /^total expenditure$/, 3),
  R("finance_costs", "pl", /^finance costs?$/, 4),
  R("finance_costs", "pl", /^(interest and finance (charges|costs)|finance charges|interest expense|interest and other finance costs)$/, 3),
  R("depreciation_amortisation", "pl", /^depreciation and amortisation( expenses?)?$/, 4),
  R("depreciation_amortisation", "pl", /^depreciation amortisation and impairment( expenses?)?$/, 3),
  R("depreciation_amortisation", "pl", /^depreciation amortisation impairment and obsolescence$/, 3), // L&T FY2015-16
  R("depreciation_amortisation", "pl", /^depreciation( expenses?)?$/, 2),
  R("exceptional_items", "pl", /^exceptional (items?|gains?|losses?|income|expenses?)( net)?$/, 4),
  // Before Ind AS, a gain or loss outside the ordinary activities was an "extraordinary item" (Videocon FY2016-17: 27,921.64 million). Read as the
  // exceptional line only when the statement has no exceptional line of its own, and its sign is settled by the profit lines like any other.
  R("exceptional_items", "pl", /^extraordinary items?( refer)?$/, 2),
  R("pre_exceptional_pbt", "pl", /^(profit|loss)( loss)? before exceptional items?( and (share of .+ and )?tax)?$/, 4),
  // "Profit before exceptional item, share of profit of equity accounted investees and tax" (Coffee Day); "Profit before tax and exceptional item" (DHFL).
  R("pre_exceptional_pbt", "pl", /^(profit|loss)( loss)? before exceptional items? share of .+ and tax$|^(profit|loss)( loss)? before tax and exceptional items?$/, 4),
  // "Profit / (Loss) before exceptional and extraordinary items & Tax" (Monnet, L&T); "Profit/(Loss) Before Extraordinary Item and Tax" (Videocon), lower,
  // so that where both are printed (L&T) the line before the exceptional items is the one used.
  R("pre_exceptional_pbt", "pl", /^(profit|loss)( loss)? before exceptional and extraordinary items? and tax$/, 4),
  R("pre_exceptional_pbt", "pl", /^(profit|loss)( loss)? before extraordinary items? and tax$/, 2),
  // The line after exceptional items when the share of associates comes between them and profit before tax (HCC, Coffee Day): the sign of exceptional
  // items is settled against this line, not against profit before tax, which has the associates' share in it.
  R("post_exceptional_pbt", "pl", /^(profit|loss)( loss)? before share of .*(associates?|joint ventures?|investees?).* and tax$/, 3),
  R("profit_before_tax", "pl", /^profit before tax$/, 5),
  R("profit_before_tax", "pl", /^(loss|profit) before tax$/, 4),
  // Before Ind AS, a consolidated statement takes tax before the share of associates and minority interest: "Loss before tax, share of profits of associates and minority interest".
  R("profit_before_tax", "pl", /^(profit|loss) before tax (and )?share of (profits?|loss(es)?|profit or loss) of associates( and minority interests?)?$/, 3),
  R("profit_before_tax", "pl", /^(profit|loss) before tax prior period (items|expenses) (and )?share of (profits?|loss(es)?|profit or loss) of associates( and minority interests?)?$/, 2),
  R("profit_before_tax", "pl", /^profit after exception(al|s)? items and (before )?tax$/, 3), // "Profit/(loss) after exceptions items and tax (V-VI)" (KPI Green): before tax, by its place
  R("profit_before_tax", "pl", /^profit before (income )?tax( from continuing operations)?$/, 3),
  R("profit_before_tax", "pl", /^total profit before tax$/, 5), // Srei: continuing and discontinued operations, added up
  R("tax_expense", "pl", /^total tax expenses?$/, 5),
  R("tax_expense", "pl", /^(income )?tax expenses?$/, 4),
  R("tax_expense", "pl", /^provision for (income )?tax(ation)?$/, 3),
  // Printed as a "Tax expense:" heading with no figures, then "Current tax" and "Deferred tax" lines (Infosys). Read as helpers and added
  // together only when no total line exists (derive.ts), so a printed total is never double counted.
  R("tax_current", "pl", /^current tax$/, 3),
  R("tax_deferred", "pl", /^deferred tax( charge| credit| charge credit| expense| benefit)?$/, 3),
  // The other lines of a tax block that has no total line: MAT credit taken and reversed, and tax of earlier years. Left out, the sum of current and
  // deferred tax is not the tax charged (JSW Steel FY2015-16 standalone: current 6.71, MAT credit (6.71), MAT credit reversed 115.44, deferred (1,683.69); tax (1,568.25)).
  R("tax_mat_credit", "pl", /^(less )?mat credit( entitlement)?( availed| recognised| recognized)?$|^(less )?minimum alternate tax credit( entitlement)?$/, 3),
  R("tax_mat_reversal", "pl", /^reversal of mat credit( entitlement)?$|^mat credit( entitlement)? (utilised|utilized|reversed|written off)$/, 3),
  R("tax_earlier_years", "pl", /^((income )?tax(es)?|provision for (income )?tax(es)?|(adjustments? of|adjustments? to) tax(es)?|tax adjustments?) ?(in respect of|related to|relating to|pertaining to|for|of)? (an )?(earlier|prior|previous) (years?|periods?)$|^(short |excess )*provisions? (of|for) (income )?tax(es)? (of|for|in respect of|relating to) (earlier|prior|previous) (years?|periods?)$|^earlier years? tax( adjustments?)?$/, 3),
  // Group statements. "Share of profit from equity accounted investees (net of income tax)" (Coffee Day), "Share of loss of associates and joint ventures"
  // (HCC), "Add: Share in Profit of Associates" (Videocon), "SHARE OF (LOSSES) / PROFIT FROM ASSOCIATES (NET)" (JSW Steel). The sign is settled against
  // the profit lines in derive.ts.
  R("share_of_associates", "pl", /^(add |less )?share (of|in) (net )?(profits?|loss(es)?|profit loss|loss profit|results?) (of|from|in) (its |an )?(associates?( companies)?|joint ventures?( companies)?|equity accounted investees?)( and (associates?|joint ventures?))?( net)?( for the (year|period))?$/, 3),
  // A joint ventures' share printed on a line of its own (IL&FS Transportation FY2017-18: associates (1.94), then joint ventures 67.83). Read as a
  // helper and added to the associates' share in derive.ts; a statement that prints only a joint ventures' line has it used alone.
  R("share_of_jv", "pl", /^(add |less )?share (of|in) (net )?(profits?|loss(es)?|profit loss|loss profit|results?) (of|from|in) (its |a )?joint ventures?( companies)?( net)?( for the (year|period))?$/, 4),
  // Income printed between other income and total income on a line of its own: "Finance income" (Cigniti), "Premium from Insurance Business" and
  // "Other Operating Income from Insurance Business" (DHFL FY2016-17 consolidated). Added only where the printed total income proves it (derive.ts).
  R("income_extra_revenue", "pl", /^(premium|other operating (income|revenue))( income)?( from (the )?insurance business| from insurance)?$/, 2, true),
  R("income_extra_other", "pl", /^(finance|investment|treasury) income$/, 2, true),
  // Before Ind AS a group statement can print a gain on selling or diluting a holding between profit before tax and tax (Videocon FY2016-17: "Add:
  // Profit/(Loss) on Disposal/Dilution of holding in Subsidiaries/Associates" 1,410.27 million). No field holds it; derive.ts records it when it closes
  // the gap between profit before tax less tax and the profit for the year, so the sum check can say so.
  R("below_pbt_other", "pl", /^(add |less )?profit on (disposal|dilution|sale)\b.*\b(subsidiar(y|ies)|associates?)$/, 3),
  // "SHARE OF (LOSSES) / PROFIT ATTRIBUTABLE TO MINORITY INTEREST, (NET)" (JSW Steel), "Add/(Less): Minority Interest" (Videocon), "Minority interest".
  // Matched in matchNormalised ahead of NEVER, which otherwise turns away every line naming a minority interest.
  R("profit_after_tax", "pl", /^profit for the (year|period)( (year|period))?$/, 5), // "Profit/(Loss) for the Period/Year" (Videocon)
  R("profit_after_tax", "pl", /^(net )?profit after tax( for the (year|period))?$/, 5),
  R("profit_after_tax", "pl", /^net profit for the (year|period)( (year|period))?$/, 4), // "Net Profit/(Loss) for the year/period" (Alok)
  R("profit_after_tax", "pl", /^(net )?loss for the (year|period)$/, 4),
  R("profit_after_tax", "pl", /^(net )?profit for the (year|period) carried to (the )?balance sheet$/, 4),
  R("profit_after_tax", "pl", /^profit for the (year|period) from continuing operations$/, 2),
  R("profit_after_tax", "pl", /^profit after tax from continuing operations$/, 2),
  R("profit_after_tax", "pl", /^total profit after tax$/, 5),
  R("profit_after_tax", "pl", /^(net )?profit from continuing and discontinued operations$/, 4), // Videocon

  // ---- balance sheet ---------------------------------------------------------------------------
  R("total_assets", "bs", /^total assets$/, 5),
  R("current_assets", "bs", /^total current assets$/, 5),
  R("cash_and_equivalents", "bs", /^cash and cash equivalents$/, 4),
  R("cash_and_equivalents", "bs", /^cash and bank balances$/, 3),
  R("trade_receivables", "bs", /^trade receivables?$/, 4),
  R("trade_receivables", "bs", /^sundry debtors$/, 3),
  R("unbilled_revenue", "bs", /^unbilled revenue$/, 4),
  R("unbilled_revenue", "bs", /^(unbilled receivables|contract assets)$/, 3),
  R("inventory", "bs", /^inventor(y|ies)$/, 4),
  R("retained_earnings", "bs", /^(retained earnings|surplus in statement of profit and loss)$/, 3),
  R("fixed_assets", "bs", /^property plant and equipment$/, 4),
  R("fixed_assets", "bs", /^(net block|fixed assets|tangible assets)$/, 3),
  R("total_equity", "bs", /^total equity$/, 5),
  R("total_equity", "bs", /^total shareholders? funds$/, 4),
  R("total_equity", "bs", /^(shareholders? funds|net worth)$/, 3),
  R("shares_outstanding", "bs", /^(number of )?equity shares outstanding$/, 4),
  R("shares_outstanding", "bs", /^(no\.?|number) of (equity )?shares outstanding$/, 3),
  R("total_non_current_liabilities", "bs", /^total non current liabilities$/, 5),
  R("current_liabilities", "bs", /^total current liabilities$/, 5),
  R("total_liabilities", "bs", /^total liabilities$/, 5),
  R("total_equity_and_liabilities", "bs", /^total (equity and liabilities|liabilities and equity)$/, 5),
  // The two lines of equity, for a balance sheet that prints their sum with no label (Bajaj Finance FY21: "Equity share capital", "Other equity", then a bare total).
  R("share_capital", "bs", /^(equity )?share capital$/, 4),
  R("other_equity", "bs", /^(other equity|reserves and surplus)$/, 4),
  R("trade_payables", "bs", /^trade payables?$/, 4),
  R("trade_payables", "bs", /^sundry creditors$/, 3),
  // The label often wraps AFTER the figures ("... micro enterprises and small" / "enterprises"), so a truncated label must match too.
  R("payables_micro", "bs", /^total outstanding dues of micro( and small)?( enterprises)?( and small( enterprises)?)?$/, 4),
  R("payables_other", "bs", /^total outstanding dues of creditors other than micro( and small)?( enterprises)?( and small( enterprises)?)?$/, 4),
  R("borrowings", "bs", /^(short term |long term )?borrowings$/, 3, true),
  // A lender's balance sheet (Schedule III Division III) splits its debt into four lines; "Borrowings (other than debt securities)" is only one
  // of them. Summed into total debt in derive.ts; deposits only when the page is plainly a lender's (debt securities or subordinated
  // liabilities printed too), since a manufacturer can print a "Deposits" line that is not debt.
  R("debt_securities", "bs", /^debt securities$/, 3, true),
  R("lender_deposits", "bs", /^deposits$/, 3, true),
  R("subordinated_liabilities", "bs", /^subordinated (liabilities|debts?)$/, 3, true),

  // ---- cash flow -------------------------------------------------------------------------------
  R("cash_from_operations", "cf", /^net cash( flows?)?( .*)? operating activities$/, 5),
  R("cash_from_operations", "cf", /^net cash (inflow|outflow) .*operat/, 3),
  R("cash_from_operations", "cf", /^net cash( flows?)?( .*)? operations activities$/, 5), // "Net cash generated from operations activities (A)" (Sintex FY20)
  R("cash_from_operations", "cf", /^cash (inflow|outflow)( (inflow|outflow))? from operating activities$/, 2), // "CASH INFLOW / (OUTFLOW) FROM OPERATING ACTIVITIES" (Jaypee Infratech FY17)
  R("cash_from_investing", "cf", /^net cash( flows?)?( .*)? investing activities$/, 5),
  R("cash_from_financing", "cf", /^net cash( flows?)?( .*)? financing activities$/, 5),
  R("capex", "cf", /^(purchase|purchases) of property plant and equipment/, 4),
  R("capex", "cf", /^(purchase|purchases) of (fixed|tangible) assets/, 4),
  R("capex", "cf", /^(payments? for|acquisition of) property plant and equipment/, 3),
  R("capex", "cf", /^payments? for purchase of property plant and equipment/, 3), // TCS
  R("capex", "cf", /^expenditure on property plant and equipment/, 3), // "Expenditure on property, plant and equipment and intangibles, net of sale proceeds" (Infosys)
  R("capex", "cf", /^(capital expenditure|additions to (fixed assets|property plant and equipment))/, 3),

  // ---- the looser names a spreadsheet uses (management accounts, Tally exports, analyst models) ----
  R("ebitda", null, /^(ebitda|operating ebitda|ebitda before exceptional items)$/, 5),
  R("profit_before_tax", null, /^pbt$/, 4),
  R("profit_after_tax", null, /^(pat|net profit|net income|profit after taxation|net profit after tax)$/, 3),
  R("tax_expense", null, /^tax$/, 2),
  R("finance_costs", null, /^(interest|interest cost|interest costs)$/, 2),
  R("depreciation_amortisation", null, /^(d and a|depreciation and amortisation expense)$/, 3),
  R("exceptional_items", null, /^exceptional$/, 3),
  R("total_assets", null, /^total asset$/, 3),
  R("current_assets", null, /^current assets$/, 3),
  R("current_liabilities", null, /^current liabilities$/, 3),
  R("cash_and_equivalents", null, /^(cash|cash and bank)$/, 2),
  R("trade_receivables", null, /^(receivables|debtors|accounts receivable)$/, 2),
  R("trade_payables", null, /^(payables|creditors|accounts payable)$/, 2),
  R("inventory", null, /^(stock|stocks)$/, 2),
  R("fixed_assets", null, /^(net fixed assets|ppe)$/, 3),
  R("total_debt", null, /^(total debt|total borrowings|gross debt|debt)$/, 4),
  R("total_equity", null, /^(equity|shareholders equity|total shareholders equity|net worth)$/, 3),
  R("capex", null, /^(capex|capital expenditure|capital expenditures)$/, 4),
  R("cash_from_operations", null, /^(cfo|operating cash flow|cash flow from operations|cash from operations|cash flows from operations)$/, 3),
  R("cash_from_investing", null, /^(cfi|investing cash flow|cash flow from investing|cash from investing)$/, 3),
  R("cash_from_financing", null, /^(cff|financing cash flow|cash flow from financing|cash from financing)$/, 3),
];

/** Phrases that mean a line is about something else even though a rule's words appear in it. */
// "SHARE OF (LOSSES) / PROFIT ATTRIBUTABLE TO MINORITY INTEREST, (NET)" (JSW Steel), "Add/(Less): Minority Interest" (Videocon), "Minority interest" (GVK).
const MINORITY = /^(add |less |add less )?(share of (profits?|loss(es)?|profit loss|loss profit) )?(attributable to )?minority interests?( profit| loss| profit loss| loss profit)?$/; // "Minority Interest - Profit" (Wockhardt FY2013-14)
const NEVER = /\b(attributable|comprehensive|per share|non controlling|minority|discontinued|segment)\b/;

export type LabelMatch = { target: Target; weight: number; sum: boolean };

/** The best rule for a printed label, or null. `statement` is the statement the line sits in, when known. */
export function matchLabel(label: string, statement: StatementKind | null = null): LabelMatch | null {
  const found = matchNormalised(normaliseLabel(label), statement);
  if (found) {
    // "Revenue from operations (gross)" is before excise duty; the net line, or the excise row that prints the net figure, is the one to keep.
    if (found.target === "revenue_from_operations" && /\(\s*gross\s*\)|^\s*gross\b/i.test(label)) return { ...found, weight: 1 };
    // "Revenue from operations (net)" under "Less: Excise duty" (Wockhardt FY2013-14) is the net line; the same words without "(net)" above it are gross.
    if (found.target === "revenue_from_operations" && /\(\s*net\s*\)\s*$/i.test(label)) return { ...found, weight: Math.max(found.weight, 5) };
    // Profit from discontinued operations after tax prints the same words as before tax once the brackets are dropped; only the before-tax line is wanted.
    if (found.target === "pbt_discontinued" && /after\s+tax/i.test(label)) return null;
    return found;
  }
  // A Roman line number printed without a full stop ("VIII  Profit before tax"), tried only when the label does not match as printed.
  const bare = label.replace(/^\s*[ivx]{1,4}\s+(?=[a-z(])/i, "");
  if (bare !== label) return matchNormalised(normaliseLabel(bare), statement);
  // A line's own letter and formula after the label ("Profit for the period - A = (V) - (VI)", Cholamandalam).
  const formula = label.replace(/\s+-\s+[A-Z]\s*=.*$/, "");
  // One step below the same words printed bare: the lettered line can come before the share of associates, and the bare line after it is the full profit.
  if (formula === label) return null;
  const sub = matchNormalised(normaliseLabel(formula), statement);
  return sub ? { ...sub, weight: sub.weight - 1 } : null;
}

function matchNormalised(norm: string, statement: StatementKind | null): LabelMatch | null {
  if (!norm || norm.length > 140) return null;
  // "from continuing and discontinued operations" is the whole profit, not the discontinued part.
  // Nor is "Loss before tax, share of profits of associates and minority interest" (GVK) a minority-interest line: it is the profit before tax.
  if (statement !== "bs" && statement !== "cf" && MINORITY.test(norm)) return { target: "minority_interest", weight: 3, sum: false };
  // The non-controlling interest printed inside a group's equity section (Unitech FY2016-17: "c) Non Controlling Interest"). A helper: derive.ts counts it
  // with the liabilities when the balance sheet only adds up with it, as it already does for a minority-interest section.
  if (statement === "bs" && /^non controlling interests?$|^minority interests?$/.test(norm)) return { target: "bs_non_controlling", weight: /^non/.test(norm) ? 3 : 2, sum: false };
  // "Profit before Tax from discontinued operations" (Srei FY2019-20), "PROFIT FROM DISCONTINUED OPERATIONS" over its tax (Wockhardt FY2012-13).
  if (statement !== "bs" && statement !== "cf" && /^(profit|loss)( loss)?( before tax)? from discontinued operations?( before tax)?$/.test(norm)) return { target: "pbt_discontinued", weight: 3, sum: false };
  if (NEVER.test(norm.replace(/\bcontinuing and discontinued operations$/, "").replace(/^((?:profit|loss) before tax\b.*) and minority interests?$/, "$1"))) return null;
  let best: LabelMatch | null = null;
  for (const rule of RULES) {
    if (statement && rule.statement && rule.statement !== statement) continue;
    if (!rule.pattern.test(norm)) continue;
    if (!best || rule.weight > best.weight) best = { target: rule.target, weight: rule.weight, sum: !!rule.sum };
  }
  return best;
}

/** Statement headings, for pages and for spreadsheet section rows. */
export function statementOfHeading(text: string): StatementKind | null {
  const t = text.toLowerCase();
  if (/statements?\s+of\s+(consolidated\s+|standalone\s+)?(unaudited\s+|audited\s+)*(profit\s*(and|&)\s*loss|income|financial\s+results)|income statement|profit\s*(and|&)\s*loss account|(unaudited|audited)\s+(consolidated\s+|standalone\s+)?financial\s+results/.test(t)) return "pl";
  if (/balance\s+sheet|statements?\s+of\s+(consolidated\s+|standalone\s+)?financial\s+position/.test(t)) return "bs";
  if (/cash\s+flows?\s+statement|statements?\s+of\s+(consolidated\s+|standalone\s+)?cash\s+flows?|cash\s+flow\s+statement/.test(t)) return "cf";
  return null;
}

/** Names a person might put on a column when each row is one period, mapped to fields. */
export function matchFieldHeader(header: string): NumericField | null {
  const raw = header.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const direct = KEY_ALIASES[raw];
  if (direct) return direct;
  const m = matchLabel(header, null);
  if (m && !isHelper(m.target)) return m.target as NumericField;
  return null;
}

const HELPERS = new Set<string>(["share_capital", "other_equity", "pre_exceptional_pbt", "post_exceptional_pbt", "total_non_current_liabilities", "total_equity_and_liabilities", "borrowings", "payables_micro", "payables_other", "tax_current", "tax_deferred", "tax_mat_credit", "tax_mat_reversal", "tax_earlier_years", "debt_securities", "lender_deposits", "subordinated_liabilities", "income_extra_revenue", "income_extra_other", "share_of_jv", "bs_non_controlling", "pbt_discontinued", "below_pbt_other"]);
export const isHelper = (t: Target): t is HelperKey => HELPERS.has(t);

const KEY_ALIASES: Record<string, NumericField> = {
  revenue_from_operations: "revenue_from_operations", revenue: "revenue_from_operations", sales: "revenue_from_operations", net_sales: "revenue_from_operations",
  other_income: "other_income", total_income: "total_income", total_expenses: "total_expenses", ebitda: "ebitda",
  depreciation_amortisation: "depreciation_amortisation", depreciation: "depreciation_amortisation", "d&a": "depreciation_amortisation",
  finance_costs: "finance_costs", finance_cost: "finance_costs", interest: "finance_costs", exceptional_items: "exceptional_items",
  profit_before_tax: "profit_before_tax", pbt: "profit_before_tax", tax_expense: "tax_expense", tax: "tax_expense",
  profit_after_tax: "profit_after_tax", pat: "profit_after_tax", net_profit: "profit_after_tax",
  total_assets: "total_assets", current_assets: "current_assets", cash_and_equivalents: "cash_and_equivalents", cash: "cash_and_equivalents",
  trade_receivables: "trade_receivables", receivables: "trade_receivables", inventory: "inventory", inventories: "inventory",
  fixed_assets: "fixed_assets", total_liabilities: "total_liabilities", current_liabilities: "current_liabilities",
  trade_payables: "trade_payables", payables: "trade_payables", total_debt: "total_debt", debt: "total_debt", borrowings: "total_debt",
  total_equity: "total_equity", equity: "total_equity", cash_from_operations: "cash_from_operations", cfo: "cash_from_operations",
  cash_from_investing: "cash_from_investing", cfi: "cash_from_investing", cash_from_financing: "cash_from_financing", cff: "cash_from_financing",
  capex: "capex", capital_expenditure: "capex",
  shares_outstanding: "shares_outstanding", shares: "shares_outstanding",
  unbilled_revenue: "unbilled_revenue", unbilled_receivables: "unbilled_revenue", contract_assets: "unbilled_revenue",
};
