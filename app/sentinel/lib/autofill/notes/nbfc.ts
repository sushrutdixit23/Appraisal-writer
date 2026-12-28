// Sentinel autofill / notes - a lender's own report. A bank or NBFC borrows to lend, so the debt checks for an operating company say nothing about it (leverage.ts
// skips lenders); what matters is whether its loans are being repaid and whether it has the capital to absorb those that are not. The RBI makes NBFCs print the
// figures: capital to risk-weighted assets (CRAR), gross and net NPA or stage 3 ratios, and since 2020 what is under moratorium or held back from NPA by a court.
//
// Thresholds are the regulator's own lines, not calibrated: CRAR against the lender's own minimum (capitalFloor below): under it high, close to it medium; net NPA of 6% or more high (the trigger in
// the RBI's prompt corrective action framework for NBFCs), 4% medium; gross NPA of 8% or more high, 5% medium. Accounts kept out of NPA by a court order or a
// standstill are high: the asset quality printed is then not the real one. A moratorium on a quarter or more of the book, and foreign-currency borrowing the
// company says is unhedged, are medium. Applied only when the report is a lender's (isLenderReport in leverage.ts).

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";

export type LenderFigure = { id: "crar" | "gnpa" | "nnpa"; current: number; previous: number | null; page: number; source: string };
export type LenderText = { id: "standstill" | "moratorium" | "unhedged"; page: number; source: string; share?: number };

const F = "(\\d{1,2}(?:\\.\\d{1,2})?)";
const PATTERNS: [LenderFigure["id"], RegExp][] = [
  ["crar", new RegExp(`\\b(?:CRAR\\s*\\(%\\)|CRAR\\s*(?:\\(in %\\))?|Capital (?:to|adequacy) Risk[\\w\\s-]{0,30}Ratio(?:\\s*\\(CRAR\\))?(?:\\s*\\(%\\))?)\\s*[:\\-]?\\s*${F}\\s*%?(?:\\s+${F}\\s*%?)?(?![\\d.])`, "gi")],
  ["gnpa", new RegExp(`\\bGross (?:NPAs?|Non[\\s-]*Performing Assets|Stage\\s*(?:3|III)(?: assets)?)\\s*(?:\\(%\\)|ratio|%|to (?:gross )?(?:advances|loans|assets|AUM)[^0-9]{0,20})\\s*[:\\-]?\\s*${F}\\s*%?(?:\\s+${F}\\s*%?)?(?![\\d.])`, "gi")],
  ["nnpa", new RegExp(`\\bNet (?:NPAs?|Non[\\s-]*Performing Assets|Stage\\s*(?:3|III)(?: assets)?)\\s*(?:\\(%\\)|ratio|%|to (?:net )?(?:advances|loans|assets|AUM)[^0-9]{0,20})\\s*[:\\-]?\\s*${F}\\s*%?(?:\\s+${F}\\s*%?)?(?![\\d.])`, "gi")],
];

const STANDSTILL = /(?:not (?:been )?(?:classified|declared|recogni[sz]ed|treated) as (?:NPA|non[\s-]*performing)[^.]{0,220}(?:order|direction|stay|standstill|moratorium))|(?:(?:order|directions?|stay|restrain\w*)[^.]{0,220}(?:not to|from) (?:classify\w*|declar\w*)[^.]{0,80}(?:NPA|non[\s-]*performing))|(?:standstill[^.]{0,160}(?:asset classification|NPA|non[\s-]*performing))|(?:(?:asset classification|NPA)[^.]{0,120}standstill)/i;
const MORATORIUM = /moratorium[^.]{0,200}?(\d{1,3}(?:\.\d{1,2})?)\s*%\s*of (?:the |its )?(?:total )?(?:loan|book|portfolio|assets|customers|AUM|borrowers|advances)|(\d{1,3}(?:\.\d{1,2})?)\s*%\s*of (?:the |its )?(?:total )?(?:loan|book|portfolio|assets|customers|AUM|borrowers|advances)[^.]{0,160}moratorium/i;
const UNHEDGED = /(?:unhedged|not (?:been )?hedged|remain(?:s|ed)? (?:open|unhedged))[^.]{0,220}(?:foreign currency|ECB|external commercial|USD|dollar)|(?:foreign currency|ECB|external commercial)[^.]{0,220}(?:unhedged|not (?:been )?hedged|remain(?:s|ed)? (?:open|unhedged))/i;
const NOT_REALLY = /\b(?:no|nil|none of the|fully hedged|entirely hedged|all (?:the )?(?:foreign currency )?(?:borrowings|exposures?) (?:are|were|have been) hedged)\b/i;

