// Sentinel - the filing watcher: has a covered company filed new results or an annual report? Reads BSE's corporate
// announcements feed for each company that has a BSE scrip code, keeps only results and annual-report announcements,
// and stores each once. The digest then lists them under "new filings", with a link to the company's BSE page.
//
// What is checked and what is not. Run against the live feed on 25 December 2026: BSE answered, and the response had the
// expected shape (a "Table" list of announcements with NEWSID, NEWSSUB, HEADLINE, SUBCATNAME, DT_TM, ATTACHMENTNAME, NSURL).
// The wording rules below were corrected on 1,449 real announcements of 18 companies (docs/watcher-check.md). BSE can still
// refuse a server's request; a refusal is reported in the cron's response, never swallowed.

/** New figures (results, annual report) and the risk events a lender's early-warning policy names: each risk kind is also raised as an alert on the alert desk. */
export type FilingKind = "results" | "annual_report" | RiskKind;
export type RiskKind = "insolvency" | "default" | "auditor_resigned" | "results_delayed" | "investigation" | "rating_downgrade" | "pledge" | "kmp_resigned";

export const RISK_KINDS: RiskKind[] = ["insolvency", "default", "auditor_resigned", "results_delayed", "investigation", "rating_downgrade", "pledge", "kmp_resigned"];
export const isRiskKind = (k: string): k is RiskKind => (RISK_KINDS as string[]).includes(k);

export const KIND_LABEL: Record<FilingKind, string> = {
  results: "Results",
  annual_report: "Annual report",
  insolvency: "Insolvency proceeding",
  default: "Default or delay in paying lenders",
  auditor_resigned: "Statutory auditor resigned",
  results_delayed: "Results late, deferred or not approved",
  investigation: "Forensic audit, search or investigation",
  rating_downgrade: "Credit rating cut or under watch",
  pledge: "Promoter shares pledged or pledge invoked",
  kmp_resigned: "CFO, CEO, MD or an independent director resigned",
};

/** How serious each risk event is on the alert desk: a default, an insolvency petition, an auditor walking out or results that cannot be published is high; the
 * rest are worth a look. (Jet Airways told the exchange in August 2018 that its audit committee had not recommended the quarter's results; it stopped flying in April 2019.) */
export const RISK_SEVERITY: Record<RiskKind, "high" | "medium"> = { insolvency: "high", default: "high", auditor_resigned: "high", results_delayed: "high", investigation: "medium", rating_downgrade: "medium", pledge: "medium", kmp_resigned: "medium" };

/** The risk event an announcement reports, from its subject, headline and subcategory, or null. Most serious first, so an announcement that names two is filed
 * under the worse one. The wording follows the disclosures listed companies make under SEBI LODR Regulation 30 and SAST Regulation 31; it is read, not
 * understood, so a human reads every alert before it is closed. A rating letter whose text does not say which way the rating went raises nothing: the direction is
 * in the attached file, which the watcher does not open. */
