// Sentinel autofill - values that are worked out from other printed lines, not read from one. Every one
// is labelled "derived" with its formula, and given low confidence, because a person should look at it.

import type { NumericField } from "../fields";
import { checkDraft } from "../extraction";
import type { Confidence, FieldHit } from "./types";
import type { Issue } from "../validate";

export type Raw = Partial<Record<string, FieldHit>>;

const near = (a: number, b: number, tol = 0.5) => Math.abs(a - b) <= Math.max(tol, Math.abs(b) * 0.005);
/** As the sum checks compare (sumChecks.ts): a rupee or 0.05%. For the rules below that add a line only when it closes a sum exactly. */
const tight = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.0005);
const derivedHit = (value: number, sources: string[], formula: string, confidence: Confidence = "low"): FieldHit => ({
  value,
  source: sources.join(" ; "),
  confidence,
  derived: formula,
});

/** Fill what can be worked out, fix the sign of exceptional items against the printed profit lines, and
 * report what was done. `raw` holds the best line found per target, including the helper lines. */
export function deriveFields(rawIn: Raw, opts: { bracketsUnreliable?: boolean } = {}): { fields: Partial<Record<NumericField, FieldHit>>; notes: string[] } {
  const notes: string[] = [];
  const raw: Raw = { ...rawIn };
  // The joint ventures' share printed on its own line under the associates' share (IL&FS Transportation FY2017-18): the two are one share of the group's
  // investees, so they are added. A statement that prints only the joint ventures' line has it used alone.
  {
    const jv = raw["share_of_jv"], as = raw["share_of_associates"];
    const pg = (h: FieldHit) => /^p\.(\d+)/.exec(h.source)?.[1];
    // Only a line on the statement's own page: a note's "Share of loss of joint venture (0.17)" (Coffee Day FY2017-18, p.247) is inside the associates' line.
    if (jv && as && jv.source !== as.source && pg(jv) === pg(as)) raw["share_of_associates"] = { ...as, value: Math.round((as.value + jv.value) * 100) / 100, source: `${as.source} ; ${jv.source}`, derived: "share of associates + share of joint ventures, printed on two lines" };
    else if (jv && !as && (!raw["profit_before_tax"] || pg(jv) === pg(raw["profit_before_tax"]!))) raw["share_of_associates"] = jv;
  }
  const f: Partial<Record<NumericField, FieldHit>> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v && !HELPER_KEYS.has(k)) f[k as NumericField] = v;
  }
  const v = (k: string) => raw[k]?.value;

  // Exceptional items. The statement prints them as an expense (positive) or a gain, and a person copying
  // by eye gets the sign wrong; the printed profit lines settle it: pre-exceptional profit - exceptional
  // items = profit before tax.
  const pre = v("pre_exceptional_pbt");
  // When the share of associates is printed between exceptional items and profit before tax, the line straight after exceptional items is the one
  // to settle the sign against (HCC FY2017-18: (901.12) before, (1,061.31) after, so the bracketed (160.19) is a charge). Used only when it matches.
  const post = v("post_exceptional_pbt");
  const usePost = pre != null && post != null && !!raw["exceptional_items"] && near(Math.abs(raw["exceptional_items"]!.value), Math.abs(pre - post));
  const pbt = usePost ? post : v("profit_before_tax");
  if (pre != null && pbt != null) {
    const implied = Math.round((pre - pbt) * 100) / 100;
    const printed = raw["exceptional_items"];
    if (printed && near(Math.abs(printed.value), Math.abs(implied))) {
      if (!near(printed.value, implied)) notes.push(`Exceptional items were printed as ${printed.value} but the profit lines (${pre} before, ${pbt} after) show ${implied}; the sign was set to match.`);
      f.exceptional_items = { ...printed, value: implied, derived: near(printed.value, implied) ? undefined : "sign set so that profit before exceptional items - exceptional items = profit before tax" };
    } else if (!printed && Math.abs(implied) > 0.005) {
      f.exceptional_items = derivedHit(implied, [raw["pre_exceptional_pbt"]!.source, raw["profit_before_tax"]!.source], "profit before exceptional items - profit before tax");
    } else if (printed) {
      notes.push(`Exceptional items (${printed.value}) do not match the gap between profit before and after them (${implied}); check the sign and the lines.`);
    }
  } else if (pre == null && raw["exceptional_items"] && raw["total_income"] && raw["total_expenses"] && raw["profit_before_tax"]) {
    // No line before the exceptional items to settle their sign against (Sasken FY2020-21 prints a provision as "(2,002.31)" under an "Exceptional items"
    // heading, then profit before tax). Income less expenses less profit before tax is what they must be; a printed figure of that size takes that sign.
    const printed = raw["exceptional_items"]!;
    const implied = Math.round((raw["total_income"]!.value - raw["total_expenses"]!.value - raw["profit_before_tax"]!.value) * 100) / 100;
    if (Math.abs(implied) > 0.005 && near(Math.abs(printed.value), Math.abs(implied)) && !near(printed.value, implied)) {
      f.exceptional_items = { ...printed, value: implied, derived: "sign set so that total income - total expenses - exceptional items = profit before tax" };
      notes.push(`Exceptional items were printed as ${printed.value}; income less expenses less profit before tax shows ${implied}, so the sign was set to match.`);
    }
  }

  // Income printed between other income and total income on lines the two fields do not cover ("Finance income", Cigniti; insurance premium, DHFL FY2016-17
  // consolidated). Added only when revenue + other income misses the printed total income and the lines close the gap exactly: operating lines to revenue,
  // the rest to other income.
  {
    const rev = f.revenue_from_operations, ti = f.total_income;
    const xr = raw["income_extra_revenue"], xo = raw["income_extra_other"];
    // A statement with no "Other income" line at all, only "Other operating income" and "Finance income" (Suzlon FY2024-25): other income starts at nil.
    const oi = f.other_income ?? (rev && ti && (xr || xo) ? { value: 0, source: "(no other income line printed)", confidence: "medium" as const } : undefined);
    if (rev && oi && ti && (xr || xo) && !tight(rev.value + oi.value, ti.value)) {
      const tries: [boolean, boolean][] = [[!!xr, false], [false, !!xo], [!!xr, !!xo]];
      const hit = tries.find(([r, o]) => (r || o) && tight(rev.value + oi.value + (r ? xr!.value : 0) + (o ? xo!.value : 0), ti.value));
      if (hit) {
        const [r, o] = hit;
        if (r) f.revenue_from_operations = derivedHit(Math.round((rev.value + xr!.value) * 100) / 100, [rev.source, xr!.source], "revenue from operations + operating income printed on its own line above total income (it is in the printed total income)", rev.confidence);
        if (o) f.other_income = derivedHit(Math.round((oi.value + xo!.value) * 100) / 100, f.other_income ? [oi.source, xo!.source] : [xo!.source], "other income + the income printed on its own line above total income (it is in the printed total income)", oi.confidence);
        notes.push(`Revenue and other income (${rev.value} + ${oi.value}) fall short of the printed total income (${ti.value}); the line${r && o ? "s" : ""} printed between them and the total (${[r ? xr!.value : null, o ? xo!.value : null].filter((x) => x != null).join(", ")}) close the gap and ${r && o ? "were" : "was"} added.`);
      }
    }
  }

  // A printed "Total liabilities" that leaves part of them out (Cigniti prints it under the current liabilities only, so it misses the non-current
  // ones): when the statement's own "Total equity and liabilities" equals total assets and the printed line does not add up with equity, the
  // liabilities are that total less equity.
  {
    const tl = f.total_liabilities, tel = raw["total_equity_and_liabilities"], eq = raw["total_equity"], ta = raw["total_assets"];
    if (tl && !tl.derived && tel && eq && ta && near(ta.value, tel.value) && !near(eq.value + tl.value, tel.value)) {
      const value = Math.round((tel.value - eq.value) * 100) / 100;
      f.total_liabilities = derivedHit(value, [tel.source, eq.source], "total equity and liabilities - total equity; the printed total liabilities does not add up with equity to the statement's total");
      notes.push(`The printed total liabilities (${tl.value}) and total equity (${eq.value}) do not add up to the statement's total equity and liabilities (${tel.value}); total liabilities was taken as that total less equity.`);
    }
  }

  // Total equity printed as share capital and other equity with an unlabelled sum under them (Bajaj Finance FY21): the two lines added. Where the statement's
  // own total of equity and liabilities is read too, the sum must leave a positive remainder for the liabilities, or it is not used.
  if (!f.total_equity && raw["share_capital"] && raw["other_equity"]) {
    const sc = raw["share_capital"]!, oe = raw["other_equity"]!, tel = raw["total_equity_and_liabilities"];
    const value = Math.round((sc.value + oe.value) * 100) / 100;
    // Against the statement's own total, the sum must leave room for the liabilities and be more than a sliver of it (a stray "Share capital" row from a
    // notes table gave Cholamandalam 5,376 lakh against 74,54,842 lakh).
    if (!tel || (value < tel.value && Math.abs(value) >= tel.value * 0.005)) f.total_equity = derivedHit(value, [sc.source, oe.source], "share capital + other equity (the equity attributable to the owners; non-controlling interests, where printed, are not included)", "low");
  }

  // Total liabilities (excluding equity): printed, or the two printed sub-totals, or assets less equity.
  if (!f.total_liabilities) {
    const ncl = raw["total_non_current_liabilities"], cl = raw["current_liabilities"];
    const tel = raw["total_equity_and_liabilities"], eq = raw["total_equity"], ta = raw["total_assets"];
    // A group balance sheet before Ind AS prints minority interest as its own section between equity and the liabilities (Jyoti Structures FY2015-16:
    // 180.84 crore). The two liability subtotals then leave it out, so where the statement's own total says so, liabilities are that total less equity.
    if (ncl && cl && tel && eq && Math.abs(ncl.value + cl.value + eq.value - tel.value) > 0.5) { // printed subtotals: a gap above rounding is a section left out
      f.total_liabilities = derivedHit(Math.round((tel.value - eq.value) * 100) / 100, [tel.source, eq.source], "total equity and liabilities - total equity (it includes a section, such as minority interest, outside the two liability subtotals)");
      notes.push(`Non-current and current liabilities (${ncl.value} + ${cl.value}) and equity (${eq.value}) fall short of the statement's total (${tel.value}); the rest, often minority interest, is counted with the liabilities.`);
    } else if (ncl && cl) f.total_liabilities = derivedHit(Math.round((ncl.value + cl.value) * 100) / 100, [ncl.source, cl.source], "total non-current liabilities + total current liabilities");
    else if (tel && eq) f.total_liabilities = derivedHit(Math.round((tel.value - eq.value) * 100) / 100, [tel.source, eq.source], "total equity and liabilities - total equity");
    else if (ta && eq) f.total_liabilities = derivedHit(Math.round((ta.value - eq.value) * 100) / 100, [ta.source, eq.source], "total assets - total equity");
  }

  // Total debt: every "Borrowings" line, summed (non-current and current are printed separately). A lender prints its debt as debt securities,
  // borrowings (other than debt securities), deposits and subordinated liabilities; reading "Borrowings" alone gave Bajaj Finance a third of its debt.
  const lender = raw["debt_securities"] || raw["subordinated_liabilities"];
  if (!f.total_debt && lender) {
    const parts = [raw["debt_securities"], raw["borrowings"], raw["lender_deposits"], raw["subordinated_liabilities"]].filter((h): h is NonNullable<typeof h> => !!h);
    const value = Math.round(parts.reduce((n, h) => n + h.value, 0) * 100) / 100;
    f.total_debt = derivedHit(value, parts.map((h) => h.source), "a lender's debt lines added together: debt securities + borrowings (other than debt securities) + deposits + subordinated liabilities, whichever are printed", "low");
  } else if (!f.total_debt && raw["borrowings"]) {
    const b = raw["borrowings"]!;
    f.total_debt = derivedHit(b.value, [b.source], "borrowings lines added together (non-current + current); lease liabilities and current maturities of other lines are not included", "low");
  }

  // Debt is part of liabilities. A total liabilities smaller than the debt inside it was read from the wrong line (Cholamandalam FY21: 7.96 crore
  // against 74,548 crore of assets), so it is left unread rather than kept.
  if (f.total_liabilities && f.total_debt && f.total_debt.value > 0 && f.total_liabilities.value < f.total_debt.value) {
    notes.push(`Total liabilities was read as ${f.total_liabilities.value}, smaller than total debt (${f.total_debt.value}), which is part of it; it was left unread.`);
    delete f.total_liabilities;
  }

  // Trade payables printed as two sub-lines (micro/small enterprises, and others).
  if (!f.trade_payables && (raw["payables_micro"] || raw["payables_other"])) {
    const a = raw["payables_micro"], b = raw["payables_other"];
    f.trade_payables = derivedHit((a?.value ?? 0) + (b?.value ?? 0), [a?.source, b?.source].filter(Boolean) as string[], "dues to micro and small enterprises + dues to other creditors", a && b ? "medium" : "low");
  }

  // Tax printed as a "Current tax" line and a "Deferred tax" line with no total: their sum (deferred is often a bracketed credit), with the block's
  // other lines on the same page: MAT credit taken (a bracketed credit, or a positive figure after "Less"), MAT credit reversed, and tax of earlier years.
  const pageOfHit = (h: FieldHit) => /^p\.(\d+)/.exec(h.source)?.[1];
  // A tax total read from a note page, when the statement page itself prints current and deferred tax under a "Tax expense:" heading with no total
  // (Coffee Day FY2018-19 consolidated: the statement on p.137 prints current tax 81.05 and deferred tax (15.29); a note on p.247 prints 24.37, which is
  // not the year's tax). The statement's own lines win.
  if (f.tax_expense && !f.tax_expense.derived && f.profit_before_tax && raw["tax_current"] && raw["tax_deferred"]) {
    const statementPage = pageOfHit(f.profit_before_tax);
    if (statementPage && pageOfHit(f.tax_expense) !== statementPage && pageOfHit(raw["tax_current"]!) === statementPage && pageOfHit(raw["tax_deferred"]!) === statementPage) {
      notes.push(`Tax expense ${f.tax_expense.value} was read from a note page (${f.tax_expense.source.split(" |")[0]}), not the statement; the statement's own current and deferred tax lines were used instead.`);
      delete f.tax_expense;
    }
  }
  if (!f.tax_expense && raw["tax_current"] && raw["tax_deferred"]) {
    const a = raw["tax_current"]!, b = raw["tax_deferred"]!;
    const extras: { hit: FieldHit; value: number; name: string }[] = [];
    for (const [key, name] of [["tax_mat_credit", "MAT credit"], ["tax_mat_reversal", "MAT credit reversed"], ["tax_earlier_years", "tax of earlier years"]] as const) {
      const h = raw[key];
      if (!h || pageOfHit(h) !== pageOfHit(a)) continue;
      const less = key === "tax_mat_credit" && /\|\s*less\b/i.test(h.source) && h.value > 0;
      extras.push({ hit: h, value: less ? -h.value : h.value, name });
    }
    const total = a.value + b.value + extras.reduce((s, x) => s + x.value, 0);
    const formula = ["current tax", "deferred tax", ...extras.map((x) => x.name)].join(" + ");
    f.tax_expense = derivedHit(Math.round(total * 100) / 100, [a.source, b.source, ...extras.map((x) => x.hit.source)], formula, "medium");
  }

  // Total expenses is entered with finance costs and depreciation in it. A statement in the EBITDA layout prints its "Total expenses" before them and
  // lists them below (Lanco Infratech FY2015-16 standalone: 2,238.55, then finance costs 925.21 and depreciation 110.71). Only when the printed
  // profit before tax proves it - income less the printed total misses it, and income less the total with both lines added matches it - are they added.
  if (f.total_income && f.total_expenses && f.profit_before_tax && f.finance_costs && f.depreciation_amortisation && !f.total_expenses.derived) {
    const ex = f.exceptional_items?.value ?? 0;
    const asPrinted = f.total_income.value - f.total_expenses.value - ex - f.profit_before_tax.value;
    const withBoth = asPrinted - f.finance_costs.value - f.depreciation_amortisation.value;
    if (Math.abs(asPrinted) > 1 && Math.abs(withBoth) <= 1) {
      const te = f.total_expenses;
      f.total_expenses = derivedHit(
        Math.round((te.value + f.finance_costs.value + f.depreciation_amortisation.value) * 100) / 100,
        [te.source, f.finance_costs.source, f.depreciation_amortisation.source],
        "total expenses as printed (before finance costs and depreciation) + finance costs + depreciation and amortisation",
        te.confidence,
      );
      notes.push(`Total expenses was printed before finance costs and depreciation (${te.value}); both were added, which makes income less expenses match the printed profit before tax.`);
    }
  }

  // A PDF whose text had to be decoded from a shifted font loses its brackets (fontShift.ts), and in Wockhardt FY2013-14 every tax line came out with its
  // sign the wrong way round: current (55.50), MAT credit 45.23, earlier years 8.08, deferred (45.69) add to (47.88), where profit before tax 890.67 less
  // the profit for the year 840.71 and the minority share 2.07 is a charge of 47.88. Only on such a PDF, and only when the negated total is the one that
  // closes the profit lines, the tax built from its lines is negated.
  if (opts.bracketsUnreliable && f.tax_expense?.derived && f.profit_before_tax && f.profit_after_tax) {
    const pbt = f.profit_before_tax.value, pat = f.profit_after_tax.value, t = f.tax_expense.value;
    const a = Math.abs(f.share_of_associates?.value ?? 0), m = Math.abs(f.minority_interest?.value ?? 0);
    const closes = (tax: number) => [0, a, -a].some((sa) => [0, m, -m].some((sm) => tight(pbt - tax + sa - sm, pat)));
    if (Math.abs(t) > 0.005 && !closes(t) && closes(-t)) {
      f.tax_expense = { ...f.tax_expense, value: -t, derived: `${f.tax_expense.derived}, with every sign reversed: this PDF's brackets could not be recovered, and only the reversed total closes profit before tax and the profit for the year` };
      notes.push(`The tax lines add to ${t} as decoded; this PDF's brackets could not be recovered, and only ${-t} closes profit before tax and the profit for the year, so that sign was used.`);
    }
  }

  // Group statements before Ind AS print the associates' share and the minority share between tax and the profit for the year, with signs that depend
  // on how the line is worded ("Add/(Less): Minority Interest", "(IX+X-XI)"). When profit before tax less tax does not give the profit for the year, the
  // signs that make profit before tax - tax + associates - minority = profit for the year are kept (JSW Steel FY2015-16 consolidated: (2,374.81) -
  // (1,524.05) + 13.78 - (95.03) = (741.95)). Under Ind AS the associates' share is already inside profit before tax and nothing is changed.
  {
    const pbtH = f.profit_before_tax, taxH = f.tax_expense, patH = f.profit_after_tax, aH = f.share_of_associates, mH = f.minority_interest;
    if (pbtH && taxH && patH && (aH || mH) && !near(pbtH.value - taxH.value, patH.value)) {
      const a = Math.abs(aH?.value ?? 0), m = Math.abs(mH?.value ?? 0);
      // A coefficient of 0 leaves a line out: under "Attributable to:" the minority share is a split of the profit for the year, not deducted from it (GVK).
      // Fewer lines used is tried first, then a share of profit before a share of a loss.
      const fits: [number, number][] = [];
      for (const sm of [0, 1, -1]) for (const sa of [0, 1, -1]) {
        if ((sa !== 0 && a === 0) || (sm !== 0 && m === 0) || (sa === 0 && sm === 0)) continue;
        if (near(pbtH.value - taxH.value + sa * a - sm * m, patH.value, 1)) fits.push([sa, sm]);
      }
      const [sa, sm] = fits[0] ?? [];
      if (fits.length > 0) {
        const why = "sign set so that profit before tax - tax + associates - minority interest = profit for the year";
        if (aH && sa !== 0 && Math.sign(aH.value) !== sa) f.share_of_associates = { ...aH, value: sa * a, derived: why };
        if (mH && sm !== 0 && Math.sign(mH.value) !== sm) f.minority_interest = { ...mH, value: sm * m, derived: why };
      } else {
        notes.push(`Profit before tax less tax (${Math.round((pbtH.value - taxH.value) * 100) / 100}) is not the profit for the year (${patH.value}), and the associates' and minority lines do not close the gap; check the lines between them.`);
      }
    }
  }

  // A non-controlling interest printed inside the equity section (Unitech FY2016-17: 33.06 crore under "c) Non Controlling Interest") is outside the
  // equity Sentinel stores (the owners' share). When the balance sheet only adds up with it, it is counted with the liabilities, as a minority-interest
  // section already is.
  {
    const ta = f.total_assets, tl = f.total_liabilities, eq = f.total_equity, nci = raw["bs_non_controlling"];
    if (ta && tl && eq && nci && nci.value > 0 && !tight(tl.value + eq.value, ta.value) && tight(tl.value + eq.value + nci.value, ta.value)) {
      f.total_liabilities = derivedHit(Math.round((tl.value + nci.value) * 100) / 100, [tl.source, nci.source], `${tl.derived ?? "total liabilities"} + the non-controlling interest printed in the equity section (it is outside the owners' equity)`);
      notes.push(`Total liabilities and equity (${tl.value} + ${eq.value}) fall short of total assets (${ta.value}) by the non-controlling interest printed in the equity section (${nci.value}); it is counted with the liabilities.`);
    }
  }

  // A printed line that no field holds but that closes one of the four sums (sumChecks.ts): profit before tax from discontinued operations, which a
  // "Total profit before tax" includes (Srei FY2019-20), and a group's gain on disposal of a holding printed below profit before tax (Videocon FY2016-17).
  // Recorded as "Sum bridge (<check>): <value> | <what> | <where>" so the check can show that the sum adds up with it, and with what.
  {
    const ti = f.total_income, te = f.total_expenses, pbtH = f.profit_before_tax, taxH = f.tax_expense, patH = f.profit_after_tax;
    const disc = raw["pbt_discontinued"], other = raw["below_pbt_other"];
    const ex = f.exceptional_items?.value ?? 0, a = f.share_of_associates?.value ?? 0, m = f.minority_interest?.value ?? 0;
    if (disc && ti && te && pbtH) {
      const gap = pbtH.value - (ti.value - te.value - ex);
      if (Math.abs(gap) > 0.5 && tight(gap, disc.value)) notes.push(`Sum bridge (profit): ${disc.value} | profit before tax from discontinued operations, which the printed profit before tax includes | ${disc.source.split(" |")[0]}`);
    }
    if (other && pbtH && taxH && patH) {
      const tries = [pbtH.value - taxH.value + a - m, pbtH.value - taxH.value + a + m, pbtH.value - taxH.value];
      for (const sign of [1, -1]) {
        if (tries.some((w) => !tight(w, patH.value)) && tries.some((w) => tight(w + sign * other.value, patH.value))) {
          // The figure recorded is the whole gap between profit before tax less tax and the profit for the year, which is what the sum check measures.
          const residual = Math.round((patH.value - (pbtH.value - taxH.value)) * 100) / 100;
          notes.push(`Sum bridge (tax): ${residual} | the associates' and minority shares and "${(other.source.split(" | ")[1] ?? "a line printed below profit before tax").trim()}" (${sign * other.value}) | ${other.source.split(" |")[0]}`);
          const gapNote = notes.findIndex((n) => n.startsWith("Profit before tax less tax ("));
          if (gapNote >= 0) notes.splice(gapNote, 1);
          if (f.minority_interest && !tight(pbtH.value - taxH.value + a - m + sign * other.value, patH.value) && tight(pbtH.value - taxH.value + a + m + sign * other.value, patH.value)) {
            f.minority_interest = { ...f.minority_interest!, value: -m, derived: "sign set so that profit before tax - tax + associates + the line below profit before tax - minority interest = profit for the year" };
          }
          break;
        }
      }
    }
  }

  // Capex is entered as a positive amount; the cash-flow statement prints the outflow in brackets.
  if (f.capex && f.capex.value < 0) f.capex = { ...f.capex, value: Math.abs(f.capex.value), derived: "sign dropped: capex is entered as a positive amount" };

  // EBITDA is not a statutory line. Offered as PBT + exceptional + finance costs + D&A - other income, and
  // said to be derived, so nobody mistakes it for a reported figure.
  if (!f.ebitda && f.profit_before_tax && f.finance_costs && f.depreciation_amortisation) {
    const ex = f.exceptional_items?.value ?? 0;
    const oi = f.other_income?.value ?? 0;
    const value = f.profit_before_tax.value + ex + f.finance_costs.value + f.depreciation_amortisation.value - oi;
    f.ebitda = derivedHit(
      Math.round(value * 100) / 100,
      [f.profit_before_tax.source, f.finance_costs.source, f.depreciation_amortisation.source],
      "profit before tax + exceptional items + finance costs + depreciation and amortisation - other income (EBITDA is not printed; the company's own definition may differ)"
    );
  }
  return { fields: f, notes };
}

const HELPER_KEYS = new Set(["pre_exceptional_pbt", "post_exceptional_pbt", "total_non_current_liabilities", "total_equity_and_liabilities", "borrowings", "payables_micro", "payables_other", "tax_current", "tax_deferred", "tax_mat_credit", "tax_mat_reversal", "tax_earlier_years", "debt_securities", "lender_deposits", "subordinated_liabilities", "income_extra_revenue", "income_extra_other", "share_of_jv", "bs_non_controlling", "pbt_discontinued", "below_pbt_other"]);

/** Accounting checks over the filled values; every field involved in a failed check drops to low confidence. */
export function checkAndDowngrade(fields: Partial<Record<NumericField, FieldHit>>): Issue[] {
  const values: Partial<Record<NumericField, number>> = {};
  for (const [k, hit] of Object.entries(fields)) if (hit) values[k as NumericField] = hit.value;
  const issues = checkDraft(values);
  for (const issue of issues) {
    for (const key of issue.fields) {
      const hit = fields[key];
      if (hit && hit.confidence !== "low") fields[key] = { ...hit, confidence: "low" };
    }
  }
  return issues;
}
