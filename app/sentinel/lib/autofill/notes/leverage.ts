// Sentinel autofill / notes - how heavily the company is borrowed, and whether its earnings cover the interest. A lender's first questions, and in the reports of
// companies that later failed they are often answered in plain figures well before the default: interest cover under one, debt several times equity.
//
// Three sources, in order of trust:
//   1. The ratios the company prints about itself. Since FY2018-19 SEBI's listing rules (Schedule V, Part B) ask the management discussion for key financial ratios
//      (interest coverage, current ratio, debt-equity among them), often as a short list with this year's figure only, and for the reasons behind any change of
//      25% or more, usually in a sentence such as "Debt-Equity ratio ... has increased to 9.34 ... as compared to 2.08". Schedule III's ratio table (from FY2021-22)
//      is read by ratios.ts and passed in.
//   2. The same ratios worked out from the statements Sentinel read: interest cover as (profit before tax + finance costs) / finance costs, and debt over equity.
//      Only from figures read with more than low confidence, and not when finance costs exceed revenue (a sign the columns were mis-read).
//
// Thresholds are common bank credit-appraisal cut-offs, not calibrated: interest cover under 1 (earnings do not pay the interest) high, under 1.5 medium; debt-equity
// of 3 or more high, 2 or more medium, or up by a whole point in a year medium; debt service cover under 1 high, under 1.2 medium; current ratio under 1 medium.
// None of this is applied to a lender (a bank or NBFC borrows to lend, so its debt-equity of 5 is normal and its finance costs are its cost of goods): that is
// recognised from the report itself and left to a lender-specific reader.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";
import type { ReportedRatio } from "./ratios";

export type LeverageId = "debt_equity" | "interest_cover" | "dscr" | "current_ratio";
export type KeyRatio = { id: LeverageId; current: number; previous: number | null; page: number; source: string; from: "list" | "sentence" | "table" | "statements" };

const LABEL: Record<LeverageId, string> = { debt_equity: "Debt-equity ratio", interest_cover: "Interest coverage ratio", dscr: "Debt service coverage ratio", current_ratio: "Current ratio" };

const NAME_RE: [LeverageId, string][] = [
  ["debt_equity", "debt[\\s\\u2010-\\u2014-]*(?:to[\\s-]*)?equity(?:\\s+ratio)?"],
  ["interest_cover", "interest (?:service )?coverage(?:\\s+ratio)?"],
  ["dscr", "debt service coverage(?:\\s+ratio)?"],
  ["current_ratio", "current ratio"],
];