export function classifyRisk(text: string): RiskKind | null {
  const t = text.toLowerCase();
  // Mergers go through the same tribunal as insolvencies: a meeting it convened, or a scheme of arrangement, is not an insolvency unless the text says so.
  const merger = /\bscheme of (arrangement|amalgamation|merger|demerger)\b|\bconvened\b|\bconvening\b/.test(t) && !/\b(insolvency|cirp|winding[- ]up|resolution professional)\b/.test(t);
  if (!merger && /\b(insolvency (petition|proceeding|resolution|application)|corporate insolvency|cirp\b|nclt\b|national company law tribunal|winding[- ]up petition|interim resolution professional)/.test(t)) return "insolvency";
  if (/\b(defaults? (in|on) (the )?(payment|repayment|servicing)|disclosure of defaults?\b|defaults? on (loans|debt|borrowings|interest|ncds?|debentures)|delay in (payment|repayment|servicing) of (interest|principal|debt|dues)|non[- ]payment of (interest|principal)|failure to (pay|repay|service))/.test(t)) return "default";
  if (/\b(resignation of (the )?(joint |statutory )?auditors?\b|(statutory|joint) auditors?\b.{0,40}\bresign)/.test(t)) return "auditor_resigned";
  if (/\bresults?\b/.test(t) && !/\bintimation of (the )?board meeting\b/.test(t) && (/\b(delay(ed)?|postpone(d|ment)?|defer(red|ral|ment)?|non[- ]submission|unable to (submit|approve|declare|publish|finali[sz]e)|not in a position to (submit|approve|declare|publish|finali[sz]e))\b[^.]{0,90}\bresults?\b/.test(t) || /\bresults?\b[^.]{0,90}\b(postponed|deferred|delayed|(could not|cannot|not) be (considered|approved|submitted|taken up)|not (been )?(recommended|approved|submitted|considered))\b/.test(t) || /\bnot recommend(ed)?\b[^.]{0,90}\bresults?\b/.test(t))) return "results_delayed";
  if (/\bforensic (audit|auditor|investigation|review)\b|\bsearch and seizure\b|\b(income[- ]tax|enforcement directorate|central bureau of investigation|cbi|gst|dggi|sfio|serious fraud investigation office)\b[^.]{0,60}\b(search(es)?|survey|raid|seizure|investigat\w+)\b|\b(search(es)?|survey|raid|investigation)\b[^.]{0,60}\b(income[- ]tax|enforcement directorate|central bureau of investigation|cbi|gst|dggi|sfio|serious fraud investigation office)\b/.test(t)) return "investigation";
  if (/\brating/.test(t) && /(downgrad|revised? (to |the outlook to )?negative|outlook (revised |changed )?to negative|watch with negative|negative implications|issuer not cooperating|non[- ]cooperat|rating.{0,20}withdrawn|\bd\b rating|lowered)/.test(t)) return "rating_downgrade";
  if (/\b(pledge|encumbrance|invocation of)/.test(t) && !(/\brelease of (pledge|encumbrance)\b/.test(t) && !/\b(creation|invocation|invoked|created)\b/.test(t))) return "pledge";
  if (/\bresignation (letter )?(of|by) (the |an? )?(chief financial officer|cfo|chief executive officer|ceo|managing director|whole[- ]time director|independent director)/.test(t) || (/\bresignation of director\b/.test(t) && /\bindependent director\b/.test(t))) return "kmp_resigned";
  return null;
}

export type Filing = {
  external_id: string;
  kind: FilingKind;
  headline: string;
  filed_at: string; // ISO timestamp as BSE prints it (India time, no zone)
  url: string | null;
  /** The announcement's attached file name (BSE's ATTACHMENTNAME), when it has one; used to fetch an annual report's PDF. Not stored with the filing. */
  attachment?: string | null;
  /** True when BSE itself files the announcement as the annual report (Regulation 34), not only when its text mentions one. Not stored with the filing. */
  is_report?: boolean;
};

const BASE = "https://api.bseindia.com/BseIndiaAPI/api/AnnSubCategoryGetData/w";

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

export function bseAnnouncementsUrl(scripCode: string, from: Date, to: Date, page = 1): string {
  const q = new URLSearchParams({ pageno: String(page), strCat: "-1", subcategory: "-1", strPrevDate: ymd(from), strToDate: ymd(to), strSearch: "P", strScrip: scripCode, strType: "C" });
  return `${BASE}?${q}`;
}

/** BSE's own categories that talk about results or a report without being one: the advert, the notice that a meeting will be held, the call, the slides. */
const NOT_FIGURES = /^(newspaper publication|board meeting|board meeting rescheduled|closure of trading window|analyst \/ investor meet|investor presentation|earnings call transcript|press release|business responsibility|meeting updates)/i;
/** BSE's category for the annual report itself, filed under SEBI LODR Regulation 34. */
const REPORT_CATEGORY = /^reg\.? ?34\b/i;

/** A risk event (see classifyRisk), else results or annual report, from the words BSE puts in the subject, headline and subcategory. Everything else (trading-window
 * notices, share-certificate duplicates, board-meeting intimations) is not a new set of figures. */
