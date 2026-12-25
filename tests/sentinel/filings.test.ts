// The filing watcher: the announcement classifier, the BSE reply parser (against the shape of a real sample response from
// the open-source `bse` client), the fetch's failure modes, and the store that keeps each announcement once.
// Nothing here talks to BSE.

import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { bseAnnouncementsUrl, classifyAnnouncement, classifyRisk, fetchFilings, parseBseAnnouncements } from "../../app/sentinel/lib/filings";
import { watchFilings } from "../../app/sentinel/lib/filingWatch";
import { getAdmin, isFailure } from "../../app/sentinel/lib/server";
import { FakeBackend, useBackend } from "./fake-backend";

// The field names and value shapes are those of the sample in BseIndiaApi/src/samples/announcements.json.
const row = (over: Record<string, unknown>) => ({
  NEWSID: "6fb57b5e-a05f-4e05-b2da-6e2b5bfe32ae", SCRIP_CD: 532540, NEWSSUB: "TATA CONSULTANCY SERVICES LTD. - 532540 - Announcement under Regulation 30 (LODR)-Newspaper Publication",
  DT_TM: "2026-10-09T17:05:11.37", NEWS_DT: "2026-10-09T17:05:11.37", ATTACHMENTNAME: "aab5.pdf", HEADLINE: "", CATEGORYNAME: null, SUBCATNAME: "General",
  NSURL: "https://www.bseindia.com/stock-share-price/tata-consultancy-services-ltd/tcs/532540/", ...over,
});
const feed = (rows: unknown[]) => ({ Table: rows, Table1: [{ ROWCNT: rows.length }] });

test("results and annual reports are filings; notices, certificates and meeting intimations are not", () => {
  assert.equal(classifyAnnouncement("TCS - Financial Results for the quarter ended September 30, 2026"), "results");
  assert.equal(classifyAnnouncement("Outcome of Board Meeting - Unaudited Financial Results for the half year"), "results");
  assert.equal(classifyAnnouncement("Submission of Annual Report for FY 2025-26"), "annual_report");
  assert.equal(classifyAnnouncement("Reg. 39 (3) - Details of Loss of Certificate / Duplicate Certificate"), null);
  assert.equal(classifyAnnouncement("Intimation of Board Meeting to consider financial results"), null);
  assert.equal(classifyAnnouncement("Notice of the 31st Annual General Meeting"), null);
});

test("the parser keeps only filings, reads BSE's field names, and survives nulls and a broken body", () => {
  const out = parseBseAnnouncements(feed([
    row({ NEWSID: "n1", NEWSSUB: "TCS - Financial Results for the quarter ended September 30, 2026", SUBCATNAME: "Financial Results", CATEGORYNAME: null }),
    row({ NEWSID: "n2" }),
    row({ NEWSID: "n3", NEWSSUB: "TCS - Annual Report 2025-26", DT_TM: undefined, NEWS_DT: "2026-06-01T10:00:00" }),
    row({ NEWSID: undefined, NEWSSUB: "Financial Results" }),
  ]));
  assert.deepEqual(out.map((f) => [f.external_id, f.kind, f.filed_at]), [["n1", "results", "2026-10-09T17:05:11.37"], ["n3", "annual_report", "2026-06-01T10:00:00"]]);
  assert.match(out[0].url ?? "", /bseindia\.com\/stock-share-price/);
  assert.deepEqual(parseBseAnnouncements(null), []);
  assert.deepEqual(parseBseAnnouncements({ Table: "nope" }), []);
});

test("the request carries the scrip, the date window and BSE's own parameter names", () => {
  const url = bseAnnouncementsUrl("532540", new Date("2026-10-01T00:00:00Z"), new Date("2026-10-11T00:00:00Z"));
  const q = new URL(url).searchParams;
  assert.equal(new URL(url).pathname, "/BseIndiaAPI/api/AnnSubCategoryGetData/w");
  assert.deepEqual([q.get("strScrip"), q.get("strPrevDate"), q.get("strToDate"), q.get("strType"), q.get("strCat")], ["532540", "20261001", "20261011", "C", "-1"]);
});

