// Sentinel autofill / notes - events the company itself discloses in prose: a regulator's order or forensic audit, an insolvency petition, a default or delay to
// lenders, a debt restructuring, promoter shares attached or a pledge invoked, the auditor resigning, a preferential issue and a rating downgrade. These sit in the
// directors' report, the corporate governance report and the notes, never in a table, so this reads sentences.
//
// The rules were written before they were run on the six failed borrowers of the December 2026 back-test, and were not changed after seeing what they found there.
// A sentence counts only when it states the event: one with a negation before the trigger ("has not defaulted", "no show cause notice"), a conditional ("if the
// Company defaults", "may"), a policy template ("probability of default") or an answer of "None" or "Nil" is not a finding. Each finding quotes the sentences as
// printed, with their pages, so a reader can judge it in seconds.
//
// Capped at medium (amendment of 13 Dec 2026, docs/backtest/AMENDMENT-2026-12-13-b.md): regulator action, insolvency, lender default and debt restructuring.
// On ten healthy companies they raised five of six false alarms, because a lender's report uses the same words about its own borrowers (an IBC application it
// filed, its customers' defaults, the restructuring scheme it offered). A sentence cannot say who the debtor is, so these stay visible and never flag alone.
//
// What it does not do: read tables, judge whether an event matters (a SEBI order on a related company reads the same as one on the borrower), or find what a report
// leaves out.

import type { PdfPage } from "../../extraction";
import type { NoteFinding } from "./ageing";

export type DisclosureRule = "regulator_action" | "insolvency" | "lender_default" | "debt_restructuring" | "shares_attached" | "auditor_resigned" | "preferential_issue" | "rating_downgrade";
export type Disclosure = { rule: DisclosureRule; severity: "high" | "medium"; page: number; sentence: string; /** Why a high event reads as less serious here, quoted from the passage. */ explained?: string };

type Rule = { id: DisclosureRule; title: string; triggers: RegExp[]; /** The sentence must also say one of these. */ needs?: RegExp; /** Severity when nothing below changes it. */ severity: "high" | "medium"; /** A sentence that matches this is the other severity. */ flip?: RegExp; /** Never this rule when the sentence says this. */ unless?: RegExp;
  /** Never above this severity: shown to the reader, never enough to flag a report by itself. */ max?: "medium" };