export function classifyAnnouncement(text: string, category: string | null = null): FilingKind | null {
  const risk = classifyRisk(text);
  if (risk) return risk;
  const t = text.toLowerCase();
  if (category && NOT_FIGURES.test(category)) return null;
  if (category && REPORT_CATEGORY.test(category)) return "annual_report"; // often headed "Notice of the AGM and Annual Report"
  // A letter to shareholders saying where the report can be found (Regulation 36(1)(b)) is not the report.
  if (/\bannual report\b/.test(t) && !/\bletters?\b.{0,40}\b(members|shareholders)\b|\b36\s*\(1\)\s*\(b\)/.test(t) && !/\bnotice of (the )?\d*\w* ?(annual general|agm)/.test(t)) return "annual_report";
  // "Outcome of Board Meeting" carries the results when its text says so; a bare "intimation" of a meeting does not.
  if (/\b(audio|video) recordings?\b|\btranscripts?\b|\binvestor presentation\b/.test(t)) return null; // about the results, but no figures filed
  if (/(financial results|unaudited.*results|audited.*results|results for the (quarter|year|half))/.test(t) && !/\bintimation of\b.*\bboard meeting\b|\bboard meeting intimation\b/.test(t)) return "results";
  return null;
}

/** The announcements in one feed response that are filings. Tolerates missing fields (BSE leaves CATEGORYNAME null) and
 * a malformed body, returning nothing rather than throwing. */
export function parseBseAnnouncements(json: unknown): Filing[] {
  const table = (json as { Table?: unknown } | null)?.Table;
  if (!Array.isArray(table)) return [];
  const out: Filing[] = [];
  for (const raw of table) {
    const r = raw as Record<string, unknown>;
    const id = typeof r.NEWSID === "string" ? r.NEWSID : null;
    const when = typeof r.DT_TM === "string" ? r.DT_TM : typeof r.NEWS_DT === "string" ? r.NEWS_DT : null;
    if (!id || !when) continue;
    const headline = [r.NEWSSUB, r.HEADLINE].filter((x): x is string => typeof x === "string" && x.trim() !== "").join(" - ");
    const kind = classifyAnnouncement([r.NEWSSUB, r.HEADLINE, r.SUBCATNAME, r.CATEGORYNAME].filter((x) => typeof x === "string").join(" "), typeof r.SUBCATNAME === "string" ? r.SUBCATNAME.trim() : null);
    if (!kind) continue;
    const is_report = typeof r.SUBCATNAME === "string" && REPORT_CATEGORY.test(r.SUBCATNAME.trim());
    out.push({ external_id: id, kind, headline: headline.slice(0, 400), filed_at: when, url: typeof r.NSURL === "string" && /^https?:\/\//.test(r.NSURL) ? r.NSURL : null, attachment: typeof r.ATTACHMENTNAME === "string" && r.ATTACHMENTNAME.trim() !== "" ? r.ATTACHMENTNAME.trim() : null, ...(is_report ? { is_report } : {}) });
  }
  return out;
}

export type FilingCheck = { ok: true; filings: Filing[] } | { ok: false; error: string };

/** One company's announcements for the last `days` days. */
export async function fetchFilings(scripCode: string, now: Date = new Date(), days = 10, fetchFn: typeof fetch = fetch): Promise<FilingCheck> {
  if (!/^\d{5,6}$/.test(scripCode)) return { ok: false, error: `"${scripCode}" is not a BSE scrip code (5-6 digits).` };
  const from = new Date(now.getTime() - days * 86_400_000);
  try {
    const res = await fetchFn(bseAnnouncementsUrl(scripCode, from, now), {
      headers: { "user-agent": "Mozilla/5.0 (compatible; Sentinel/1.0)", accept: "application/json, text/plain, */*", origin: "https://www.bseindia.com", referer: "https://www.bseindia.com/" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return { ok: false, error: `BSE answered ${res.status}.` };
    let json: unknown;
    try { json = await res.json(); } catch { return { ok: false, error: "BSE did not return JSON (it may be refusing automated requests)." }; }
    if (!json || typeof json !== "object" || !Array.isArray((json as { Table?: unknown }).Table)) return { ok: false, error: "BSE's reply had no announcement list; the feed format may have changed." };
    return { ok: true, filings: parseBseAnnouncements(json) };
  } catch (e) {
    return { ok: false, error: `Could not reach BSE: ${(e as Error).message}` };
  }
}