export function readLenderFigures(pages: PdfPage[]): { figures: LenderFigure[]; text: LenderText[] } {
  const figures: LenderFigure[] = [];
  const text: LenderText[] = [];
  for (const p of pages) {
    const flat = p.text.replace(/\s+/g, " ");
    for (const [id, re] of PATTERNS) {
      re.lastIndex = 0;
      for (let m = re.exec(flat); m; m = re.exec(flat)) {
        const cur = Number(m[1]);
        if (!(cur >= 0 && cur <= 100)) continue;
        // "CRAR - Tier I Capital (%) 17.22" is a component, not the ratio.
        if (id === "crar" && /^\s*[–-]?\s*Tier/i.test(flat.slice(m.index + 4, m.index + 14))) continue;
        figures.push({ id, current: cur, previous: m[2] != null ? Number(m[2]) : null, page: p.num, source: m[0].slice(0, 200) });
      }
    }
    for (const s of flat.split(/(?<=[.;])\s+(?=[A-Z(])/)) {
      if (s.length > 900) continue;
      if (STANDSTILL.test(s)) text.push({ id: "standstill", page: p.num, source: s.trim().slice(0, 400) });
      const mo = MORATORIUM.exec(s);
      if (mo) text.push({ id: "moratorium", page: p.num, source: s.trim().slice(0, 400), share: Number(mo[1] ?? mo[2]) });
      if (UNHEDGED.test(s) && !NOT_REALLY.test(s)) text.push({ id: "unhedged", page: p.num, source: s.trim().slice(0, 400) });
    }
  }
  return { figures, text };
}

/** The capital ratio this kind of lender must keep, and the level under which it is close. RBI's 2025 capital directions: 15% of risk-weighted assets for an NBFC (close: within
 * two points), 9% for a bank, 11.5% with its conservation buffer (close: inside the buffer). A housing finance company's minimum rose over the years, so it is the one its report prints. */
export type CapitalFloor = { min: number; close: number; who: string };
const NBFC_FLOOR: CapitalFloor = { min: 15, close: 17, who: "NBFCs" };
export function capitalFloor(pages: PdfPage[]): CapitalFloor {
  const text = pages.map((p) => p.text).join("\n").replace(/\s+/g, " ");
  const count = (re: RegExp) => (text.match(re) ?? []).length;
  if (count(/Banking Regulation Act/gi) >= 8) return { min: 9, close: 11.5, who: "banks" };
  const nhb = count(/National Housing Bank|\bNHB\b/g);
  if (nhb >= 8 && nhb > count(/Non[\s-]*Banking Financial|\bNBFCs?\b/gi)) {
    const m = /(?:minimum|regulatory requirement)[^.%]{0,60}?\b(1[2-5])(?:\.0+)?\s*(?:%|per ?cent)/i;
    const said = text.split(/(?<=[.;])\s+(?=[A-Z(])/).map((s) => (/capital adequacy|CRAR|capital to risk/i.test(s) ? m.exec(s) : null)).find(Boolean);
    if (said) return { min: Number(said[1]), close: Number(said[1]) + 2, who: "housing finance companies" };
  }
  return NBFC_FLOOR;
}

const LABEL = { crar: "Capital adequacy (CRAR)", gnpa: "Gross NPA ratio", nnpa: "Net NPA ratio" } as const;

export function lenderFindings(read: { figures: LenderFigure[]; text: LenderText[] }, floor: CapitalFloor = NBFC_FLOOR): NoteFinding[] {
  const out: NoteFinding[] = [];
  for (const id of ["crar", "gnpa", "nnpa"] as const) {
    // The first time the report prints it: the management discussion or the RBI schedule. Later pages repeat it for the consolidated figures.
    const f = read.figures.find((x) => x.id === id);
    if (!f) continue;
    const c = f.current;
    const sev = id === "crar" ? (c < floor.min ? "high" : c < floor.close ? "medium" : null) : id === "nnpa" ? (c >= 6 ? "high" : c >= 4 ? "medium" : null) : c >= 8 ? "high" : c >= 5 ? "medium" : null;
    if (!sev) continue;
    out.push({
      id: `lender_${id}`, severity: sev, page: f.page,
      title: `${LABEL[id]} ${c}%${f.previous != null ? ` (last year ${f.previous}%)` : ""}: ${id === "crar" ? (c < floor.min ? `below the ${floor.min}% minimum for ${floor.who}` : `close to the ${floor.min}% minimum for ${floor.who}`) : id === "nnpa" ? (c >= 6 ? "at or past the RBI's corrective-action trigger of 6%" : "approaching the RBI's corrective-action trigger of 6%") : "a large share of the book is not being repaid"}`,
      detail: `As printed: "${f.source.trim()}".`,
    });
  }
  const standstill = read.text.find((t) => t.id === "standstill");
  if (standstill) out.push({ id: "lender_standstill", severity: "high", page: standstill.page, title: "Loans kept out of NPA by a court order or a standstill: the asset quality printed is not the real one", detail: `As printed: "${standstill.source}"` });
  const mor = read.text.filter((t) => t.id === "moratorium" && (t.share ?? 0) >= 25 && (t.share ?? 0) <= 100).sort((a, b) => (b.share ?? 0) - (a.share ?? 0))[0];
  if (mor) out.push({ id: "lender_moratorium", severity: "medium", page: mor.page, title: `A moratorium on about ${mor.share}% of the book`, detail: `As printed: "${mor.source}"` });
  const unh = read.text.find((t) => t.id === "unhedged");
  if (unh) out.push({ id: "lender_unhedged_fx", severity: "medium", page: unh.page, title: "Foreign-currency borrowing the company says is not hedged", detail: `As printed: "${unh.source}"` });
  return out;
}
