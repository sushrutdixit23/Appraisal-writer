// Sentinel - what a credit rating rationale says: which way each rating moved, whether the agency now rates the company in default, whether the company has
// stopped cooperating with the agency, and how the agency judges its liquidity.
//
// The filing watcher sees a rating announcement on the exchange but not the attached letter, so it cannot tell a downgrade from a reaffirmation. A rationale is
// public on the agency's own site (CRISIL, ICRA, CARE, India Ratings, Acuite, Brickwork, Infomerics) and a person can upload it. Read by rules, not a model: each
// rating is a symbol in the agency's printed form, and a move is read only where the text names both the new rating and the one it moved from, or says so in words.

import { createHash } from "node:crypto";
import { findDates } from "./autofill/periods";
import type { Filing } from "./filings";

export type Agency = "CRISIL" | "ICRA" | "CARE" | "India Ratings" | "Acuite" | "Brickwork" | "Infomerics";

const AGENCY_TEST: [Agency, RegExp][] = [
  ["CRISIL", /\bCRISIL\b/],
  ["ICRA", /\[ICRA\]|\bICRA Limited\b/],
  ["CARE", /\bCARE (?:Ratings|Edge|AAA|AA|A|BBB|BB|B|C|D)\b/],
  ["India Ratings", /\bIndia Ratings\b|\bIND (?:AAA|AA|A|BBB|BB|B|C|D)\b/],
  ["Acuite", /\bACUIT[E\u00c9]\b|\bAcuit[e\u00e9] Ratings\b/i],
  ["Brickwork", /\bBrickwork\b|\bBWR (?:AAA|AA|A|BBB|BB|B|C|D)\b/],
  ["Infomerics", /\bInfomerics\b|\bIVR (?:AAA|AA|A|BBB|BB|B|C|D)\b/],
];

// "CRISIL BB+/Stable", "[ICRA]BBB-(Negative)", "CARE BB; Stable", "IND A-/Negative", "ACUITE BB+", "CRISIL D", short-term "CRISIL A4+".
const PREFIX = String.raw`(?:CRISIL|\[ICRA\]|CARE|IND|ACUITE|BWR|IVR)`;
const LONG = String.raw`(?:AAA|AA|BBB|BB|A|B|C|D)`;
const RATING = new RegExp(String.raw`${PREFIX}\s?(A[1-4]|${LONG})([+-])?(?![A-Za-z])`, "g");
const LONG_ORDER = ["AAA", "AA+", "AA", "AA-", "A+", "A", "A-", "BBB+", "BBB", "BBB-", "BB+", "BB", "BB-", "B+", "B", "B-", "C+", "C", "C-", "D"];
const SHORT_ORDER = ["A1+", "A1", "A2+", "A2", "A3+", "A3", "A4+", "A4", "D"];

export type RatingMove = { rating: string; previous: string | null; direction: "down" | "up" | "same" | "new" | "unknown" };
export type RationaleRead = {
  agency: Agency | null;
  date: string | null;
  moves: RatingMove[];
  /** A current rating of D: the agency says the company has defaulted. */
  default_rating: boolean;
  /** "Issuer not cooperating": the company has stopped giving the agency information. */
  not_cooperating: boolean;
  watch_negative: boolean;
  liquidity: "poor" | "stretched" | "adequate" | "strong" | "superior" | null;
};

const grade = (symbol: string) => {
  const long = LONG_ORDER.indexOf(symbol), short = SHORT_ORDER.indexOf(symbol);
  return long >= 0 ? { scale: "long" as const, rank: long } : short >= 0 ? { scale: "short" as const, rank: short } : null;
};

/** The direction from one symbol to another on the same scale (long or short term); unknown across scales. */
export function compareRatings(now: string, before: string): RatingMove["direction"] {
  const a = grade(now), b = grade(before);
  if (!a || !b || a.scale !== b.scale) return "unknown";
  return a.rank === b.rank ? "same" : a.rank > b.rank ? "down" : "up";
}

const symbolOf = (m: RegExpMatchArray) => `${m[1]}${m[2] ?? ""}`;