test("a refusal, a non-JSON page, a changed format, a network error and a bad scrip code each say what happened", async () => {
  const reply = (status: number, body: string) => (async () => new Response(body, { status })) as unknown as typeof fetch;
  assert.deepEqual(await fetchFilings("532540", new Date(), 10, reply(403, "denied")), { ok: false, error: "BSE answered 403." });
  assert.match((await fetchFilings("532540", new Date(), 10, reply(200, "<html>captcha</html>")) as { error: string }).error, /did not return JSON/);
  assert.match((await fetchFilings("532540", new Date(), 10, reply(200, JSON.stringify({ rows: [] }))) as { error: string }).error, /format may have changed/);
  assert.match((await fetchFilings("532540", new Date(), 10, (async () => { throw new Error("ECONNRESET"); }) as unknown as typeof fetch) as { error: string }).error, /Could not reach BSE: ECONNRESET/);
  assert.match((await fetchFilings("TCS") as { error: string }).error, /not a BSE scrip code/);
  const ok = await fetchFilings("532540", new Date(), 10, reply(200, JSON.stringify(feed([row({ NEWSID: "n1", NEWSSUB: "Financial Results" })]))));
  assert.equal(ok.ok && ok.filings.length, 1);
});

// ---- the store ---------------------------------------------------------------------------------------------------

const backend = new FakeBackend();
before(async () => { await backend.start(); useBackend(backend); });
after(() => backend.stop());
let wsId = "";
beforeEach(() => { backend.tables = {}; wsId = randomUUID(); });
const admin = () => { const a = getAdmin(); if (isFailure(a)) throw new Error("no admin"); return a.admin; };
const feedOf = (...ids: string[]) => (async () => new Response(JSON.stringify(feed(ids.map((id) => row({ NEWSID: id, NEWSSUB: `Financial Results ${id}` })))), { status: 200 })) as unknown as typeof fetch;

test("a filing is stored once however often the watcher sees it, and new ones are added alongside", async () => {
  const first = await watchFilings(admin(), [{ id: wsId, bse_code: "532540" }], { fetchFn: feedOf("a", "b") });
  assert.deepEqual([first.checked, first.stored, first.failed], [1, 2, []]);
  const again = await watchFilings(admin(), [{ id: wsId, bse_code: "532540" }], { fetchFn: feedOf("a", "b", "c") });
  assert.equal(again.stored, 1);
  assert.deepEqual(backend.rowsOf("sentinel_filings").map((r) => r.external_id).sort(), ["a", "b", "c"]);
  assert.equal(backend.rowsOf("sentinel_filings")[0].status, "new");
});

test("a company with no scrip code is skipped, and a failing feed is reported against its company without stopping the rest", async () => {
  const other = randomUUID();
  const fetchFn = (async (url: string) => (String(url).includes("strScrip=111111") ? new Response("no", { status: 403 }) : new Response(JSON.stringify(feed([row({ NEWSID: "z", NEWSSUB: "Financial Results" })])), { status: 200 }))) as unknown as typeof fetch;
  const r = await watchFilings(admin(), [{ id: wsId, bse_code: null }, { id: other, bse_code: "111111" }, { id: randomUUID(), bse_code: "532540" }], { fetchFn });
  assert.equal(r.checked, 2);
  assert.equal(r.stored, 1);
  assert.deepEqual(r.failed, [`${other}: BSE answered 403.`]);
});

