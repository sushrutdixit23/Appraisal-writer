// Sentinel autofill / notes - three disclosures only a lender prints, which nbfc.ts and nbfcCover.ts do not read.
//
// 1. Divergence. After its inspection the RBI tells a bank or NBFC how much bad debt it should have reported. When the gap is large the lender must print it, in a
//    fixed table: gross NPAs as reported, as assessed by the Reserve Bank, the divergence; the same for net NPAs and provisions; then profit as reported and
//    "adjusted (notional)" profit after the missing provisions. A figure is used only when assessed less reported equals the divergence printed beside it.
//    Disclosure is due when the extra gross NPAs pass 5% of those reported (RBI/DOR/2025-26/359, paragraph on divergence, for NBFCs).
// 2. Net owned fund. The capital an NBFC must hold to keep its registration. A sentence saying it is negative, eroded or short of the minimum.
// 3. Asset-liability maturity. The "Maturity pattern of certain items of assets and liabilities" table: what falls due to the lender and from it, bucket by
//    bucket. A row is used only when its buckets add up to its total, and only in RBI's own layouts (8 buckets, or 10 with the first month split in three).
//
// Rules (fixed in docs/backtest/AMENDMENT-2026-12-25-h.md before any report was run; starting assumptions unless RBI's own line is named):
//   - lender_divergence: profit after the adjustment is a loss, or the divergence is 25% or more of reported gross NPAs: high. 5% or more (RBI's disclosure line): medium.
//   - lender_owned_fund: high.
//   - lender_alm_month: within a month, dues out exceed dues in by more than 20% of dues out (RBI's limit for the 15-30 day bucket, RBI/2019-20/88): medium.
//   - lender_alm_year: the same within a year, by 10% or more: medium. RBI sets no figure here; it asks each lender to watch mismatches up to a year.
//   The two maturity checks never reach high: the note leaves out cash in hand and undrawn bank lines, which RBI's full liquidity statement counts.
// What it does not do: read a maturity table printed sideways (a row per bucket), or one with no total column. Those are not read, not clear.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";

