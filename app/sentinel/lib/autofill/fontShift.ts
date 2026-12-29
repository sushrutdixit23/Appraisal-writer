// Sentinel - text from a PDF whose font stores every character shifted by a fixed amount.
//
// Some reports embed a font without a table that maps its glyphs back to letters. The text layer then comes out as the right characters moved by a constant:
// Wockhardt's FY2013-14 report gives "8PDLIBSEU\x01-JNJUFE" for "Wockhardt Limited" (every code 31 lower, so a space becomes \x01) and "QSPoU" for "profit",
// with the "fi" ligature on a character of its own. Only some runs on a page are affected; the rest of the page is ordinary text. This is not a scan, so
// OCR is not needed: the shift is found, checked against real words, and undone exactly.
//
// A shifted run always carries control characters (the shifted space, digits and full stops fall below 32), and ordinary text never does, so only
// whitespace-separated tokens that contain one are touched. The shift is accepted for the whole document only if most decoded words are common English
// or accounting words; otherwise the text is left exactly as it was.

import type { PdfPage } from "../extraction";

// Tab, newline and carriage return are left out: a shifted "(" lands on a tab and ")" on a newline, and those cannot be told from real ones, so they stay.
const CONTROL = /[\x01-\x08\x0b\x0c\x0e-\x1f]/;
// Ligatures the shifted fonts put on single characters (seen in Wockhardt FY2013-14): fi, ff, ffi, fl.
const LIGATURES: Record<string, string> = { "\u00f6": "fi", "\u00f2": "ff", "\u00f3": "ffi", "\u00f8": "fl", "\u0313": "'", "\u034e": "", "\u0090": "-" };
// Common words in an annual report, to tell a right shift from a wrong one. A wrong shift gives letters like "8pdl" that match none of them.
const WORDS = new Set(
  ("the of and to in for a on by is as at or be with from that this are has have was were which its it an not under year ended march company companies " +
    "financial statements statement profit loss before after tax taxation total income expenses expense revenue operations operating cash flow flows assets " +
    "liabilities equity share shares capital reserves surplus borrowings loans loan advances current non investments investment notes note other provision " +
    "provisions depreciation amortisation interest finance costs cost trade receivables payables inventories inventory net gross limited board directors " +
    "director report auditor auditors audit accounting standards policies policy period during previous respect such amount amounts crore lakh rupees " +
    "subsidiary subsidiaries group consolidated standalone related party parties transactions contingent dividend fixed tangible intangible property plant " +
    "equipment exceptional items employee benefits balance sheet per rs ltd also all any been being can due each made may new no one our out over paid " +
    "shall should their there these they two upon value were will would")
    .split(/\s+/),
);

function shiftToken(tok: string, shift: number): string {
  let out = "";
  for (const ch of tok) {
    const c = ch.charCodeAt(0);
    if (LIGATURES[ch] != null) out += LIGATURES[ch];
    else if (c >= 1 && c + shift <= 126) out += String.fromCharCode(c + shift);
    else out += ch;
  }
  return out;
}

const tokensOf = (text: string) => text.split(/[ \t\n]+/).filter((t) => CONTROL.test(t));

/** Share of decoded words (letters only, three or more) that are in WORDS, over the first tokens of the document. */
function score(tokens: string[], shift: number): { hits: number; words: number; distinct: number } {
  let hits = 0, words = 0;
  const seen = new Set<string>();
  for (const t of tokens) {
    for (const w of shiftToken(t, shift).toLowerCase().split(/[^a-z]+/)) {
      if (w.length < 2) continue;
      words++;
      if (WORDS.has(w)) { hits++; seen.add(w); }
    }
  }
  return { hits, words, distinct: seen.size };
}

export type FontShiftRepair = { pages: PdfPage[]; shift: number | null; tokens: number };

/** The pages with shifted runs decoded, and the shift used (null when none was found or none was needed). Idempotent: decoded text has no control
 * characters left, so a second pass changes nothing. */
export function repairShiftedFont(pages: PdfPage[]): FontShiftRepair {
  const sample: string[] = [];
  for (const p of pages) {
    if (!CONTROL.test(p.text)) continue;
    for (const t of tokensOf(p.text)) { sample.push(t); if (sample.length >= 600) break; }
    if (sample.length >= 600) break;
  }
  if (sample.length < 20) return { pages, shift: null, tokens: 0 };
  let best: { shift: number; rate: number; words: number; distinct: number } | null = null;
  for (let shift = 1; shift <= 64; shift++) {
    const s = score(sample, shift);
    const rate = s.words ? s.hits / s.words : 0;
    if (!best || rate > best.rate) best = { shift, rate, words: s.words, distinct: s.distinct };
  }
  // Most decoded words must be real ones; a wrong shift scores near zero.
  // ... and many different ones, so that a few repeated fragments cannot pass.
  if (!best || best.words < 30 || best.rate < 0.4 || best.distinct < 10) return { pages, shift: null, tokens: 0 };
  let tokens = 0;
  const fixed = pages.map((p) => {
    if (!CONTROL.test(p.text)) return p;
    // A shifted comma is a carriage return, which the text layer turns into a real space: "2 350.84" for 2,350.84. A shifted digit, a space and two or three
    // shifted digits followed by more of the number is put back together (the carriage return decodes to the comma).
    const text = p.text
      .replace(/([\x11-\x1a]) (?=[\x11-\x1a]{2,3}(?:[\x0f\x01\x11-\x1a ]|$))/gm, "$1\r")
      .split("\n")
      .map((line) => line.split(/([ \t]+)/).map((part) => (CONTROL.test(part) ? (tokens++, shiftToken(part, best!.shift)) : part)).join(""))
      .join("\n");
    return { ...p, text };
  });
  return { pages: fixed, shift: best.shift, tokens };
}