test("risk events: defaults, insolvency, an auditor leaving, a rating cut, a pledge and a CFO leaving are read; good news and routine notices are not", () => {
  const cases: [string, string | null][] = [
    ["Disclosure of defaults on payment of interest/repayment of principal amount on loans from banks / financial institutions", "default"],
    ["Delay in payment of interest on Non-Convertible Debentures", "default"],
    ["Intimation of admission of application under Section 7 of the IBC by the National Company Law Tribunal", "insolvency"],
    ["Initiation of Corporate Insolvency Resolution Process (CIRP)", "insolvency"],
    ["Resignation of Statutory Auditors", "auditor_resigned"],
    ["Announcement under Regulation 30 - M/s ABC & Co., Statutory Auditors of the Company have tendered their resignation", "auditor_resigned"],
    ["Credit Rating - CARE downgrades long term bank facilities to CARE BB", "rating_downgrade"],
    ["Credit rating: outlook revised to Negative", "rating_downgrade"],
    ["ICRA rating moved to Issuer Not Cooperating category", "rating_downgrade"],
    ["Disclosure under SAST Regulation 31(1) and 31(2) - creation of pledge by promoter", "pledge"],
    ["Invocation of pledge on promoter shares", "pledge"],
    ["Resignation of Chief Financial Officer", "kmp_resigned"],
    ["Audit committee did not recommend the financial results for the quarter ended June 30, 2018 pending closure of certain matters", "results_delayed"],
    ["Delay in submission of audited financial results for the year ended March 31, 2026", "results_delayed"],
    ["Board meeting: consideration of the financial results deferred", "results_delayed"],
    ["Initiation of forensic audit by the lenders", "investigation"],
    ["Search conducted by the Income Tax Department at the Company's premises", "investigation"],
    ["GST survey at the registered office", "investigation"],
    ["Financial Results for the quarter ended June 30, 2026 approved by the Board", null],
    ["Intimation of Board Meeting to consider results; the earlier date stands deferred", null],
    ["Results of the postal ballot", null],
    ["Research report and survey of customers", null],
    ["Credit rating reaffirmed at AA+ (Stable)", null],
    ["Credit Rating upgraded to AA", null],
    ["Release of pledge on promoter shares", null],
    ["Resignation of Internal Auditor", null],
    ["Appointment of Statutory Auditors", null],
    ["Trading window closure", null],
  ];
  for (const [text, want] of cases) assert.equal(classifyRisk(text), want, text);
  // a risk event outranks results in the same announcement, and results still classify when there is none
  assert.equal(classifyAnnouncement("Outcome of Board Meeting - Financial Results and Resignation of Statutory Auditors"), "auditor_resigned");
  assert.equal(classifyAnnouncement("Financial Results for the quarter ended September 30, 2026"), "results");
});

test("a risk event the watcher stores is also raised on the owner's alert desk once, with its clock; results are not raised", async () => {
  const owner = randomUUID();
  backend.unique.sentinel_alerts = ["workspace_id", "alert_key"];
  const fetchFn = (async () => new Response(JSON.stringify(feed([row({ NEWSID: "r1", NEWSSUB: "Resignation of Statutory Auditors" }), row({ NEWSID: "r2", NEWSSUB: "Financial Results for the quarter" })])), { status: 200 })) as unknown as typeof fetch;
  const now = new Date("2026-12-13T00:00:00Z");
  const first = await watchFilings(admin(), [{ id: wsId, bse_code: "532540", owner_id: owner }], { fetchFn, now });
  assert.equal(first.stored, 2);
  assert.equal(first.alerts_raised, 1);
  const alerts = backend.rowsOf("sentinel_alerts");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].check_id, "filing:auditor_resigned");
  assert.equal(alerts[0].severity, "high");
  assert.equal(alerts[0].due_at, "2027-01-12T00:00:00.000Z");
  const again = await watchFilings(admin(), [{ id: wsId, bse_code: "532540", owner_id: owner }], { fetchFn, now });
  assert.equal(again.alerts_raised, 0);
  assert.equal(backend.rowsOf("sentinel_alerts").length, 1);
});

