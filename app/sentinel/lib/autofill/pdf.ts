// Sentinel autofill - reading the statement pages of a filing without a model.
//
// What it does, in order:
//   1. picks the statement pages (extraction.ts scores every page) and the basis the company is compared on;
//   2. reads each page's column headers: which dates, and whether each column is a year, a quarter, a
//      nine-month or an "as at" balance;
//   3. reads every row: the printed label, then the figures that trail it, dropping a note-number column;
//   4. matches labels to fields (labels.ts), keeps the best line per field and sums the ones printed twice;
//   5. works out what is not printed (derive.ts) and says so;
//   6. builds one period per column, merged across statements by end date.
//
// It never invents a number: a field is either a printed figure, a stated arithmetic combination of printed
// figures (marked "derived"), or empty.

import { repairShiftedFont } from "./fontShift";
import { parseNumberInput } from "../fields";
import { extractKeyAuditMattersText, findKeyAuditMattersPages, selectStatementPages, type PdfPage } from "../extraction";
import { detectUnitInText } from "../units";
import { runAnnualReportChecks, summariseChecks } from "./annualChecks";
import type { NumericField } from "../fields";
import { readAnnualNotes, summarise as summariseNotes } from "./notes";
import { readUnbilledTotals, type UnbilledRead } from "./unbilled";
import { checkAndDowngrade, deriveFields, type Raw } from "./derive";
import { matchLabel, normaliseLabel, statementOfHeading, type StatementKind, type Target } from "./labels";
import { findDates, findFiscalYearRanges, isPeriodEdge, periodForEndDate } from "./periods";
import { AutofillError, type AutofillOptions, type AutofillPeriod, type AutofillResult, type Confidence } from "./types";
import type { Basis, PeriodType } from "../types";

// ---------------------------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------------------------

const AMOUNT = /^(?:\(-?\d[\d,]*(?:\.\d+)?\)|-?\d[\d,]*(?:\.\d+)?)$/;
const DASH = /^[-–—]$/;

export type Row = {
  label: string; tokens: string[]; text: string;
  /** The words printed on the line above with no figures, when they read as the start of this label ("PROFIT BEFORE EXCEPTIONAL ITEMS" over "AND TAX"). */
  lead?: string;
  /** Printed under a "Total tax" heading, the block that repeats a year's tax after a discontinued operation. */
  totalTaxBlock?: boolean;
};

const cleanToken = (t: string) => t.replace(/−/g, "-").replace(/₹/g, "");

/** Split a line into its label and the figures that trail it. Figures are only read from the END of the
 * line, so a number inside the label ("refer note 35", "FY 2026") is never taken for an amount. */
export function splitRow(line: string): { label: string; tokens: string[] } | null {
  const parts = line.trim().split(/[\t ]+/).map(cleanToken).filter((p) => p.length > 0);
  const tokens: string[] = [];
  let i = parts.length;
  while (i > 0 && (AMOUNT.test(parts[i - 1]) || DASH.test(parts[i - 1]))) {
    tokens.unshift(parts[i - 1]);
    i--;
  }
  if (tokens.length === 0) return null;
  return { label: parts.slice(0, i).join(" "), tokens };
}

/** Lines whose label wraps onto the next line ("... other than micro enterprises and" / "small enterprises 450.00 420.00")
 * are joined, so the label is whole before it is matched. */
// Last year's figure printed on a line of its own under this year's ("Share capital  A  186.30" / "\t185.91", Larsen & Toubro FY16): the second line
// starts with a tab and holds one figure, so it is this row's second column. Without the join every row of those statements had one figure, and the
// balance sheet and cash flow were not read at all.
const ONE_FIGURE = /^\t\s*\(?-?[\d,]+(?:\.\d+)?\)?\s*$/;
const ENDS_IN_FIGURE = /(?:^|[\s\t])\(?-?[\d,]+(?:\.\d+)?\)?\s*$/;
export function mergeSplitFigures(lines: string[]): string[] {
  const merged: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i];
    const nxt = lines[i + 1];
    if (nxt !== undefined && ONE_FIGURE.test(nxt) && ENDS_IN_FIGURE.test(cur) && !ONE_FIGURE.test(cur)) {
      merged.push(`${cur.replace(/\s+$/, "")} \t${nxt.trim()}`);
      i++;
    } else merged.push(cur);
  }
  return merged;
}