export function readRationale(text: string): RationaleRead {
  const flat = text.replace(/\s+/g, " ");
  const agency = AGENCY_TEST.find(([, re]) => re.test(flat))?.[0] ?? null;
  const top = flat.slice(0, 2500);
  const date = findDates(top)[0]?.iso ?? null;
  const moves: RatingMove[] = [];
  const matches = [...flat.matchAll(RATING)];
  const used = new Set<number>();
  for (let i = 0; i < matches.length; i++) {
    if (used.has(i)) continue;
    const m = matches[i], next = matches[i + 1];
    const after = next ? flat.slice((m.index ?? 0) + m[0].length, next.index) : "";
    // "CRISIL BB+/Stable (Downgraded from 'CRISIL BBB-/Negative')", "[ICRA]BB(Stable); downgraded from [ICRA]BBB-(Negative)", "CARE BB; Stable (Revised from CARE BBB-; Negative)".
    if (next && after.length < 80 && /\b(?:downgraded|upgraded|revised|migrated|moved)\s+from\b/i.test(after)) {
      const now = symbolOf(m), before = symbolOf(next);
      used.add(i + 1);
      const said = /downgraded/i.test(after) ? "down" : /upgraded/i.test(after) ? "up" : compareRatings(now, before);
      moves.push({ rating: now, previous: before, direction: said });
      continue;
    }
    const near = flat.slice(Math.max(0, (m.index ?? 0) - 60), (m.index ?? 0) + m[0].length + 60);
    moves.push({ rating: symbolOf(m), previous: null, direction: /\breaffirm/i.test(near) ? "same" : /\bassigned\b/i.test(near) ? "new" : /\bdowngrad/i.test(near) ? "down" : /\bupgrad/i.test(near) ? "up" : "unknown" });
  }
  // One entry per rating and the move it carries; a symbol repeated in the text without a move adds nothing.
  // A move told only in words ("downgraded to 'CRISIL BB'") is dropped when the same rating is also printed with the one it moved from.
  const seen = new Set<string>();
  const unique = moves
    .filter((x) => x.previous != null || !moves.some((y) => y.previous != null && y.rating === x.rating && y.direction === x.direction))
    .filter((x) => { const k = `${x.rating}|${x.previous}|${x.direction}`; if (seen.has(k)) return false; seen.add(k); return true; });
  // "Liquidity: Stretched", "Liquidity Position - Poor", or CRISIL's heading "Liquidity Stretched" with no colon.
  const liq = /\bliquidity(?:\s+position|\s+profile|\s+indicator)?\s*[:\u2013\u2014-]?\s*(poor|stretched|adequate|strong|superior)\b/i.exec(flat)?.[1]?.toLowerCase() as RationaleRead["liquidity"] | undefined;
  return {
    agency,
    date,
    moves: unique,
    default_rating: unique.some((x) => x.rating === "D" && x.direction !== "up"),
    // "Issuer not cooperating" in words, or India Ratings' "(INC)" beside a rating; a bare "Inc" is a company name.
    not_cooperating: /\bissuer\s+not\s+cooperating\b|\bnon[- ]cooperati/i.test(flat) || /\(INC\)/.test(flat),
    watch_negative: /\bwatch with negative implications\b|\brating watch negative\b|\bwatch\s+negative\b/i.test(flat),
    liquidity: liq ?? null,
  };
}

/** The filing a rationale amounts to: a default when the agency now rates the company D, a rating cut for a downgrade, a move to "issuer not cooperating", a
 * negative watch or poor liquidity, and nothing for a rationale that only reaffirms, assigns or upgrades. The headline says what was read, in words. */
export function rationaleFiling(r: RationaleRead, fileName: string): Filing | null {
  const down = r.moves.filter((m) => m.direction === "down");
  const parts: string[] = [];
  if (r.default_rating) parts.push("rated D (in default)");
  if (down.length) parts.push(`downgraded ${down.map((m) => (m.previous ? `${m.previous} to ${m.rating}` : `to ${m.rating}`)).join(", ")}`);
  if (r.not_cooperating) parts.push("issuer not cooperating");
  if (r.watch_negative) parts.push("on watch with negative implications");
  if (r.liquidity === "poor" || r.liquidity === "stretched") parts.push(`liquidity ${r.liquidity}`);
  if (!parts.length) return null;
  const headline = `${r.agency ?? "Rating agency"} rationale${r.date ? ` of ${r.date}` : ""}: ${parts.join("; ")}`;
  const id = createHash("sha256").update(`${fileName}|${headline}`).digest("hex").slice(0, 24);
  return { external_id: `rationale-${id}`, kind: r.default_rating ? "default" : "rating_downgrade", headline, filed_at: r.date ? `${r.date}T00:00:00` : new Date().toISOString().slice(0, 19), url: null };
}