const FIG = "(\\(?-?\\d{1,4}(?:\\.\\d{1,3})?\\)?)";
const num = (s: string) => {
  const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
  const n = Number(s.replace(/[()\-]/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
};

/** A page that introduces a list of key ratios: the management discussion's own heading, or a summary of financial ratios. */
const RATIO_PAGE = /key (?:financial )?ratios|(?:significant )?changes in (?:the )?key financial ratios|financial ratios/i;

/** Whether the report is a lender's: a bank, or a non-banking financial company registered with the RBI. */
export function isLenderReport(pages: PdfPage[]): boolean {
  const text = pages.map((p) => p.text).join("\n");
  if (/(?:has been|is|was) registered (?:with the Reserve Bank of India|under section 45-?IA)|registration (?:has been|was) obtained[^.]{0,80}45-?IA|required to be registered under section 45-?IA[^.]{0,60}(?:and|,) (?:the )?registration has been obtained/i.test(text)) return true;
  const nbfc = (text.match(/Non[\s-]*Banking Financial Compan(?:y|ies)|\bNBFC\b/gi) ?? []).length;
  if (nbfc >= 12 || /Banking Regulation Act, 1949[^.]{0,120}(?:banking company|licen[cs]e)/i.test(text)) return true;
  // A bank's or housing finance company's own report seldom says "registered with the RBI" in one sentence. It does print a capital adequacy ratio and name its law or
  // its regulator over and over; a borrower's report does not do both (39 real reports: up to 4 mentions of the Act and no capital ratio in any ordinary company's).
  const count = (re: RegExp) => (text.match(re) ?? []).length;
  return count(/\bCRAR\b|capital adequacy ratio|capital to risk[- ]weighted assets/gi) >= 3 && (count(/Banking Regulation Act/gi) >= 8 || count(/National Housing Bank|\bNHB\b/g) >= 8);
}

export function readKeyRatios(pages: PdfPage[]): KeyRatio[] {
  const out: KeyRatio[] = [];
  for (const p of pages) {
    const flat = p.text.replace(/\s+/g, " ");
    // Sentences: "<ratio> ... has increased to 9.34 as at March 31, 2021 as compared to 2.08 in the previous year".
    for (const [id, name] of NAME_RE) {
      const re = new RegExp(`\\b${name}\\b[^.]{0,140}?\\b(?:increased|decreased|declined|improved|deteriorated|reduced|risen|rose|fell|stood|stands|was|is|went (?:up|down))\\b\\s+(?:to|at)\\s+${FIG}(?:\\s*(?:times|x))?\\b[^.]{0,120}?\\b(?:compared|against|from)\\b\\s+(?:to\\s+|with\\s+)?${FIG}`, "gi");
      for (let m = re.exec(flat); m; m = re.exec(flat)) {
        const cur = num(m[1]), prev = num(m[2]);
        if (Number.isNaN(cur) || Number.isNaN(prev)) continue;
        out.push({ id, current: cur, previous: prev, page: p.num, source: m[0].slice(0, 300), from: "sentence" });
      }
    }
    if (!RATIO_PAGE.test(flat)) continue;
    // A list: "Interest Coverage Ratio (0.27) Current Ratio 0.81 Debt Equity Ratio 9.34", or a table flattened into one ("Current Ratio (times)3 2.05 2.72 2.58
    // -24.6%"). The first figure is this year's, a second last year's. Footnote markers are skipped: a digit glued to the label ("(times)3", "Worth2") or a bracketed
    // whole number ("(6)"). When the row prints its change ("-24.6%"), the figures must agree with it, or the row's columns were not read in order and it is dropped.
    for (const [id, name] of NAME_RE) {
      const re = new RegExp(`\\b${name}(?:\\s*\\((?:in )?(?:times|x|no\\. of times|%)\\))?(?:\\(\\d{1,2}\\)|\\d{1,2}(?![\\d.]))?\\s*[:\\-\\u2013]?\\s*${FIG}(?:\\s*(?:times|x)\\b)?(?:\\s+${FIG})?(?:\\s+${FIG})?(?:\\s+(-?\\d{1,4}(?:\\.\\d{1,2})?)\\s*%)?(?![\\d.])`, "gi");
      for (let m = re.exec(flat); m; m = re.exec(flat)) {
        const figs = [m[1], m[2], m[3]].filter((x): x is string => !!x);
        // A whole number in brackets is a footnote marker, not a negative ratio; a four-digit figure is a year heading; a figure followed by "%" is a margin.
        const real = (x: string) => !(/^\(\d+\)$/.test(x) || /^\(?\d{4}\)?$/.test(x));
        if (!figs.length || !real(figs[0])) continue;
        if (/^\s*%/.test(flat.slice(m.index + m[0].length, m.index + m[0].length + 3)) && !m[4]) continue;
        if (/%\)/.test(m[0].slice(0, 60))) continue;
        const cur = num(figs[0]);
        const prev = figs[1] && real(figs[1]) ? num(figs[1]) : null;
        if (Number.isNaN(cur)) continue;
        if (m[4] != null && prev != null && prev !== 0) {
          const implied = prev * (1 + Number(m[4]) / 100);
          if (Math.abs(implied - cur) > Math.max(0.03, Math.abs(prev) * 0.03)) continue;
        }
        out.push({ id, current: cur, previous: prev != null && !Number.isNaN(prev) ? prev : null, page: p.num, source: m[0].slice(0, 300), from: "list" });
      }
    }
  }
  return out;
}

export type LeverageStatement = { finance_costs?: number | null; profit_before_tax?: number | null; total_debt?: number | null; total_equity?: number | null; revenue?: number | null; cash?: number | null };

/** Ratios worked out from the statement figures, when they are there and plausible. */
export function statementRatios(s: LeverageStatement | null | undefined): KeyRatio[] {
  if (!s) return [];
  const out: KeyRatio[] = [];
  const fin = s.finance_costs, pbt = s.profit_before_tax, rev = s.revenue;
  if (fin != null && pbt != null && fin > 0 && rev != null && rev > 0 && fin <= rev) {
    const cover = Math.round(((pbt + fin) / fin) * 100) / 100;
    out.push({ id: "interest_cover", current: cover, previous: null, page: 0, source: `(profit before tax ${pbt} + finance costs ${fin}) / finance costs ${fin}, from the statements Sentinel read`, from: "statements" });
  }
  const debt = s.total_debt, eq = s.total_equity;
  if (debt != null && eq != null && debt > 0) {
    const de = eq > 0 ? Math.round((debt / eq) * 100) / 100 : -1;
    out.push({ id: "debt_equity", current: de, previous: null, page: 0, source: eq > 0 ? `total borrowings ${debt} / total equity ${eq}, from the statements Sentinel read` : `total equity ${eq} is nil or negative against borrowings of ${debt}, from the statements Sentinel read`, from: "statements" });
  }
  return out;
}

type Verdict = { severity: "high" | "medium"; why: string } | null;

function judge(r: KeyRatio): Verdict {
  const c = r.current;
  switch (r.id) {
    case "interest_cover":
      if (c < 1) return { severity: "high", why: `earnings before interest and tax ${c < 0 ? "are negative" : "do not cover the interest"}: interest cover ${c}` };
      if (c < 1.5) return { severity: "medium", why: `interest cover of ${c} leaves little room` };
      return null;
    case "dscr":
      if (c < 1) return { severity: "high", why: `debt service cover of ${c}: cash earnings do not meet the year's interest and repayments` };
      if (c < 1.2) return { severity: "medium", why: `debt service cover of ${c} leaves little room` };
      return null;
    case "debt_equity":
      if (r.from === "statements" && c < 0) return { severity: "high", why: "net worth is nil or negative while the company has borrowings" };
      if (c >= 3) return { severity: "high", why: `debt is ${c} times equity` };
      if (c >= 2) return { severity: "medium", why: `debt is ${c} times equity` };
      if (r.previous != null && c - r.previous >= 1 && c >= 1.5) return { severity: "medium", why: `debt-equity up from ${r.previous} to ${c} in a year` };
      return null;
    case "current_ratio":
      if (c > 0 && c < 1) return { severity: "medium", why: `current ratio of ${c}: current liabilities exceed current assets` };
      return null;
  }
}

/** One finding per ratio: the company's own figure first (a sentence or list, then the Schedule III table), Sentinel's computed figure only when the company prints none. */
export function leverageFindings(input: { key: KeyRatio[]; table: ReportedRatio[]; statement: KeyRatio[]; lender: boolean }): NoteFinding[] {
  if (input.lender) return [];
  const table: KeyRatio[] = input.table
    .filter((r): r is ReportedRatio & { id: LeverageId } => r.id === "debt_equity" || r.id === "interest_cover" || r.id === "dscr" || r.id === "current_ratio")
    // Some companies print these as percentages ("Debt-Equity Ratio (in %) 6.93%"): 6.93% of equity is 0.07 times, not 6.93 times.
    .map((r) => {
      // Judged from the ratio's own unit, never from the variance column, which is a percentage either way.
      const unit = r.label + " " + r.source;
      const own = new RegExp(`(?:^|[^\\d.])${String(r.current).replace(".", "\\.")}0*\\s*%`);
      const pct = !/\btimes\b/i.test(unit) && (/%/.test(r.label) || /\(in %\)|\(%\)/.test(unit) || own.test(r.source));
      const k = pct ? 0.01 : 1;
      return { id: r.id, current: Math.round(r.current * k * 10000) / 10000, previous: Math.round(r.previous * k * 10000) / 10000, page: r.page, source: r.source, from: "table" as const };
    });
  const out: NoteFinding[] = [];
  // Debt service cover counts every repayment in the year, short-term loans rolled over included, so a company with little debt that rolls commercial paper can print
  // a cover under one while owing almost nothing. It is judged only when the company's own debt-equity is 0.5 or more (or not printed).
  const printedDe = [...input.key, ...table].find((r) => r.id === "debt_equity")?.current;
  const lowDebt = printedDe != null && printedDe >= 0 && printedDe < 0.5;
  for (const id of ["interest_cover", "dscr", "debt_equity", "current_ratio"] as LeverageId[]) {
    if (id === "dscr" && lowDebt) continue;
    const printed = [...input.key, ...table].filter((r) => r.id === id);
    // A sentence carries last year's figure, so it is preferred to a list with this year's alone; between equals, the first page.
    printed.sort((a, b) => Number(b.previous != null) - Number(a.previous != null) || a.page - b.page);
    const best = printed[0] ?? input.statement.find((r) => r.id === id);
    if (!best) continue;
    // With a sentence giving last year's figure for the same current figure, carry it onto a list reading.
    const prev = best.previous ?? printed.find((r) => r.previous != null && r.current === best.current)?.previous ?? null;
    const v = judge({ ...best, previous: prev });
    if (!v) continue;
    const whose = best.from === "statements" ? "Worked out by Sentinel from the statements it read (the company prints no such ratio that Sentinel found); check the figures." : `The company's own figure${best.from === "table" ? ", from its ratio table" : best.from === "sentence" ? ", from its management discussion" : ", from its list of key ratios"}.`;
    out.push({
      id: `leverage_${id}${best.from === "statements" ? "_computed" : ""}`, severity: v.severity, page: best.page,
      title: `${LABEL[id]} ${best.current}${prev != null ? ` (last year ${prev})` : ""}: ${v.why}`,
      detail: `${whose} As printed: "${best.source.trim()}"`,
    });
  }
  return out;
}