const NUM = "(\\(?-?\\d[\\d,]*(?:\\.\\d+)?\\)?)";
const toNum = (s: string | undefined): number | null => {
  if (!s) return null;
  const neg = /^\(|^-/.test(s);
  const n = Number(s.replace(/[(),-]/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
};
const f2 = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

// ---- 1. divergence ---------------------------------------------------------------------------------------------------------------

export type Divergence = { page: number; reported: number; assessed: number; divergence: number; profit_reported: number | null; profit_adjusted: number | null; source: string };

// "as on March 31, 2023* as reported by the NBFC 1,234.56": the date carries digits, so the figure is the first one after "reported by ..." or "assessed by ...".
const REPORTED = new RegExp(`Gross NPAs?\\b.{0,70}?\\bas reported by[^\\d(]{0,60}${NUM}`, "i");
const ASSESSED = new RegExp(`Gross NPAs?\\b.{0,70}?\\bas assessed by[^\\d(]{0,90}${NUM}`, "i");
const DIVERGED = new RegExp(`Divergence in Gross NPAs?\\s*(?:\\(\\s*2\\s*[-\\u2013\\u2212]\\s*1\\s*\\))?[^\\d(]{0,20}${NUM}`, "i");
const PAT = new RegExp(`\\bReported Net Profit after Tax.{0,60}?20\\d\\d[^\\d(]{0,6}${NUM}`, "i");
const ADJUSTED = new RegExp(`Adjusted \\(notional\\) Net Profit after Tax.{0,60}?20\\d\\d(?:\\s*after (?:taking into account|considering)[^\\d(]{0,60})?[^\\d(]{0,4}${NUM}`, "i");

export function readDivergence(pages: PdfPage[]): Divergence | null {
  for (const p of pages) {
    if (!/divergence/i.test(p.text) || !/assessed by/i.test(p.text)) continue;
    const flat = p.text.replace(/\s+/g, " ");
    const reported = toNum(REPORTED.exec(flat)?.[1]), assessed = toNum(ASSESSED.exec(flat)?.[1]), divergence = toNum(DIVERGED.exec(flat)?.[1]);
    if (reported === null || assessed === null || divergence === null || reported <= 0) continue;
    if (Math.abs(assessed - reported - divergence) > Math.max(1, Math.abs(divergence) * 0.005)) continue; // the table does not add up as read: not read
    const profit_reported = toNum(PAT.exec(flat)?.[1]);
    let profit_adjusted = toNum(ADJUSTED.exec(flat)?.[1]);
    // The adjustment takes provisions off profit, so it cannot raise it: a higher figure is a misread.
    if (profit_adjusted !== null && profit_reported !== null && profit_adjusted > profit_reported) profit_adjusted = null;
    return { page: p.num, reported, assessed, divergence, profit_reported, profit_adjusted, source: flat.slice(Math.max(0, flat.search(REPORTED)), flat.search(REPORTED) + 320).trim() };
  }
  return null;
}

// ---- 2. net owned fund -------------------------------------------------------------------------------------------------------------

const NOF = /\bnet owned funds?\b|\bNOF\b/i;
const NOF_NEGATIVE = /(?:net owned funds?|\bNOF\b)[^.]{0,120}\b(?:negative|(?:fully |completely |substantially )?eroded|has become nil|turned negative)\b|\bnegative (?:net owned funds?|NOF)\b/i;
const NOF_SHORT = /(?:net owned funds?|\bNOF\b)[^.]{0,160}\b(?:(?:is|was|are|were|has fallen|have fallen|fell|stood|remains?|being) (?:below|less than|lower than|short of)|shortfall|does not meet|did not meet|not met|not maintained|in breach)\b|\b(?:shortfall in|unable to maintain|not maintained|failed to maintain)[^.]{0,60}(?:net owned funds?|\bNOF\b)/i;
/** A rule being quoted, or a denial, is not a statement that the company is short. */
const NOF_RULE = /\b(?:not less than|not (?:be )?(?:below|lower)|no shortfall|shall|should|if the|in case|in the event|whether|may|could|would)\b/i;

export function readOwnedFund(pages: PdfPage[]): { page: number; source: string } | null {
  for (const p of pages) {
    if (!NOF.test(p.text)) continue;
    for (const s of p.text.replace(/\s+/g, " ").split(/(?<=[.;])\s+(?=[A-Z(])/)) {
      if (s.length > 900 || !NOF.test(s) || NOF_RULE.test(s)) continue;
      if (NOF_NEGATIVE.test(s) || NOF_SHORT.test(s)) return { page: p.num, source: s.trim().slice(0, 400) };
    }
  }
  return null;
}

// ---- 3. maturity pattern -------------------------------------------------------------------------------------------------------------

export type MaturityPattern = {
  page: number; month: { in: number; out: number }; year: { in: number; out: number }; rows: string[];
  /** Rows printed one figure short, read in printed order (see bucketRows). */
  short_rows?: string[];
  /** Each bucket's money due in and out, in the table's own unit, with how many buckets fall within a month and within a year: what the Credit page draws. */
  buckets?: { in: number[]; out: number[]; month: number; year: number };
  /** The unit the table states for itself ("in Lakh", "In Crore"), when it does. */
  unit?: "crore" | "lakh" | "million" | null;
};
// "over 1 year & up to 3 years", "Over 3 Years to 5 Years", "over 10 years": a bucket that starts at a year or later. Counted in the heading to know how many
// buckets lie beyond a year: three in RBI's NBFC layout, five in the NHB layout for housing finance companies (DHFL FY2017-18: to 5, 7 and 10 years and over 10).
const OVER_YEARS = /over\s+(\d{1,2})\s*years?\b/gi;
const STATED_UNIT = /\(\s*(?:₹|Rs\.?|INR|`|H)?\s*in\s+(crore|lakh|lac|million)s?\s*\)/i;
const TITLE = /maturity pattern/i;
const SPLIT_MONTH = /8\s*(?:days?)?\s*(?:to|[-\u2013])\s*14/i;
const SIDE: [RegExp, "in" | "out"][] = [
  [/^(?:\W|\d|[ivx]+[.)])*(?:loans?(?: and| &) )?advances?\b|^(?:\W|\d)*investments?\b|^(?:\W|\d)*foreign currency assets?\b/i, "in"],
  [/^(?:\W|\d|[ivx]+[.)])*(?:(?:public|fixed|term) )?deposits?\b|^(?:\W|\d)*(?:market |bank |other )?borrowings?\b|^(?:\W|\d)*market\b|^(?:\W|\d)*foreign currency liabilit/i, "out"],
];
/** Rows that are neither money due in nor money due out, and totals of the rows above them. */
const NO_SIDE = /^(?:\W|\d)*(?:reserves?\b|share capital|equity\b|capital\b|total\b|net\b|cumulative\b)/i;
const sideOf = (label: string) => SIDE.find(([re]) => re.test(label))?.[1];
const CELL = /^(?:\(?-?\d[\d,]*(?:\.\d+)?\)?|[-\u2013\u2014])$/;
const cellValue = (t: string): number => (/^[-\u2013\u2014]$/.test(t) ? 0 : toNum(t) ?? 0);

/** The table's rows, whether a row is one line, has its label on the line above, or is printed one figure to a line. `label` is the words on the row's own line, joined
 * to the line above when they cannot be placed alone ("Advances" / "(Receivables under financing activity) 7,748.07 ...", "Foreign currency" / "assets - - -"). */
function bucketRows(block: string, width: number): { label: string; cells: number[]; text: string; short?: boolean }[] {
  const out: { label: string; cells: number[]; text: string; short?: boolean }[] = [];
  const name = (l: string) => (sideOf(l) || NO_SIDE.test(l) ? l : `${above} ${l}`.trim());
  let above = "", label = "", cells: number[] = [], text: string[] = [];
  for (const line of block.split("\n")) {
    const tokens = line.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    let k = tokens.length;
    while (k > 0 && CELL.test(tokens[k - 1])) k--;
    const words = tokens.slice(0, k).join(" "), figures = tokens.slice(k);
    if (words) {
      // New words end whatever was being collected: a row that never filled its buckets is a heading ("Over 1") or is not a row.
      if (label && !cells.length) above = label;
      // One figure short, and the rest add up to its total: the missing figure is a dash the text layer dropped (DHFL FY2017-18, Foreign Currency
      // Liabilities, p.215). Which bucket it sat in is not printed, so the figures are taken in printed order, which puts the most money in the early buckets.
      else if (label && cells.length === width - 1 && cells[cells.length - 1] > 0) {
        const total = cells[cells.length - 1], rest = cells.slice(0, -1);
        // Short and not adding up is a row that cannot be placed: its cells are left one short, so the table reader refuses the table rather than drop the row.
        const fits = Math.abs(rest.reduce((a, b) => a + b, 0) - total) <= Math.max(2, total * 0.002);
        out.push({ label: name(label), cells: fits ? [...rest, 0, total] : cells, text: text.join(" "), short: true });
      }
      label = words; cells = []; text = [];
    }
    if (figures.length) { cells.push(...figures.map(cellValue)); text.push(line.trim()); }
    if (cells.length === width) {
      out.push({ label: name(label), cells, text: text.join(" ") });
      above = ""; label = ""; cells = []; text = [];
    }
  }
  return out;
}

/** The year a table is headed with, when the heading or the next line gives one. */
const TITLE_YEAR = /maturity pattern[\s\S]{0,140}?\b(?:march|september|december|june)\b[^\n]{0,8}?\b(20\d\d)\b/gi;

export function readMaturityPattern(pages: PdfPage[]): MaturityPattern | null {
  // Both years are printed, sometimes on two pages. Only the latest one headed anywhere in the report is this year's; if that one cannot be read, nothing is.
  const latest = Math.max(0, ...pages.flatMap((p) => [...p.text.matchAll(TITLE_YEAR)].map((m) => Number(m[1]))));
  page: for (const p of pages) {
    if (!TITLE.test(p.text)) continue;
    const block = p.text.slice(p.text.search(TITLE));
    const year = [...block.matchAll(TITLE_YEAR)][0];
    if (year && year.index === 0 && Number(year[1]) < latest) continue;
    const head = block.slice(0, 900);
    const split = SPLIT_MONTH.test(head);
    // Buckets beyond a year, from the heading; RBI's NBFC layout (three) when the heading does not say ("1 to 3 years", "More than 5 Years", Cholamandalam).
    const long = longBuckets(head);
    const n = (split ? 10 : 8) + (long - 3);
    const read = readBlock(block, n, split ? 3 : 1, long);
    if (read) return { page: p.num, ...read, unit: unitOfTable(p.text) };
    // A table printed above its own title (Cholamandalam FY2020-21, p.167: the title comes after the figures): read the page from its first line.
    const wSplit = SPLIT_MONTH.test(p.text), wLong = longBuckets(p.text);
    const whole = readBlock(p.text, (wSplit ? 10 : 8) + (wLong - 3), wSplit ? 3 : 1, wLong);
    if (whole) return { page: p.num, ...whole, unit: unitOfTable(p.text) };
  }
  return null;
}

/** Buckets beyond a year. A heading that names fewer than three ("Over 1 year to 3 years, Over 3 to 5 years, Over 5 years" names two this way) is RBI's own layout,
 * which has three. */
function longBuckets(text: string): number {
  const n = [...text.matchAll(OVER_YEARS)].filter((m) => Number(m[1]) >= 1).length;
  return n >= 3 ? n : 3;
}

function unitOfTable(text: string): MaturityPattern["unit"] {
  const u = STATED_UNIT.exec(text)?.[1]?.toLowerCase();
  return u === "crore" || u === "lakh" || u === "million" ? u : u === "lac" ? "lakh" : null;
}

function readBlock(block: string, n: number, monthBuckets: number, long: number): Omit<MaturityPattern, "page" | "unit"> | null {
  const used = new Set<string>();
  const sum = { month: { in: 0, out: 0 }, year: { in: 0, out: 0 } };
  const per = { in: new Array<number>(n).fill(0), out: new Array<number>(n).fill(0) };
  const rows: string[] = [], shortRows: string[] = [];
  let advances = false, owed = false;
  for (const row of bucketRows(block, n + 1)) {
    if (row.cells.length !== n + 1) { if (sideOf(row.label)) return null; continue; }
    const total = row.cells[n], buckets = row.cells.slice(0, n);
    const key = row.label.toLowerCase().replace(/[^a-z]/g, "");
    if (used.has(key)) break; // last year's table follows with the same rows
    if (NO_SIDE.test(row.label) || row.cells.every((c) => c === 0)) continue; // a row of dashes hides nothing
    const side = sideOf(row.label);
    // Half a table is worse than none: a full row that cannot be placed, or does not add up, may be the borrowings, and leaving it out would hide a shortfall.
    if (!side || buckets.some((b) => b < 0) || Math.abs(buckets.reduce((a, b) => a + b, 0) - total) > Math.max(2, Math.abs(total) * 0.002)) return null;
    used.add(key);
    sum.year[side] += buckets.slice(0, n - long).reduce((a, b) => a + b, 0);
    sum.month[side] += buckets.slice(0, monthBuckets).reduce((a, b) => a + b, 0);
    buckets.forEach((b, i) => { per[side][i] += b; });
    if (/advance/i.test(row.label)) advances = true; // "Advance", singular, in DHFL FY2017-18
    if (side === "out" && total > 0) owed = true;
    rows.push(`${row.label}: ${row.cells.map(f2).join(" ")}`);
    if (row.short) shortRows.push(row.label);
  }
  return advances && owed ? { ...sum, rows, ...(shortRows.length ? { short_rows: shortRows } : {}), buckets: { in: per.in, out: per.out, month: monthBuckets, year: n - long } } : null;
}

// ---- what they say -------------------------------------------------------------------------------------------------------------------

export function lenderDisclosureFindings(pages: PdfPage[], lender: boolean): NoteFinding[] {
  if (!lender) return [];
  const out: NoteFinding[] = [];
  const d = readDivergence(pages);
  if (d && d.divergence > 0) {
    const share = d.divergence / d.reported;
    const loss = d.profit_adjusted !== null && d.profit_adjusted < 0 && (d.profit_reported ?? 0) > 0;
    const severity = loss || share >= 0.25 ? "high" : share >= 0.05 ? "medium" : null;
    if (severity) out.push({
      id: "lender_divergence", severity, page: d.page,
      title: `The RBI found gross NPAs of ${f2(d.assessed)} where the company reported ${f2(d.reported)}: ${Math.round(share * 100)}% more`,
      detail: `${loss ? `After the provisions the RBI asked for, reported profit of ${f2(d.profit_reported!)} becomes a loss of ${f2(Math.abs(d.profit_adjusted!))}. ` : d.profit_adjusted !== null && d.profit_reported !== null ? `Reported profit ${f2(d.profit_reported)}, after the adjustment ${f2(d.profit_adjusted)}. ` : ""}It relates to the year the RBI inspected, which can be the one before. As printed, in the table's own unit: "${d.source}"`,
    });
  }
  const nof = readOwnedFund(pages);
  if (nof) out.push({ id: "lender_owned_fund", severity: "high", page: nof.page, title: "Net owned fund is negative or below the minimum an NBFC must hold", detail: `As printed: "${nof.source}" An NBFC's registration depends on it.` });
  const m = readMaturityPattern(pages);
  if (m) {
    const gap = (x: { in: number; out: number }) => (x.out > 0 ? (x.out - x.in) / x.out : 0);
    const month = gap(m.month), year = gap(m.year);
    const short = m.short_rows?.length ? ` ${m.short_rows.join(", ")} printed one figure short and is read in printed order, the earliest buckets first.` : "";
    const words = `Rows, in the table's own unit: ${m.rows.join(" / ")}.${short}`;
    const omits = "The note leaves out cash in hand and undrawn bank lines, so read it with the liquidity note.";
    if (month > 0.2) out.push({ id: "lender_alm_month", severity: "medium", page: m.page, title: `Within a month, ${Math.round(month * 100)}% of what falls due is not covered by what falls in`, detail: `Due out ${f2(m.month.out)}, due in ${f2(m.month.in)}. RBI's limit for an NBFC's 15-30 day bucket is 20%. ${omits} ${words}` });
    if (year >= 0.1) out.push({ id: "lender_alm_year", severity: "medium", page: m.page, title: `Within a year, ${Math.round(year * 100)}% of what falls due is not covered by what falls in`, detail: `Due out ${f2(m.year.out)}, due in ${f2(m.year.in)}: it borrows short to lend long and must refinance the difference. ${omits} ${words}` });
  }
  return out;
}
