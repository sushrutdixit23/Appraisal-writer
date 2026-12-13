// Sentinel autofill / notes - a retailer's store figures, read only where the report prints them (usually the management discussion or the directors' report):
// store count, cities, retail area, same-store (like-for-like) growth, and a change in the store count. Nothing is estimated.
//
// Rules (fixed before any report was run): negative same-store or like-for-like growth printed for the year, medium; a printed fall in the store count of 10% or
// more ("from 1,500 stores to 1,308"), medium. Otherwise the figures are kept as an information line, which is not counted as a finding.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";

export type StoreRead = { stores: { n: number; page: number; text: string } | null; area: { text: string; page: number } | null; sssg: { pct: number; page: number; text: string } | null; change: { from: number; to: number; page: number; text: string } | null };

const n = (s: string) => Number(s.replace(/,/g, ""));
const STORES = /(?<![\d.,])\b(\d{1,2},\d{3}|\d{2,5})\s+(?:retail\s+)?stores\b(?!\s*(?:and|&|,)\s*(?:spares?|spare parts|consumables)|\s+consumed)(?:\s+(?:in|across|spread across)\s+(\d{1,4})\s+(?:cities|towns))?/i;
const AREA = /\b(\d{1,4}(?:\.\d{1,2})?)\s*(million|mn|lakh|lac)\s+(?:square feet|sq\.?\s*ft\.?|sq\.?\s*feet)/i;
const SSSG = /(?:same[\s-]*store(?:s)?(?:\s+sales)?(?:\s+growth)?|like[\s-]*for[\s-]*like(?:\s+sales)?(?:\s+growth)?|\bSSSG\b|\bLFL\b)[^.%]{0,60}?(?:of|at|was|stood at|:)?\s*(\(?[-\u2212]?\d{1,3}(?:\.\d{1,2})?\)?)\s*%/i;
const CHANGE = /from\s+(\d{1,2},\d{3}|\d{2,5})\s+stores\s+(?:as on [^.]{0,30}?\s+)?to\s+(\d{1,2},\d{3}|\d{2,5})(?:\s+stores)?/i;

export function readStores(pages: PdfPage[]): StoreRead {
  const out: StoreRead = { stores: null, area: null, sssg: null, change: null };
  let storeCities = false;
  for (const p of pages) {
    const flat = p.text.replace(/\s+/g, " ");
    // The store base is the count with a city count after it if there is one, else the largest count; a count of stores opened, added or closed in the year is not the base.
    for (const m of flat.matchAll(new RegExp(STORES.source, "gi"))) {
      const before = flat.slice(Math.max(0, (m.index ?? 0) - 25), m.index ?? 0);
      if (/\b(added|opened|closed|shut|new|launched|converted|relocated)\b[^.]*$/i.test(before) || n(m[1]) < 10) continue;
      const cand = { n: n(m[1]), page: p.num, text: m[0], cities: !!m[2] };
      if (!out.stores || (cand.cities && !storeCities) || (cand.cities === storeCities && cand.n > out.stores.n)) { out.stores = { n: cand.n, page: cand.page, text: cand.text }; storeCities = cand.cities; }
    }
    if (!out.area) { const m = AREA.exec(flat); if (m) out.area = { text: m[0], page: p.num }; }
    if (!out.sssg) {
      const m = SSSG.exec(flat);
      if (m) { const raw = m[1]; const v = Number(raw.replace(/[()\u2212-]/g, "")) * (/[()\u2212-]/.test(raw) ? -1 : 1); if (Number.isFinite(v) && Math.abs(v) <= 100) out.sssg = { pct: v, page: p.num, text: m[0] }; }
    }
    if (!out.change) { const m = CHANGE.exec(flat); if (m) out.change = { from: n(m[1]), to: n(m[2]), page: p.num, text: m[0] }; }
  }
  return out;
}

/** "1.27 million sq ft" -> 1,270,000; "85 lakh square feet" -> 8,500,000. Null when the words are not an area. */
export function areaInSqft(text: string): number | null {
  const m = AREA.exec(text.replace(/\s+/g, " "));
  if (!m) return null;
  const v = Number(m[1]);
  const mult = /^(million|mn)$/i.test(m[2]) ? 1_000_000 : 100_000;
  return Number.isFinite(v) ? Math.round(v * mult) : null;
}

export function storeFindings(r: StoreRead): NoteFinding[] {
  const out: NoteFinding[] = [];
  if (r.sssg && r.sssg.pct < 0) out.push({ id: "stores_sssg", severity: "medium", page: r.sssg.page, title: `Same-store sales fell ${Math.abs(r.sssg.pct)}%`, detail: `As printed: "${r.sssg.text}"` });
  if (r.change && r.change.from > 0 && r.change.to <= 0.9 * r.change.from) out.push({ id: "stores_closures", severity: "medium", page: r.change.page, title: `Store count fell from ${r.change.from} to ${r.change.to}`, detail: `As printed: "${r.change.text}"` });
  if (!out.length && r.stores) {
    out.push({ id: "stores_base", severity: "info", page: r.stores.page, title: `Store base as printed: ${r.stores.text}${r.area ? `; ${r.area.text}` : ""}`, detail: `Store count p.${r.stores.page}${r.area ? `, area p.${r.area.page}` : ""}. No same-store growth or store-count change found.` });
  }
  return out;
}