test("a database without the newest kinds keeps the rest of the batch and says what was left out", async () => {
  // The kind check as it stands before 20261226000000_sentinel_filing_risk_kinds.sql: the whole insert is refused when one row has a kind it does not know.
  const stored: { kind: string }[] = [];
  const old = { from: () => ({
    select: () => ({ eq: async () => ({ data: [], error: null }) }),
    insert: async (rows: { kind: string }[]) => { if (rows.some((r) => r.kind === "results_delayed" || r.kind === "investigation")) return { error: { code: "23514", message: "violates check constraint" } }; stored.push(...rows); return { error: null }; },
  }) } as unknown as Parameters<typeof watchFilings>[0];
  const fetchFn = (async () => new Response(JSON.stringify(feed([row({ NEWSID: "a", NEWSSUB: "Annual Report 2025-26" }), row({ NEWSID: "b", NEWSSUB: "Initiation of forensic audit" })])), { status: 200 })) as unknown as typeof fetch;
  const r = await watchFilings(old, [{ id: "w", bse_code: "532540" }], { fetchFn });
  assert.deepEqual([r.stored, stored.map((x) => x.kind)], [1, ["annual_report"]]);
  assert.match(r.failed[0], /1 announcement\(s\) not stored until 20261226000000.*forensic audit/);
});

// The wording below is copied from real BSE announcements (docs/watcher-check.md); each was labelled wrongly before.
test("real announcements: an advert, a meeting notice or a trading-window closure about results is not results", () => {
  const text = "Unaudited Financial Results for the quarter ended June 30, 2021";
  for (const c of ["Newspaper Publication", "Board Meeting", "Closure of Trading Window", "Analyst / Investor Meet", "Investor Presentation", "Press Release / Media Release"]) assert.equal(classifyAnnouncement(text, c), null, c);
  for (const c of ["Financial Results", "Outcome of Board Meeting", "General", null]) assert.equal(classifyAnnouncement(text, c), "results", String(c));
  assert.equal(classifyAnnouncement("Board Meeting Intimation for Approval Of Financial Results And Consideration Of Declaration Of Third Interim Dividend"), null);
});

test("real announcements: a merger before the tribunal is not an insolvency, and an insolvency before the tribunal still is", () => {
  for (const t of ["Notice Of National Company Law Tribunal (NCLT) Convened Meeting Of Secured Creditors", "Update On Meetings Convened Under The Directions Of The Hon'ble National Company Law Tribunal", "Scheme of Arrangement - we have received corrigendum order from the Hon'ble National Company Law Tribunal"]) assert.equal(classifyRisk(t), null, t);
  assert.equal(classifyRisk("Orders Of National Company Law Tribunal For Initiation Of Corporate Insolvency Resolution Process"), "insolvency");
});

test("real announcements: a quarterly disclosure of defaults, and an independent director leaving, are raised", () => {
  assert.equal(classifyRisk("Disclosure On Defaults On Payment Of Interest/ Repayment Of Principal Amount On Loans From Banks"), "default");
  assert.equal(classifyRisk("Announcement under Regulation 30 (LODR)-Resignation of Director - Resignation of an Independent Director"), "kmp_resigned");
  assert.equal(classifyRisk("Announcement under Regulation 30 (LODR)-Resignation of Director - Nominee Director"), null);
});

test("real announcements: BSE's Regulation 34 category is the annual report even when headed as a meeting notice; a letter saying where to find it is not", () => {
  assert.equal(classifyAnnouncement("Reg. 34 (1) Annual Report. - Notice of 39th Annual General Meeting and Annual Report for FY2026", "Reg. 34 (1) Annual Report"), "annual_report");
  assert.equal(classifyAnnouncement("Letter Sent To Members - Pursuant to Regulation 36(1)(b) of SEBI LODR Regulations, 2015, the Company has sent letter providing web link of Integrated Annual Report 2025-26.", "General"), null);
});

test("real announcements: a recording, a transcript or slides about results are not results", () => {
  for (const t of ["Submission Of Audio Recording Of Analysts / Investors' Call Pertaining To The Audited Financial Results", "Transcript Of Earnings Call Pertaining To The Audited Financial Results", "Investor Presentation On The Audited Standalone And Consolidated Financial Results"]) assert.equal(classifyAnnouncement(t, "General"), null, t);
});