export function joinWrappedLines(lines: string[]): string[] {
  const out: string[] = [];
  lines = mergeSplitFigures(lines);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const next = lines[i + 1]?.trim();
    const after = lines[i + 2]?.trim();
    // A label printed over two lines with its figures on a third ("Profit / (Loss) for the year (after adjustment for share" / "of associates and
    // minority interest)" / "(291139.19)  (125676.60)").
    // In a statement printed in capitals the second line starts with a capital too ("XI SHARE OF (LOSSES) / PROFIT ATTRIBUTABLE TO MINORITY" / "INTEREST, (NET)" /
    // "(95.03)  (74.77)", JSW Steel FY2015-16).
    const capitals = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase();
    // A line that opens with its own item marker ("(i) Borrowings", "(ii) Lease liabilities") is the next item, not the end of the line above: joining it
    // to "a) Financial Liabilities" left KPI Green, Sintex and Gammon with no borrowings read.
    // Also with no opening bracket: "4) Non Current Liabilities" over "a) Long Term Borrowings  4  84,537.24" (Jyoti Structures, Videocon FY16-17).
    const item = (s: string | undefined) => !!s && /^\(?(?:[ivx]{1,4}|[a-h])\)\s/i.test(s);
    // A line that stops on a word that cannot end a label ("Net Cash (Used) / Flow in / from Operating" / "Activities (A)" / "(19813.62)  217199.07",
    // Bhushan Steel FY16) runs on, whatever the case of the next line.
    const runsOn = (s: string) => /\b(?:of|from|in|and|to|the|for|on|by|before|after|operating|investing|financing)\s*$|[\/&,-]\s*$/i.test(s);
    if (next && after && !item(next) && !splitRow(line) && !splitRow(next) && (/^[a-z(&,]/.test(next) || (capitals(line) && capitals(next)) || runsOn(line)) && splitRow(after)?.label === "" && line.length > 12 && !/[.:]$/.test(line)) {
      out.push(`${line} ${next} ${after}`);
      i += 2;
    } else if (next && !item(next) && !splitRow(line) && splitRow(next) && /^[a-z(&,]/.test(next) && line.length > 12 && !/[.:]$/.test(line)) {
      out.push(`${line} ${next}`);
      i++;
    } else {
      out.push(line);
    }
  }
  return out;
}

function tokenValue(token: string): number {
  if (DASH.test(token)) return 0; // a dash in a statement means nil
  return parseNumberInput(token).value ?? 0;
}

// ---------------------------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------------------------

/** "foreign" is a column in a second currency printed beside the reporting one ("` in crore | USD in million", Wockhardt FY2013-14): never read. */
export type ColKind = "year" | "quarter" | "nine" | "half" | "unknown" | "foreign";
export type Column = { end_date: string | null; kind: ColKind };

const KIND_PHRASES: [RegExp, ColKind][] = [
  [/(?:three|3)\s+months?\s+ended|quarter(?:ly)?\s+ended/gi, "quarter"],
  [/(?:nine|9)\s+months?\s+ended/gi, "nine"],
  [/(?:six|6)\s+months?\s+ended|half[\s-]*year(?:ly)?\s+ended/gi, "half"],
  [/(?:twelve|12)\s+months?\s+ended|(?:for\s+the\s+)?year\s+ended|year\s+to\s+date|as\s+at|as\s+on|as\s+of/gi, "year"],
];

/** The columns a page's header describes, left to right. A header can be one line or several, and name the
 * kind once for a group ("Quarter ended  31.12.25  30.09.25  31.12.24") or once per column. */
// How many columns each group header usually covers in a SEBI results layout: a quarter has three (this
// quarter, the previous one, the same quarter last year), a nine-month or half-year period two (this year and
// last), a full year one.
const GROUP_SIZE: Record<ColKind, number> = { quarter: 3, nine: 2, half: 2, year: 1, unknown: 1, foreign: 1 };

// A column's own currency, printed under or over its date. A report that prints a second currency beside its own (a convenience translation) heads every
// column with one of these; the foreign ones are marked and left unread, so they cannot mix with the reporting currency's figures.
const OWN_UNIT = /(?:`|\u20b9|rs\.?|inr)\s*in\s+(?:crores?|lakhs?|lacs?|millions?|thousands?)|\bin\s+(?:crores?|lakhs?)\b/gi;
const FOREIGN_UNIT = /\b(?:usd|us\$|us\s+dollars?|eur|euro|gbp)\b\s*(?:in\s+)?(?:millions?|mn|thousands?)?/gi;

function markForeignColumns(text: string, dates: { index: number }[], cols: Column[]): Column[] {
  const units = [...[...text.matchAll(OWN_UNIT)].map((m) => ({ index: m.index ?? 0, foreign: false })), ...[...text.matchAll(FOREIGN_UNIT)].map((m) => ({ index: m.index ?? 0, foreign: true }))].sort((a, b) => a.index - b.index);
  const foreign = units.filter((u) => u.foreign).length;
  // Only when every column carries its own unit, and both currencies appear, is the layout this one.
  if (foreign === 0 || units.length !== cols.length || foreign === units.length) return cols;
  // Each date takes the unit printed after it and before the next date; with none there, the one printed just before it.
  return cols.map((c, i) => {
    const from = dates[i].index, to = i + 1 < dates.length ? dates[i + 1].index : Infinity;
    const u = units.find((x) => x.index > from && x.index < to) ?? [...units].reverse().find((x) => x.index < from);
    return u?.foreign ? { ...c, kind: "foreign" as ColKind } : c;
  });
}

// The first month of a span printed as a column heading ("April 2017 - March 2018", Gammon): the column ends with the second.
const SPAN_START = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+\d{4}\s*(?:-|\u2013|to)\s*(?=(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+\d{4}\b)/gi;

export function readColumns(headerLines: string[], fyStartMonth = 4): Column[] {
  const text = headerLines.join("\n").replace(SPAN_START, "");
  const dates = [...findDates(text).filter((d) => isPeriodEdge(d.iso)), ...findFiscalYearRanges(text, fyStartMonth)].sort((a, b) => a.index - b.index);
  const cols = readColumnKinds(text, dates);
  return cols.length === dates.length ? markForeignColumns(text, dates, cols) : cols;
}

function readColumnKinds(text: string, dates: { index: number; iso: string }[]): Column[] {
  // A column is headed by a month's last day, or by its first for an opening balance sheet ("As at 1 April 2022"), which must be kept or the other columns shift. Any other date is
  // the day the accounts were signed (Shriram Transport FY2020-21 prints its signature block above the figures: "April 29, 2021" four times), never a column.
  if (dates.length === 0) return [];
  const phrases: { index: number; kind: ColKind }[] = [];
  for (const [re, kind] of KIND_PHRASES) for (const m of text.matchAll(re)) phrases.push({ index: m.index ?? 0, kind });
  phrases.sort((a, b) => a.index - b.index);

  const firstDate = dates[0].index;
  const allBefore = phrases.length > 0 && phrases.every((p) => p.index < firstDate);
  if (allBefore) {
    // One phrase per column, printed on a row above the dates.
    if (phrases.length === dates.length) return dates.map((d, i) => ({ end_date: d.iso, kind: phrases[i].kind }));
    // Group headers on their own row ("Quarter ended | Nine months ended | Year ended") above the date row.
    const sizes = phrases.map((p) => GROUP_SIZE[p.kind]);
    if (sizes.reduce((n, s) => n + s, 0) === dates.length) {
      const cols: Column[] = [];
      phrases.forEach((p, gi) => { for (let k = 0; k < sizes[gi]; k++) cols.push({ end_date: dates[cols.length].iso, kind: p.kind }); });
      return cols;
    }
    // Cannot place the groups: trust only the first one, for the columns it can cover.
    const first = phrases[0].kind;
    return dates.map((d, i) => ({ end_date: d.iso, kind: i < GROUP_SIZE[first] ? first : "unknown" }));
  }
  // A phrase applies to the dates that follow it, until the next phrase.
  let kind: ColKind = phrases.length === 0 ? "year" : "unknown";
  const cols: Column[] = [];
  let p = 0;
  for (const d of dates) {
    while (p < phrases.length && phrases[p].index < d.index) kind = phrases[p++].kind;
    cols.push({ end_date: d.iso, kind });
  }
  return cols;
}

// ---------------------------------------------------------------------------------------------
// One page
// ---------------------------------------------------------------------------------------------

type Candidate = { target: Target; weight: number; sum: boolean; row: Row; page: number; values: number[]; aligned: boolean };

type PageRead = {
  page: number;
  statement: StatementKind;
  columns: Column[];
  candidates: Candidate[];
  noteColumn: boolean;
  notes: string[];
};

function statementCounts(lines: string[]): Record<StatementKind, number> {
  const counts: Record<StatementKind, number> = { pl: 0, bs: 0, cf: 0 };
  for (const l of lines) {
    const row = splitRow(l);
    if (!row) continue;
    for (const kind of ["pl", "bs", "cf"] as StatementKind[]) if (matchLabel(row.label, kind)) counts[kind]++;
  }
  return counts;
}

function inferStatement(lines: string[]): StatementKind {
  const counts = statementCounts(lines);
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] as StatementKind) ?? "pl";
}

/** A page with no statement heading usually continues the statement before it, but some reports print the heading only in the margin
 * ("CONSOLIDATED FINANCIAL STATEMENTS" over a profit and loss page that follows the balance sheet). When the page's own lines are plainly
 * another statement's (several of them, and hardly any of the previous one's), they win. */
function continuedStatement(lines: string[], previous: StatementKind): StatementKind {
  const counts = statementCounts(lines);
  const [best, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] as [StatementKind, number];
  return best !== previous && n >= 4 && counts[previous] * 3 <= n ? best : previous;
}

function previousYear(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y - 1, m, 0)).getUTCDate();
  return `${y - 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

const NOTE_REF = /^(?:\d{1,3}|\d{1,2}\.\d{1,2})$/;
const RUNNING_HEAD = /\b(?:annual|integrated)\s+report\b/i;
const NOTE_REF_TAIL = /\s+\d{1,2}\s?\([a-z]{1,2}\)$/i;
// A list of dotted note references ("Depreciation and amortization expenses  2.2, 2.4.2 and 2.21  4,902  4,812"): the last
// reference is taken as the note column, and the rest ("2.2, 2.4.2 and") is left on the label, where it stops the label matching.
const NOTE_LIST_TAIL = /(?:\s+(?:\d{1,2}(?:\.\d{1,2}){1,2},?|and|&))+$/i;
// A schedule letter in place of a note number, before Ind AS: "Finance costs  P", "Current tax  Q(5)" (L&T FY2015-16). One capital letter, alone, at the end.
const SCHEDULE_REF_TAIL = /\s+[A-Z](?:\((?:\d{1,2}|[IVX]{1,4})\))?$/;
// Two note references joined ("Depreciation and amortisation expenses  12 & 25(6)", JSW Steel FY16).
const NOTE_PAIR_TAIL = /\s+\d{1,2}(?:\s?\(\w{1,3}\))?\s*(?:&|and|,)\s*\d{1,2}(?:\s?\(\w{1,3}\))?$/i;
// A note number with a letter ("Equity share capital  23A  16,407", Cholamandalam FY21).
const NOTE_LETTER_TAIL = /\s+\d{1,2}[A-Z]$/;
// The step a cash flow total names after its label: "Net cash (used in)/generated from Operating Activities [A]" (Alok), "... operating activities (a)"
// (Gensol), "... Operating Activities [I]  [E+F] = [G]" (Jyoti Structures). Taken off, one at a time from the end.
const STEP_TAIL = /\s*(?:\[[A-Z0-9+\-=\s]{1,12}\]|\((?:[A-Za-z]|[IVX]{1,4}|[ivx]{1,4})\)|=)$/;
const stripSteps = (label: string) => {
  // "Cash generated from operations [A]" (Coffee Day FY19), printed after the taxes paid, is the section's total: the marker says so.
  if (/^cash generated from operations\s*[\[(]A[\])]$/i.test(label.trim())) return "Net cash from operating activities";
  let t = label;
  for (let i = 0; i < 4 && STEP_TAIL.test(t); i++) t = t.replace(STEP_TAIL, "");
  return t.trim() || label;
};
const stripNoteRefs = (label: string) => {
  const t = stripSteps(label.replace(NOTE_PAIR_TAIL, "").replace(NOTE_REF_TAIL, "").replace(NOTE_LETTER_TAIL, "").replace(SCHEDULE_REF_TAIL, ""));
  const m = t.match(NOTE_LIST_TAIL);
  return m && /\d\.\d/.test(m[0]) ? t.slice(0, m.index).trim() : t;
};

type Parent = { name: string; heading: RegExp; parts: { pattern: RegExp; targets: Target[] }[] };
const PARENTS: Parent[] = [
  { name: "Trade receivables", heading: /^trade receivables$/i, parts: [{ pattern: /^billed$/i, targets: ["trade_receivables"] }, { pattern: /^unbilled$/i, targets: ["trade_receivables", "unbilled_revenue"] }] },
  // The two statutory lines feed the same pair of fields the label rules use, so the total is worked out (and labelled as worked out) in one place.
  { name: "Trade payables", heading: /^trade payables$/i, parts: [{ pattern: /dues of creditors other than/i, targets: ["payables_other"] }, { pattern: /dues of (?:micro|small)/i, targets: ["payables_micro"] }] },
];

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Columns named by a day and month printed once ("year ended 31 March", "As at March 31") and a row of bare, consecutive years ("2021  2020"). */
export function bareYearColumns(headerLines: string[]): Column[] {
  const text = headerLines.join(" ");
  const m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\b(?!,?\s+\d{4})|\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?\b,?(?!\s*\d{4})/i.exec(text);
  if (!m) return [];
  const day = Number(m[1] ?? m[4]);
  const month = MONTHS.indexOf((m[2] ?? m[3]).toLowerCase()) + 1;
  for (const line of headerLines) {
    const rest = line.replace(/\b(?:particulars|notes?|no|ref)\b\.?/gi, " ").replace(/\s+/g, " ").trim();
    if (!/^(?:(?:19|20)\d{2}\s+)+(?:19|20)\d{2}$/.test(rest)) continue;
    const years = rest.split(/\s+/).map(Number);
    if (!years.every((y, i) => i === 0 || y === years[i - 1] - 1)) continue;
    const kind: ColKind = /as\s+(?:at|on|of)/i.test(text) || /year\s+ended|twelve\s+months|for\s+the\s+year/i.test(text) ? "year" : "unknown";
    return years.map((y) => {
      const last = new Date(Date.UTC(y, month, 0)).getUTCDate();
      return { end_date: `${y}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`, kind };
    });
  }
  return [];
}

const WORKING_CAPITAL = new Set<string>(["trade_receivables", "trade_payables", "inventory"]);

function readPage(page: PdfPage, previous: StatementKind | null, fyStart: number): PageRead {
  const rawLines = page.text.split(/\r?\n/);
  const lines = joinWrappedLines(rawLines);
  // A cash flow statement that opens on its first section ("A. CASH FLOW FROM OPERATING ACTIVITIES") with its title printed after the table (JSW Steel FY16,
  // p.182) is a cash flow statement, not more of the profit and loss account before it.
  // It comes before the heading test, which a row of the page can mislead: "Net profit as per statement of profit & loss before tax" (Gensol FY24, p.192).
  const opensCashFlow = rawLines.slice(0, 12).some((l) => /^\s*(?:\(?[A-Z][.)]\s*)?cash\s+flows?\s+(?:from|used\s+in)\s+operating\s+activities\b/i.test(l));
  // A title lower down, under the signature block of the statement before it ("Balance Sheet as at March 31, 2016" on L&T FY16's p.230), names the page.
  const lowerTitle = rawLines.slice(12, 70).find((l) => l.trim().length <= 100 && /^\s*(?:(?:standalone|consolidated)\s+)?(?:balance\s+sheet|statement\s+of\s+(?:profit|cash)|cash\s+flow\s+statement)\b/i.test(l));
  const statement = opensCashFlow ? "cf" : statementOfHeading(rawLines.slice(0, 12).join(" ")) ?? (lowerTitle ? statementOfHeading(lowerTitle) : null) ?? (previous ? continuedStatement(lines, previous) : inferStatement(lines));
  const notes: string[] = [];

  // The header is whatever sits between the title and the first line item. The title itself ("... for the year
  // ended 31 March 2026") repeats the first column's date, so it is only used if nothing else carries one.
  const header: string[] = [];
  const titles: string[] = [];
  const top = rawLines.slice(0, 70); // a signature block can fill forty lines above the column heads (Mahindra Finance FY2018-19)
  for (let i = 0; i < top.length; i++) {
    const l = top[i];
    // The running head of an annual report ("Integrated Annual Report 2025-26   282") names a fiscal year and is not a column: read as one, it shifts every
    // figure a column to the right and the previous year is lost.
    if (RUNNING_HEAD.test(l)) continue;
    // The signature block of the page before ("Date: 30th June, 2021"), when the text extraction puts it at the top, names the signing date, not a column.
    if (/^\s*(?:date|dated|place)\s*[:\-]/i.test(l)) continue;
    const r = splitRow(l);
    if (r && matchLabel(r.label, statement)) break;
    // A page that opens with the end of the page before (L&T: the signature block "Mumbai, May 25, 2016" above "Consolidated Statement of Profit and
    // Loss ..."): what sits above the statement's title is not its header.
    // A title carries no figures: "Net profit as per statement of profit & loss before tax  77.90  33.15" (Gensol FY24, p.192) is a row.
    // A title's own date ("Consolidated Balance Sheet as at March 31, 2016") splits like figures, so a line with a date in it is still a title.
    if (statementOfHeading(l) && !(r && r.tokens.length >= 2 && findDates(l).length === 0)) {
      titles.push(l);
      header.length = 0;
      // The title's date on the line under it ("... FOR THE YEAR ENDED" / "MARCH 31, 2018  crore", HCC) belongs to the title, not the columns.
      if (/\b(?:for\s+the(?:\s+(?:year|period)\s+ended)?|as\s+(?:at|on))\s*$/i.test(l) && i + 1 < top.length && findDates(top[i + 1]).length === 1) titles.push(top[++i]);
      continue;
    }
    // A title broken over two lines ("STATEMENT OF" / "PROFIT AND LOSS for the year ended 31st March, 2016", Tata Steel).
    if (i + 1 < top.length && /^\s*(?:(?:standalone|consolidated)\s+)?statement(?:\s+of)?\s*$/i.test(l) && statementOfHeading(`${l.trim()} ${top[i + 1].trim()}`)) {
      titles.push(`${l.trim()} ${top[i + 1].trim()}`);
      header.length = 0;
      i++;
      continue;
    }
    header.push(l);
  }
  let columns = readColumns(header, fyStart);
  if (columns.length === 0) columns = readColumns(titles, fyStart);
  // The title and the column heads printed after the table (the order the text extraction gave, Monnet): read the lines under a title found lower down.
  if (columns.length === 0) {
    const at = rawLines.findIndex((l) => statementOfHeading(l) != null && !titles.includes(l));
    if (at >= 0) {
      const late: string[] = [];
      for (const l of rawLines.slice(at + 1, at + 9)) {
        const r = splitRow(l);
        if (r && matchLabel(r.label, statement)) break;
        late.push(l);
      }
      // The title's own date ("For The Year Ended 31st March 2016") is not a column when the column heads name two.
      const heads = readColumns(late.filter((l) => !/^\s*for\s+the\s+(?:year|period)\s+ended\b/i.test(l)), fyStart);
      const found = heads.length >= 2 ? heads : readColumns(late, fyStart);
      if (found.length >= 2) columns = found;
    }
  }
  // "For the year ended 31 March" over "Particulars  Note No.  2021  2020": the day and month are printed once and each column carries only its year.
  if (columns.length < 2) {
    const yearsOnly = bareYearColumns(header);
    if (yearsOnly.length >= 2) columns = yearsOnly;
  }
  // A title printed under the heading ("FOR THE YEAR ENDED 31ST MARCH, 2016") repeats the first column's date: read as a column, it shifts every figure
  // one column to the right. It is dropped when the lines left still name at least two columns.
  // The same for a balance sheet's "as at 31 March 2016" printed under its title, over columns headed "31-Mar-16" and "31-Mar-15".
  const titleDate = (l: string) =>
    ((/^\s*for\s+(?:the\s+)?(?:financial\s+)?(?:year|period|twelve\s+months)\s+end(?:ed|ing)\b/i.test(l) || /^\s*as\s+(?:at|on)\s+\S.{0,30}$/i.test(l.trim())) && findDates(l).length === 1) ||
    // The statement's own title with its date: "Consolidated Balance Sheet as at March 31, 2016" over "As at 31-3-2016" / "As at 31-3-2015" (L&T FY16).
    (/(?:balance\s+sheet|statement\s+of\s+profit\s+and\s+loss|profit\s+and\s+loss\s+(?:statement|account)|cash\s+flow\s+statement|statement\s+of\s+cash\s+flows?)\s+(?:as\s+(?:at|on)|for\s+the\s+(?:year|period)\s+ended)\b/i.test(l) && findDates(l).length === 1) ||
    // "For the period 1st January, 2016 to 31st March, 2017" (Videocon's fifteen months) names the span, not two columns.
    (/^\s*for\s+the\s+(?:financial\s+)?(?:year|period)\s+(?:from\s+)?\S.{0,40}\bto\b/i.test(l) && findDates(l).length === 2);
  if (header.some(titleDate)) {
    const without = readColumns(header.filter((l) => !titleDate(l)), fyStart);
    if (without.length >= 2 && without.length < columns.length) columns = without;
  }

  // The same year printed over both columns ("For the year ended 31.03.2016" twice, JSW Steel FY16 consolidated cash flow) is a slip in the report:
  // a statement's second column is the year before. Without this the second column folds into the first and last year is lost.
  if (columns.length === 2 && columns[0].end_date === columns[1].end_date && columns[0].kind === columns[1].kind && columns[0].kind === "year" && columns[0].end_date) {
    const d = columns[0].end_date as string;
    columns = [columns[0], { ...columns[1], end_date: `${Number(d.slice(0, 4)) - 1}${d.slice(4)}` }];
    notes.push(`p.${page.num} prints ${d} over both columns; the second is read as the year before.`);
  }

  const rows: Row[] = [];
  // A label wrapped over two lines: "PROFIT BEFORE EXCEPTIONAL ITEMS" over "AND TAX  840.84 ..."; "PROFIT/(LOSS) OF ASSOCIATES AND" over "MINORITY INTEREST
  // 842.79 ..." (Wockhardt FY2013-14). The line with the figures keeps the words above it, so its last words alone are not mistaken for another line.
  // Only a line that stops mid-phrase ("... ASSOCIATES AND") or a line that starts mid-phrase ("AND TAX") is a wrapped label; a heading such as
  // "Adjustments for:" is not (JSW Steel, Nucleus: the depreciation line under it on the cash flow page).
  const JOINS_ON = /\b(and|of|or)\s*$|&\s*$/i, JOINS_FROM = /^\s*(and|of|or|before|after)\b/i;
  // A tax block repeated as a total after a discontinued operation ("(XIV) Total Tax:" over current, earlier-year and deferred tax, Srei FY2019-20): the
  // lines under that heading are the year's tax, so they outrank the same words printed for the continuing operations above.
  let totalTaxBlock = false;
  for (let i = 0; i < lines.length; i++) {
    const r = splitRow(lines[i]);
    if (!r && /^total tax( expenses?)?$/.test(normaliseLabel(lines[i]))) totalTaxBlock = true;
    if (!r || r.label.length <= 1) continue;
    const prevText = i > 0 ? lines[i - 1].trim() : "";
    const lead = i > 0 && !splitRow(lines[i - 1]) && /[a-z]{2}/i.test(prevText) && prevText.length <= 120 && (JOINS_ON.test(prevText) || JOINS_FROM.test(r.label)) ? prevText : undefined;
    const extra: Partial<Row> = { ...(lead ? { lead } : {}), ...(totalTaxBlock ? { totalTaxBlock } : {}) };
    // Each year's figure on a line of its own ("Revenue from operations (net)  102631.69" over "92004.58", L&T): with the header giving the
    // column count, a row one figure short takes the label-less line under it.
    const next = i + 1 < lines.length ? splitRow(lines[i + 1]) : null;
    if (columns.length >= 2 && next && next.label === "" && r.tokens.length >= 1 && r.tokens.length + next.tokens.length === columns.length) {
      // A lettered note reference ("Property, plant and equipment 8(a) 8,259 8,346") is not an amount, so it is left on the end of the label: take it off.
      rows.push({ label: stripNoteRefs(r.label), tokens: [...r.tokens, ...next.tokens], text: `${lines[i]} ${lines[i + 1]}`, ...extra });
      i++;
      continue;
    }
    rows.push({ label: stripNoteRefs(r.label), tokens: r.tokens, text: lines[i], ...extra });
  }

  // A note-number column ("Revenue from operations  24  1,000.00  900.00") shows up as one extra small
  // integer in front of the figures. With the header giving the column count it is exact; without, it is
  // inferred from how many rows carry that extra integer.
  // A note reference is a small integer ("24") or a dotted one ("2.18", used by Infosys). A dotted figure is only ever read as a note
  // when its row has one token more than the columns, or the page's other rows show the pattern, so a genuine "12.50" amount is safe.
  const small = (t: string) => /^\d{1,3}$/.test(t) || /^\d{1,2}\.\d{1,2}$/.test(t) || /^\d{1,2},\d{1,2}$/.test(t); // the last: "2.1, 2.3" read by OCR as "21,23" - not a valid amount
  let noteColumn = false;
  const expected = columns.length;
  if (expected > 0) {
    const withExtra = rows.filter((r) => r.tokens.length === expected + 1 && small(r.tokens[0])).length;
    const exact = rows.filter((r) => r.tokens.length === expected).length;
    // A "Note" column headed as such ("Particulars  Note  As at March 31,") counts even where most lines (totals, sub-lines) carry no note.
    const headedNote = header.some((l) => /\bparticulars\b.*\bnotes?\b|\bnotes?(?:\s+no\.?)?\s+(?:as\s+at|(?:year|period)\s+ended)\b/i.test(l));
    noteColumn = withExtra > 0 && (withExtra >= exact * 0.4 || headedNote);
    // "As at March 31," over a bare "2026  2025" reads as ONE date, yet the rows carry a note number and two years of figures.
    if (!noteColumn && expected === 1) {
      const noteAndTwo = rows.filter((r) => r.tokens.length === 3 && small(r.tokens[0])).length;
      const two = rows.filter((r) => r.tokens.length === 2).length;
      // The same with a third, opening-balance column (Cholamandalam FY2018-19): "Cash and Cash Equivalents  5  3,13,893  25,379  27,404".
      const noteAndThree = rows.filter((r) => r.tokens.length === 4 && small(r.tokens[0])).length;
      const three = rows.filter((r) => r.tokens.length === 3 && !small(r.tokens[0])).length;
      noteColumn = (noteAndTwo > 0 && noteAndTwo >= two * 0.4) || (noteAndThree >= 3 && noteAndThree >= three * 0.4);
    }
  } else {
    const wide = rows.filter((r) => r.tokens.length >= 3);
    noteColumn = wide.length >= 3 && wide.filter((r) => small(r.tokens[0])).length / wide.length >= 0.6;
  }

  // One date for two columns of figures: a year statement that prints only "year ended 31 March 2026" above a
  // current and a previous-year column.
  const lengths = new Map<number, number>();
  for (const r of rows) {
    const n = noteColumn && r.tokens.length >= 3 && small(r.tokens[0]) ? r.tokens.length - 1 : r.tokens.length;
    if (n >= 2) lengths.set(n, (lengths.get(n) ?? 0) + 1);
  }
  const modal = [...lengths.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
  if (columns.length === 1 && modal === 2 && columns[0].kind === "year" && columns[0].end_date) {
    columns = [...columns, { end_date: previousYear(columns[0].end_date), kind: "year" }];
    notes.push(`Page ${page.num} names one date but prints two columns; the second was read as the previous year.`);
  }

  const notePageColumns = /\bnotes?\s+(?:no\.?\s+)?page\b/i.test(header.join(" ").replace(/\s+/g, " ")); // on one line, or "Note / No. / Page No." over three (Trent)
  const candidates: Candidate[] = [];
  // The same, with the net figures on a line of their own under the excise row: "Less : Excise Duty  1,979,156,243  2,498,297,385" / "18,271,084,594  31,856,182,191".
  if (statement === "pl" && columns.length >= 2) {
    for (let i = 0; i + 1 < lines.length; i++) {
      const r = splitRow(lines[i]);
      if (!r || !/^less excise duty( on sales| recovered on sales| on sale of goods)?$/.test(normaliseLabel(r.label)) || r.tokens.length !== columns.length) continue;
      const net = splitRow(lines[i + 1]);
      if (!net || net.label !== "" || net.tokens.length !== columns.length) continue;
      candidates.push({ target: "revenue_from_operations", weight: 4, sum: false, row: { label: "Revenue from operations, net of excise duty", tokens: net.tokens, text: lines[i + 1] }, page: page.num, values: net.tokens.map(tokenValue), aligned: true });
    }
  }
  // A total printed with no label under a heading that carries no figures: "Exceptional items" over "Provision for impairment of investment in subsidiaries
  // - (2,002.31)" and a bare "- (2,002.31)"; "Tax expense" over current and deferred taxes and a bare "2,795.24  3,351.12" (Sasken FY2021-22). Taken as the
  // heading's figure only when the lines between add up to it in every column, and before the next profit line.
  if (statement === "pl" && columns.length >= 1) {
    for (let i = 0; i < lines.length; i++) {
      if (splitRow(lines[i])) continue;
      const head = lines[i].trim();
      const hm = /[a-z]{3}/i.test(head) ? matchLabel(head, statement) : null;
      if (!hm || (hm.target !== "exceptional_items" && hm.target !== "tax_expense")) continue;
      const parts: number[][] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
        const r = splitRow(lines[j]);
        if (!r) { if (/[a-z]{3}/i.test(lines[j])) continue; else break; }
        const rm = r.label ? matchLabel(r.label, statement) : null;
        if (rm && (rm.target === "profit_before_tax" || rm.target === "profit_after_tax" || rm.target === "pre_exceptional_pbt")) break;
        let toks = r.tokens;
        if (toks.length === columns.length + 1 && /^\d{1,2}$/.test(toks[0])) toks = toks.slice(1); // a note number in front
        if (toks.length !== columns.length) break;
        const vals = toks.map(tokenValue);
        if (r.label === "") {
          const adds = parts.length > 0 && vals.every((v, c) => Math.abs(parts.reduce((n, p) => n + p[c], 0) - v) <= Math.max(0.02, Math.abs(v) * 1e-6));
          if (adds) candidates.push({ target: hm.target, weight: 3, sum: false, row: { label: `${head} (total printed with no label)`, tokens: toks, text: lines[j] }, page: page.num, values: vals, aligned: true });
          break;
        }
        parts.push(vals);
      }
    }
  }
  for (const row0 of rows) {
    // A wrapped label is read whole; if the whole label matches nothing, the line is not read as its last words.
    const row: Row = row0.lead ? { ...row0, label: `${row0.lead} ${row0.label}` } : row0;
    const afterTotalTax = !!row0.totalTaxBlock;
    const TAX_PARTS = new Set<Target>(["tax_current", "tax_deferred", "tax_mat_credit", "tax_mat_reversal", "tax_earlier_years"]);
    // Before Ind AS: "Gross revenue from operations 1,312,406.77 1,173,501.72" over "Less: Excise duty 132,143.41 1,180,263.36 108,924.65 1,064,577.07",
    // where the excise row also prints the net revenue after each year's duty. The net figures are revenue from operations.
    if (statement === "pl" && columns.length >= 2 && /^less excise duty( on sales| recovered on sales| on sale of goods)?$/.test(normaliseLabel(row.label)) && row.tokens.length === columns.length * 2) {
      const net = row.tokens.filter((_, i) => i % 2 === 1);
      candidates.push({ target: "revenue_from_operations", weight: 4, sum: false, row, page: page.num, values: net.map(tokenValue), aligned: true });
      continue;
    }
    const match = matchLabel(row.label, statement);
    if (!match) continue;
    // On a cash flow statement a bare "Payables  13,728  (3,895)" or "Stock" is the year's movement, not the balance.
    if (statement === "cf" && WORKING_CAPITAL.has(match.target)) continue;
    let tokens = row.tokens;
    const cols = columns.length;
    // A note column and a page column ("Note  Page  Year ended ...", Tata Steel): "(b) Other income  22  183  3,890.70  582.78".
    if (notePageColumns && cols >= 2 && tokens.length === cols + 2 && NOTE_REF.test(tokens[0]) && /^\d{1,3}$/.test(tokens[1])) tokens = tokens.slice(2);
    if (noteColumn && tokens.length >= 2 && small(tokens[0]) && (cols === 0 || tokens.length === cols + 1 || (cols === 1 && tokens.length === 4))) tokens = tokens.slice(1);
    // A note number on a page where most lines carry none (totals and subtotals have no note), so the page-wide test above did not see a note column:
    // one figure too many, and the first is a note reference ("26", "2.27") while a figure after it is not.
    else if (cols >= 2 && tokens.length === cols + 1 && NOTE_REF.test(tokens[0]) && tokens.slice(1).some((t) => !NOTE_REF.test(t))) tokens = tokens.slice(1);
    // "Trade payables 21": a heading that carries only its note number, with the figures on the lines below.
    else if (noteColumn && tokens.length === 1 && small(tokens[0]) && cols !== 1) tokens = [];
    // "(ii) Trade receivables  12  210": the same under a note and a page column.
    else if (notePageColumns && tokens.length === 2 && tokens.every((t) => /^\d{1,3}$/.test(t))) tokens = [];
    // Last guard, whatever the columns were taken to be: a bare whole number under 100 in front of figures all a thousand times larger is a note or schedule number
    // ("Fixed assets  10  93,379,618  87,134,646", ICICI Bank) or a footnote mark ("Purchase of fixed assets  (1)  (11,485.89)  (13,492.37)", Tata Steel), never this year's figure.
    else if (tokens.length >= 2 && /^(?:\d{1,2}|\(\d{1,2}\))$/.test(tokens[0]) && tokenValue(tokens[0]) !== 0 && tokens.slice(1).every((t) => Math.abs(tokenValue(t)) >= 1000 * Math.abs(tokenValue(tokens[0])))) tokens = tokens.slice(1);
    // The same told by precision: figures on a row are printed alike, so a bare whole number in front of two or more that all carry decimals is a note number
    // ("Exceptional items  57  98.10  53.16", Coffee Day).
    else if (tokens.length >= 3 && /^\d{1,2}$/.test(tokens[0]) && tokens.slice(1).some((t) => /\d\.\d/.test(t)) && tokens.slice(1).every((t) => /\d\.\d/.test(t) || !/\d/.test(t))) tokens = tokens.slice(1);
    if (tokens.length === 0) continue;
    candidates.push({
      target: match.target,
      weight: match.weight + (afterTotalTax && TAX_PARTS.has(match.target) ? 1 : 0),
      sum: match.sum,
      row,
      page: page.num,
      values: tokens.map(tokenValue),
      aligned: cols === 0 || tokens.length === cols,
    });
  }
  // A balance-sheet heading with no figure of its own and its parts on the lines below: "Trade receivables" over "Billed" and "Unbilled" (TCS), "Trade payables"
  // over the two statutory lines for micro and small enterprises and for other creditors. The parts are added (shown as such, at low confidence); a heading that
  // carries its own figure is read as usual and nothing is added.
  if (statement === "bs") {
    const cols = columns.length;
    const strip = (tokens: string[]) => (noteColumn && tokens.length >= 2 && small(tokens[0]) && (cols === 0 || tokens.length === cols + 1) ? tokens.slice(1) : tokens);
    for (let i = 0; i < rawLines.length; i++) {
      const head = rawLines[i].replace(/\t/g, " ").replace(/\s+/g, " ").trim().replace(NOTE_REF_TAIL, "").replace(/\s+\d{1,2}(?:\.\d{1,2})?$/, "");
      const parent = PARENTS.find((p) => p.heading.test(head));
      if (!parent) continue;
      let pending = "";
      for (let j = i + 1; j < Math.min(rawLines.length, i + 9); j++) {
        const line = rawLines[j].trim();
        if (!line) continue;
        const r = splitRow(line);
        if (!r) { pending = `${pending} ${line}`.trim(); if (pending.length > 160) break; continue; }
        const label = `${pending} ${r.label}`.trim().replace(NOTE_REF_TAIL, "");
        pending = "";
        const part = parent.parts.find((x) => x.pattern.test(label));
        if (!part) break;
        if (r.label.length > 1 && matchLabel(r.label.replace(NOTE_REF_TAIL, ""), statement)) continue; // a line the label rules already read whole is not read twice
        const tokens = strip(r.tokens);
        if (tokens.length === 0) break;
        for (const target of part.targets) {
          candidates.push({ target, weight: 4, sum: parent.name === "Trade receivables", row: { label: `${parent.name}: ${label}`, tokens: r.tokens, text: line }, page: page.num, values: tokens.map(tokenValue), aligned: cols === 0 || tokens.length === cols });
        }
      }
    }
  }
  // The balance sheet before Ind AS (Schedule III as it stood to 2016) prints its section totals with no label: "SHAREHOLDERS' FUNDS" over share capital and
  // reserves, then a bare "21,752.96  25,724.60"; the same under non-current liabilities, current liabilities and current assets; and a bare "TOTAL" for
  // equity and liabilities and again for assets (JSW Steel FY2015-16, p.124). Each bare line under a heading is read as that section's total, at a low
  // weight so a labelled total always wins.
  if (statement === "bs" && columns.length >= 1) {
    const cols = columns.length;
    const SECTIONS: { heading: RegExp; target: Target | null; assets: boolean }[] = [
      { heading: /^share ?holders? funds$/, target: "total_equity", assets: false },
      { heading: /^non current liabilities$/, target: "total_non_current_liabilities", assets: false },
      { heading: /^current liabilities$/, target: "current_liabilities", assets: false },
      { heading: /^non current assets$/, target: null, assets: true },
      { heading: /^current assets$/, target: "current_assets", assets: true },
    ];
    let open: Target | null = null;
    let inAssets = false;
    // A section's total is its first bare line, except a bare line that carries the figures of a label wrapped over the lines above it, or that adds up such
    // lines (Tata Steel FY16 prints trade payables to micro and to other enterprises as wrapped labels with bare figures, 20.68 and 20,367.57, then their
    // sum, 20,388.25, all before the section's 50,556.56). Every bare line is also kept, to find the grand total when the report labels it nowhere (Tata
    // Steel: 1,63,250.01 printed under the liabilities and again under the assets).
    const bare: { tokens: string[]; line: string; inAssets: boolean }[] = [];
    const labelledTotals: string[][] = [];
    let prev: "text" | "row" | "bare" = "row";
    let chain: number[] = [];
    for (const raw of mergeSplitFigures(rawLines)) {
      const line = raw.trim();
      if (!line) continue;
      const r = splitRow(line);
      if (!r) {
        const head = normaliseLabel(line).replace(/^(?:i|ii|iii|iv) /, "");
        if (head === "assets") { inAssets = true; open = null; prev = "row"; chain = []; continue; }
        const section = SECTIONS.find((x) => x.heading.test(head));
        if (section) { open = section.target; if (section.assets) inAssets = true; prev = "row"; chain = []; continue; }
        prev = "text";
        continue;
      }
      const label = normaliseLabel(r.label);
      if (label === "" && r.tokens.length === cols) {
        bare.push({ tokens: r.tokens, line, inAssets });
        const v = tokenValue(r.tokens[0]);
        const sum = chain.reduce((n, x) => n + x, 0);
        if (prev === "text") chain.push(v);
        else if (chain.length >= 2 && Math.abs(sum - v) <= Math.max(0.02, Math.abs(v) * 1e-6)) chain = [];
        else if (open) {
          candidates.push({ target: open, weight: 2, sum: false, row: { label: "(section total, printed with no label)", tokens: r.tokens, text: line }, page: page.num, values: r.tokens.map(tokenValue), aligned: true });
          open = null;
          chain = [];
        }
        prev = "bare";
        continue;
      }
      if (label === "total" && r.tokens.length === cols) {
        candidates.push({ target: inAssets ? "total_assets" : "total_equity_and_liabilities", weight: 2, sum: false, row: { label: "TOTAL", tokens: r.tokens, text: line }, page: page.num, values: r.tokens.map(tokenValue), aligned: true });
        if (!inAssets) labelledTotals.push(r.tokens);
        open = null;
      }
      chain = [];
      prev = "row";
    }
    const key = (t: string[]) => t.join(" ");
    const grand = new Set([...bare.filter((b) => !b.inAssets).map((b) => key(b.tokens)), ...labelledTotals.map(key)].filter((k) => bare.some((a) => a.inAssets && key(a.tokens) === k)));
    const asset = bare.find((b) => b.inAssets && grand.has(key(b.tokens)));
    const liabSide = bare.find((b) => !b.inAssets && grand.has(key(b.tokens)));
    // The liabilities side of the same total, so that minority interest and other sections between equity and the liabilities are counted (Tata Steel: preference
    // shares, hybrid securities and minority interest, 3,949.24 crore).
    if (liabSide && !candidates.some((c) => c.target === "total_equity_and_liabilities")) {
      candidates.push({ target: "total_equity_and_liabilities", weight: 1, sum: false, row: { label: "(the same unlabelled total closes both halves of the balance sheet)", tokens: liabSide.tokens, text: liabSide.line }, page: page.num, values: liabSide.tokens.map(tokenValue), aligned: true });
    }
    if (asset && !candidates.some((c) => c.target === "total_assets")) {
      candidates.push({ target: "total_assets", weight: 1, sum: false, row: { label: "(the same unlabelled total closes both halves of the balance sheet)", tokens: asset.tokens, text: asset.line }, page: page.num, values: asset.tokens.map(tokenValue), aligned: true });
    }
  }
  return { page: page.num, statement, columns, candidates, noteColumn, notes };
}

// ---------------------------------------------------------------------------------------------
// The whole filing
// ---------------------------------------------------------------------------------------------

const sourceOf = (c: Candidate) => `p.${c.page} | ${c.row.label} | ${c.row.tokens.join("  ")}`;

function confidenceOf(c: Candidate): Confidence {
  if (!c.aligned) return "low";
  return c.weight >= 4 ? "high" : c.weight === 3 ? "medium" : "low";
}

/** Read a filing's statement pages into one or more periods. */
export function autofillFromPdfPages(rawPages: PdfPage[], opts: AutofillOptions = {}): AutofillResult {
  // A font stored with every character shifted (Wockhardt FY2013-14) is decoded first; see fontShift.ts.
  const shifted = repairShiftedFont(rawPages);
  const pages = shifted.pages;
  const fyStart = opts.fyStartMonth ?? 4;
  const selection = selectStatementPages(pages, { preferredBasis: opts.preferredBasis ?? null });
  if (!selection) {
    throw new AutofillError("No page of this file looks like a financial statement (profit and loss, balance sheet or cash flow).");
  }
  const notes: string[] = [...selection.notes];
  if (shifted.shift != null) notes.push(`This PDF stores its text with a shifted font; ${shifted.tokens} runs were decoded (every character ${shifted.shift} codes up) and checked against real words. Brackets in those runs could not be recovered, so read negative figures against the page.`);

  // Never read into a field - it is prose, not a figure - but worth a pointer: real red flags often
  // show up here before they ever become a number, and nothing else in this pipeline looks at the
  // audit report at all.
  const kamPages = findKeyAuditMattersPages(pages);
  const keyAuditMattersText = extractKeyAuditMattersText(pages, kamPages);
  const annualChecks = runAnnualReportChecks(pages);
  if (annualChecks && annualChecks.report_pages.length > 0) notes.push(summariseChecks(annualChecks));
  if (kamPages.length > 0) {
    notes.push(`The auditor's Key Audit Matters are on p.${kamPages.join(", ")} - worth reading before relying on this period.`);
  }

  // Read every statement page.
  const reads: PageRead[] = [];
  let previous: StatementKind | null = null;
  for (const num of selection.pages) {
    const page = pages.find((p) => p.num === num)!;
    const read = readPage(page, previous, fyStart);
    previous = read.statement;
    reads.push(read);
  }

  for (const r of reads) notes.push(...r.notes);

  // Which kind of period are we reading: years, or quarters?
  const wanted: PeriodType | null = opts.periodType ?? null;
  const hasQuarterPl = reads.some((r) => r.statement === "pl" && r.columns.some((c) => c.kind === "quarter"));
  const mode: "year" | "quarter" = wanted === "FY" ? "year" : wanted ? "quarter" : hasQuarterPl ? "quarter" : "year";

  const quarterDates = new Set(reads.filter((r) => r.statement === "pl").flatMap((r) => r.columns.filter((c) => c.kind === "quarter").map((c) => c.end_date)));
  const accepts = (c: Column): boolean =>
    mode === "year" ? c.kind === "year" || c.kind === "unknown" : c.kind === "quarter" || (c.kind === "year" && !!c.end_date && quarterDates.has(c.end_date));

  const skipped = new Set<string>();
  // period key -> target -> candidate hits (per column of that period)
  const byPeriod = new Map<string, { end_date: string | null; kind: ColKind; raw: Map<Target, { cand: Candidate; col: number }[]> }>();
  const order: string[] = [];

  for (const read of reads) {
    const columns: Column[] = read.columns.length > 0 ? read.columns : inferColumns(read);
    columns.forEach((col, ci) => {
      if (!accepts(col)) {
        if (col.kind === "nine" || col.kind === "half") skipped.add(col.kind === "nine" ? "nine-month" : "half-year");
        return;
      }
      const key = col.end_date ?? `col${ci}`;
      if (!byPeriod.has(key)) {
        byPeriod.set(key, { end_date: col.end_date, kind: col.kind, raw: new Map() });
        order.push(key);
      }
      const slot = byPeriod.get(key)!;
      for (const cand of read.candidates) {
        if (ci >= cand.values.length) continue;
        const list = slot.raw.get(cand.target) ?? [];
        list.push({ cand, col: ci });
        slot.raw.set(cand.target, list);
      }
    });
  }
  if (skipped.size > 0) notes.push(`Skipped ${[...skipped].join(" and ")} columns: Sentinel stores full years and single quarters.`);
  if (byPeriod.size === 0) {
    throw new AutofillError("The statement pages were found but their columns could not be read. Enter the figures by hand or use a spreadsheet.");
  }

  const basisVotes = new Map<Basis, number>();
  for (const b of Object.values(selection.basisByPage)) if (b) basisVotes.set(b, (basisVotes.get(b) ?? 0) + 1);
  const pageBasis = [...basisVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const basis: Basis | null = pageBasis ?? opts.preferredBasis ?? null;

  const periods: AutofillPeriod[] = [];
  for (const key of order) {
    const slot = byPeriod.get(key)!;
    const raw: Raw = {};
    type Hits = NonNullable<ReturnType<typeof slot.raw.get>>;
    const pick = (hs: Hits) => hs.reduce((best, h) => (h.cand.weight > best.cand.weight ? h : best), hs[0]);
    // A line printed twice is added up (non-current and current borrowings), but only on the balance sheet whose totals were used: with the
    // standalone and the consolidated balance sheet both selected, Future Retail's borrowings were added across the two and came out doubled.
    const anchorHits = slot.raw.get("total_equity_and_liabilities") ?? slot.raw.get("total_assets");
    const anchor = anchorHits ? pick(anchorHits).cand.page : null;
    for (const [target, allHits] of slot.raw) {
      if (allHits[0].cand.sum) {
        const onSheet = anchor == null ? allHits : allHits.filter((h) => Math.abs(h.cand.page - anchor) <= 1);
        const hits = onSheet.length > 0 ? onSheet : allHits;
        const total = hits.reduce((n, h) => n + h.cand.values[h.col], 0);
        raw[target] = { value: round2(total), source: hits.map((h) => sourceOf(h.cand)).join(" ; "), confidence: "low" };
      } else {
        const best = pick(allHits);
        raw[target] = { value: best.cand.values[best.col], source: sourceOf(best.cand), confidence: confidenceOf(best.cand) };
      }
    }
    const { fields, notes: dnotes } = deriveFields(raw, { bracketsUnreliable: shifted.shift != null });
    const issues = checkAndDowngrade(fields);

    const label = slot.end_date ? periodForEndDate(slot.end_date, mode === "quarter" ? "quarter" : "year", fyStart) : null;
    const pnotes = [...dnotes];
    if (!slot.end_date) pnotes.push("The column's date could not be read; set the period label and end date yourself.");
    periods.push({
      key,
      period_type: label?.period_type ?? (opts.periodType ?? null),
      period_label: label?.period_label ?? null,
      period_end_date: label?.period_end_date ?? null,
      basis,
      fields,
      notes: pnotes,
      issues,
    });
  }
  periods.sort((a, b) => (b.period_end_date ?? "").localeCompare(a.period_end_date ?? ""));

  // A debt-free balance sheet prints no borrowings line, so total debt is left unread and leverage shows as "no data". When the whole
  // equity-and-liabilities side is on one page and nothing on that page names a borrowing of any kind, total debt is set to nil (lease
  // liabilities are not debt here, as for every other company).
  const DEBT_WORDS = /borrowing|debenture|term loan|loans? from|commercial paper|bonds?\b|external commercial|cash credit|overdraft|working capital (?:loan|demand)|notes payable/i;
  for (const p of periods) {
    if (p.fields.total_debt) continue;
    const at = p.fields.current_liabilities?.source.match(/^p\.(\d+)/);
    const page = at ? pages.find((x) => x.num === Number(at[1])) : null;
    if (!page || !p.fields.total_equity) continue;
    const text = page.text;
    if (!/total equity and liabilities/i.test(text) || !/non-current liabilities/i.test(text) || !/\bcurrent liabilities/i.test(text) || DEBT_WORDS.test(text)) continue;
    p.fields.total_debt = { value: 0, source: `p.${page.num} | no borrowings line on the equity-and-liabilities page`, confidence: "medium", derived: "nil: the equity-and-liabilities page names no borrowing of any kind (lease liabilities are not counted as debt)" };
  }

  // Unbilled revenue printed only as a total in the notes (Infosys): added to billed receivables, the basis this sector's receivable ratios use.
  const unitNow = selection.unit ?? detectUnitInText(selection.text);
  if (unitNow?.unit === "INR_CRORE") {
    const byBasis = new Map<string, UnbilledRead[]>();
    for (const p of periods) {
      if (p.fields.unbilled_revenue || !p.period_end_date || !p.basis) continue;
      if (!byBasis.has(p.basis)) byBasis.set(p.basis, readUnbilledTotals(pages, p.basis));
      const hit = byBasis.get(p.basis)!.find((u) => u.end_date === p.period_end_date);
      if (!hit) continue;
      const src = `p.${hit.page} | ${hit.text}`;
      p.fields.unbilled_revenue = { value: hit.value, source: src, confidence: "medium" };
      const billed = p.fields.trade_receivables;
      if (billed) {
        p.fields.trade_receivables = { value: round2(billed.value + hit.value), source: `${billed.source}; ${src}`, confidence: billed.confidence === "low" ? "low" : "medium", derived: "billed trade receivables plus unbilled revenue from the notes" };
        p.notes.push(`Receivables include unbilled revenue of ${hit.value.toLocaleString("en-IN")} crore, read from p.${hit.page}, as this sector's receivable ratios expect.`);
      }
    }
  }

  // The notes to the accounts (ageing, CARO, ratios, contingent liabilities, maturities, related parties), with the filing's own latest-year figures for scale.
  // Only an annual report has them; a results announcement finds none and the field is null.
  const year = periods.find((p) => p.period_type === "FY");
  const v = (k: NumericField) => year?.fields[k]?.value ?? null;
  const sure = (k: NumericField) => (year?.fields[k] && year.fields[k]!.confidence !== "low" && !year.fields[k]!.derived ? year.fields[k]!.value : null);
  const annualNotes = readAnnualNotes(pages, {
    net_worth: v("total_equity"), revenue: v("revenue_from_operations"), expenses: v("total_expenses"),
    statement: year ? { basis: year.basis ?? "consolidated", current_assets: v("current_assets"), current_liabilities: v("current_liabilities"), profit_after_tax: v("profit_after_tax") ?? 0, revenue_from_operations: v("revenue_from_operations") ?? 0 } : null,
    leverage: year ? { finance_costs: sure("finance_costs"), profit_before_tax: sure("profit_before_tax"), total_debt: sure("total_debt"), total_equity: sure("total_equity"), revenue: sure("revenue_from_operations"), cash: sure("cash_and_equivalents") } : null,
    figures: yearFigures(periods),
  });
  const anyNotes = Object.values(annualNotes.read).some((n) => n > 0);
  if (anyNotes) notes.push(summariseNotes(annualNotes));

  // Periods that found almost nothing are usually a comparative column of a statement that only prints one year.
  const unit = selection.unit ?? detectUnitInText(selection.text);
  return {
    kind: "pdf",
    unit: unit
      ? { unit: unit.unit, source: "page", evidence: unit.evidence, ambiguous: unit.ambiguous }
      : { unit: null, source: "none", evidence: null, ambiguous: false },
    periods,
    notes,
    pages_used: selection.pages,
    layout: null,
    source_file: opts.sourceFile ?? "uploaded.pdf",
    key_audit_matters_text: keyAuditMattersText,
    annual_report_checks: annualChecks,
    annual_report_notes: anyNotes ? annualNotes : null,
  };
}

/** This year's and last year's figures for the notes readers: the latest annual column that the statement reader actually filled (a column of dates with no figures,
 * such as a ten-year summary's later years, is skipped), and the filled annual column before it on the same basis. */
function yearFigures(periods: AutofillPeriod[]): { current: AutofillPeriod["fields"]; prior: AutofillPeriod["fields"] | null } | null {
  const filled = (p: AutofillPeriod) => p.period_type === "FY" && Object.keys(p.fields).length >= 5;
  const cur = periods.find(filled);
  if (!cur) return null;
  const prior = periods.find((p) => p !== cur && filled(p) && p.basis === cur.basis && (p.period_end_date ?? "") < (cur.period_end_date ?? "") && p.period_label !== cur.period_label);
  return { current: cur.fields, prior: prior?.fields ?? null };
}

/** A page with no readable header: the columns are however many figures the rows carry (the most common count),
 * and nothing is known about what they cover. */
function inferColumns(read: PageRead): Column[] {
  const counts = new Map<number, number>();
  for (const c of read.candidates) counts.set(c.values.length, (counts.get(c.values.length) ?? 0) + 1);
  const n = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
  return Array.from({ length: n }, () => ({ end_date: null, kind: "unknown" as ColKind }));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