const RULES: Rule[] = [
  {
    id: "regulator_action", severity: "high", max: "medium", title: "A regulator or investigating agency has acted",
    triggers: [
      /forensic audit/i,
      /\b(?:SEBI|Securities and Exchange Board of India)\b[^.]{0,150}?\b(?:interim order|confirmatory order|adjudication order|show[- ]cause|investigation|restrain|debarr?ed|penalty)/i,
      /\bSerious Fraud Investigation Office\b|\bSFIO\b/,
      /\bEnforcement Directorate\b/,
      /search (?:and|&) seizure|survey under section 133A|search (?:operation )?under section 132/i,
      /\b(?:Central Bureau of Investigation|CBI)\b[^.]{0,80}?\b(?:FIR|case|registered|investigation)/,
    ],
  },
  {
    id: "insolvency", severity: "high", max: "medium", title: "An insolvency or winding-up proceeding is disclosed",
    triggers: [/Corporate Insolvency Resolution Process|\bCIRP\b|Insolvency and Bankruptcy Code|\bIBC\b|winding[- ]up petition|insolvency petition|section (?:7|9|10) of the (?:Insolvency|Code)/i],
    needs: /\b(?:filed|admitted|initiated|petition|application|commenced|order)\b/i,
    flip: /\bacqui(?:re|red|sition)\b/i,
  },
  {
    id: "lender_default", severity: "high", max: "medium", title: "A default or delay in paying lenders is disclosed",
    triggers: [
      /\bdefaulted\b|\bdefaults? in (?:the )?(?:re)?payment|\bdelay(?:s|ed)? in (?:the )?(?:re)?payment|\b(?:non|delayed)[- ]payment of (?:interest|principal|dues|instal)/i,
      /\bnot (?:been )?(?:able to )?(?:paid|repaid|serviced|service|repay|pay)\b[^.]{0,60}?\b(?:lenders?|banks?|creditors|debenture|interest|instal|principal)/i,
      /\bclassified (?:as|the (?:account|accounts|loan|loans) as) (?:an? )?(?:NPA|non[- ]performing|SMA)/i,
      /\b(?:lenders?|banks?)\b[^.]{0,80}?\brecall(?:ed)? (?:the|its|their) (?:loans?|facilit)/i,
      /\binvo(?:ked|cation of) (?:the )?(?:pledge|corporate guarantee|guarantee)/i,
    ],
    // Amendment (j) rule 5: charges the company levies on its own customers for paying late are not the company defaulting.
    unless: /statutory dues|income[- ]tax|\bGST\b|provident fund|\bTDS\b|\b(?:levied on|charged to|collected from|recovered from) (?:the |its )?(?:customers|borrowers|clients)\b|bounce charges|penal interest/i,
  },
  {
    id: "debt_restructuring", severity: "high", max: "medium", title: "Debt has been restructured, or a moratorium taken on it",
    triggers: [/one[- ]time restructuring|resolution framework|corporate debt restructuring|\bCDR\b|\bS4A\b|restructuring (?:of|plan for) (?:its |the )?(?:debts?|loans|borrowings|credit facilities)|(?:debt|loan) restructuring|availed (?:of )?(?:the )?moratorium/i],
    needs: /\b(?:invoked|implemented|approved|sanctioned|availed|signed|executed|under)\b/i,
    flip: /availed (?:of )?(?:the )?moratorium/i,
  },
  {
    id: "shares_attached", severity: "high", title: "Shares have been attached or a pledge invoked",
    // "Attached" as something done to the shares, never the boilerplate "rights, preferences and restrictions attached to the equity shares".
    triggers: [/\b(?:has|have|had|been|provisionally)\s+attached\b[^.]{0,80}?\bshares\b|\battachment of (?:the |its |his |her |their )?(?:[\w'’-]+ ){0,3}shares\b|\bshares\b[^.]{0,80}?\b(?:have|has|were|was) been (?:provisionally )?attached\b|\bpledged? shares\b[^.]{0,60}?\binvoked\b|\binvocation of (?:the )?pledge/i],
  },
  {
    id: "auditor_resigned", severity: "high", title: "The auditor has resigned",
    triggers: [/\b(?:statutory )?auditors?\b[^.]{0,40}?\bresign(?:ed|s)\b|\bresignation of (?:the )?(?:statutory )?auditors?\b/i],
  },
  {
    id: "preferential_issue", severity: "medium", title: "Shares or warrants were issued on a preferential basis",
    triggers: [/preferential (?:issue|allotment|basis)[^.]{0,200}?\b(?:warrants|shares|equity)\b|\b(?:issued|allotted)\b[^.]{0,80}?\bwarrants\b[^.]{0,80}?preferential/i],
  },
  {
    id: "rating_downgrade", severity: "medium", title: "A credit rating was downgraded",
    triggers: [/\bdowngrad(?:ed|e)\b[^.]{0,120}?\brating|\brating\b[^.]{0,120}?\bdowngrad(?:ed|e)\b/i],
    flip: /\brated\s+['"‘“]?(?:[A-Z]+\s)?D['"’”]?(?![A-Za-z+-])|\bdefault grade\b|Issuer Not Cooperating/i,
  },
];

const NEGATION = /\b(?:no|not|nil|neither|nor|without|none|never)\b/i;
// Amendment (j) rule 5: a sentence that says the event did not happen, wherever the words fall (a heading run into "The Company has not raised funds ...").
const DID_NOT = /\b(?:has|have|had) not (?:raised|issued|allotted|made|defaulted|delayed|resigned)\b/i;
// Amendment (j) rule 2: a resignation the auditor's own CARO 2020 clause (xviii) answer calls clean, or one a rule on auditor tenure or rotation required.
const RESIGNATION_EXPLAINED = /\bno (?:issues|objections|concerns)\b[^.]{0,80}?\b(?:raised|outgoing)\b|\b(?:RBI|Reserve Bank)\b[^.]{0,160}?\b(?:guidelines|circular|directions)\b[^.]{0,120}?\b(?:auditors?|tenure|appointment)\b|\b(?:completion|expiry|end) of (?:its|their|the) (?:term|tenure)\b|\bmandatory rotation\b/i;
// Modal words are matched in lower case only, so the month "May" is not read as "may".
const CONDITIONAL = /\b(?:if|If|may|might|could|would|whether|Whether)\b|\b[Ii]n (?:the )?(?:event|case) of\b|probability of default|loss given default|exposure at default|\bdefault risk\b|risk of default|events? of default|defaulted party|due but not paid|\bAny (?:delay|default)\b|\bDetails of\b/;
const ANSWERED_NONE = /[:\-–]\s*(?:none|nil|not applicable)\.?\s*$/i;

/** The sentences of a page: lines joined, split after a full stop or semicolon that is followed by a capital or an opening bracket. */
export function sentencesOf(text: string): string[] {
  const flat = text.replace(/-\n(?=[a-z])/g, "").replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
  return flat.split(/(?<=[.;])\s+(?=[A-Z(“"])/).map((s) => s.trim()).filter((s) => s.length >= 20 && s.length <= 900);
}

/** A run of table cells read as one "sentence" (a share-capital or indebtedness table): more than a quarter of its words are figures. */
const tableLike = (s: string) => {
  const words = s.split(" ");
  return words.filter((w) => /\d/.test(w)).length > words.length * 0.25;
};

function matchIn(rule: Rule, s: string): "high" | "medium" | null {
  if (rule.unless?.test(s) || CONDITIONAL.test(s) || ANSWERED_NONE.test(s) || DID_NOT.test(s) || tableLike(s)) return null;
  if (rule.needs && !rule.needs.test(s)) return null;
  let hit = false;
  for (const re of rule.triggers) {
    // Every place the trigger occurs: a negation before any of them ("were not allowed to go for a one-time restructuring") rules the sentence out.
    for (const m of s.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`))) {
      if (NEGATION.test(s.slice(Math.max(0, m.index! - 160), m.index!))) return null;
      hit = true;
    }
  }
  if (!hit) return null;
  const other = rule.severity === "high" ? "medium" : "high";
  const sev = rule.flip?.test(s) ? other : rule.severity;
  return rule.max ?? sev;
}

/** Every sentence that states one of the events, and how many sentences were read: a report with sentences and no hits was read and is clear of these words,
 * which is not the same as a report with no text. */
export function readDisclosures(pages: PdfPage[]): { hits: Disclosure[]; sentences: number } {
  const out: Disclosure[] = [];
  const seen = new Set<string>();
  let sentences = 0;
  for (const p of pages) {
    const ss = sentencesOf(p.text);
    sentences += ss.length;
    for (const [i, s] of ss.entries()) {
      for (const rule of RULES) {
        let sev = matchIn(rule, s);
        if (!sev) continue;
        const key = `${rule.id}|${s.slice(0, 120).toLowerCase()}`;
        if (seen.has(key)) continue; // the same sentence repeated (a standalone and a consolidated report) is one
        seen.add(key);
        // The passage around a resignation: this sentence and the two after it, where CARO's answer or the stated reason sits.
        const why = rule.id === "auditor_resigned" ? ss.slice(i, i + 3).find((x) => RESIGNATION_EXPLAINED.test(x)) : undefined;
        if (why) sev = "medium";
        out.push({ rule: rule.id, severity: sev, page: p.num, sentence: s, ...(why ? { explained: why } : {}) });
      }
    }
  }
  return { hits: out, sentences };
}

const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, Math.max(s.lastIndexOf(" ", n - 4), Math.floor(n / 2))).trim()} ...`);

/** One finding per rule, at its highest severity, quoting up to three of its sentences with their pages. */
export function disclosureFindings(found: Disclosure[]): NoteFinding[] {
  const out: NoteFinding[] = [];
  for (const rule of RULES) {
    const hits = found.filter((d) => d.rule === rule.id);
    if (hits.length === 0) continue;
    const sev = hits.some((h) => h.severity === "high") ? "high" : "medium";
    const lead = hits.find((h) => h.severity === sev)!;
    const pages = [...new Set(hits.map((h) => h.page))].sort((a, b) => a - b);
    out.push({
      id: `disclosure_${rule.id}`, severity: sev, page: lead.page,
      title: `${rule.title} (p. ${pages.slice(0, 6).join(", ")}${pages.length > 6 ? " ..." : ""})`,
      detail: [lead, ...hits.filter((h) => h !== lead)].slice(0, 3).map((h) => `p. ${h.page}: "${clip(h.sentence, 260)}"`).join(" ")
        + (sev === "medium" && lead.explained ? ` Read as medium, not high: the passage says "${clip(lead.explained, 200)}"` : "")
        + " Read the page: the words are matched, not understood.",
    });
  }
  return out;
}
