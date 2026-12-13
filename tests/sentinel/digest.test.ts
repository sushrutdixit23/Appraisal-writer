// The coverage digest: what lands on the list, in what order, and what never does.

import test from "node:test";
import assert from "node:assert/strict";
import { alertQueue, buildDigest } from "../../app/sentinel/lib/digest";
import type { Investigation, Recommendation } from "../../app/sentinel/lib/types";
import { st, ws } from "./helpers";

const ME = "me";
const mine = (id: string, over = {}) => ws(id, { sector: "technology", owner_id: ME, is_public_reference: false, ...over });
const inv = (over: Partial<Investigation>): Investigation => ({ id: "i", workspace_id: "a", period_label: "FY26", status: "pending", observation: [], confidence_score: 50, ...over } as Investigation);
const rec = (over: Partial<Recommendation>): Recommendation => ({ id: "r", workspace_id: "a", status: "pending", priority: "Low", title: "t", owner: "CFO", timeline: "soon", business_value: "v", ...over } as Recommendation);
const base = { userId: ME, today: "2026-10-28", statements: [], recommendations: [], investigations: [] };
const section = (d: ReturnType<typeof buildDigest>, id: string) => d.sections.find((s) => s.id === id)!;

test("pending drafts are listed most confident first; decided and other people's drafts are not", () => {
  const d = buildDigest({
    ...base, workspaces: [mine("a"), mine("b"), ws("ref", { sector: "technology", owner_id: null })],
    investigations: [inv({ id: "1", workspace_id: "a", confidence_score: 60 }), inv({ id: "2", workspace_id: "b", confidence_score: 85 }), inv({ id: "3", workspace_id: "a", status: "rejected", period_label: "FY25" }), inv({ id: "4", workspace_id: "ref", confidence_score: 99 })],
  });
  assert.deepEqual(section(d, "decide").items.map((i) => i.company_name), ["B", "A"]);
});

test("an untraced figure in a draft is called out in its line", () => {
  const d = buildDigest({ ...base, workspaces: [mine("a")], investigations: [inv({ grounding_warnings: ["x", "y"] })] });
  assert.match(section(d, "decide").items[0].detail, /2 figures in the narrative could not be traced/);
});

test("a flagged company with no investigation shows up; once investigated it does not; a reference company never does", () => {
  const statements = [
    st("a", { period_label: "FY26", period_end_date: "2026-03-31", revenue_from_operations: 150 }), st("a", { period_label: "FY25", period_end_date: "2025-03-31", revenue_from_operations: 100 }),
    st("ref", { period_label: "FY26", period_end_date: "2026-03-31", revenue_from_operations: 150 }), st("ref", { period_label: "FY25", period_end_date: "2025-03-31", revenue_from_operations: 100 }),
  ];
  const workspaces = [mine("a"), ws("ref", { sector: "technology", owner_id: null, is_public_reference: true })];
  const open = buildDigest({ ...base, workspaces, statements });
  assert.deepEqual(section(open, "investigate").items.map((i) => i.company_name), ["A"]);
  const done = buildDigest({ ...base, workspaces, statements, investigations: [inv({ status: "approved" })] });
  assert.equal(section(done, "investigate").items.length, 0);
});

test("recommendations come High before Low, and only pending ones", () => {
  const d = buildDigest({ ...base, workspaces: [mine("a")], recommendations: [rec({ id: "1", priority: "Low", title: "low one" }), rec({ id: "2", priority: "High", title: "high one" }), rec({ id: "3", status: "approved", priority: "High", title: "done" })] });
  assert.deepEqual(section(d, "recommendations").items.map((i) => i.title), ["High: high one", "Low: low one"]);
});

test("overdue data requests are listed; open-and-on-time and submitted ones are not", () => {
  const d = buildDigest({
    ...base, workspaces: [mine("a")],
    requests: [
      { workspace_id: "a", period_end_date: "2026-03-31", due_date: "2026-04-15", status: "open" },
      { workspace_id: "a", period_end_date: "2026-09-30", due_date: "2026-11-15", status: "open" },
      { workspace_id: "a", period_end_date: "2026-06-30", due_date: "2026-07-15", status: "submitted" },
    ],
  });
  assert.equal(section(d, "requests").items.length, 1);
  assert.match(section(d, "requests").items[0].title, /2026-03-31 not received/);
});

test("stale inputs: a missing year, no price, an old price - and a current one is left alone", () => {
  const withShares = (id: string, end: string) => st(id, { period_label: "FY", period_end_date: end, shares_outstanding: 1000 });
  const d = buildDigest({
    ...base, workspaces: [mine("old"), mine("noprice"), mine("stale", { market_price: 10, market_price_as_of: "2026-10-10" }), mine("fresh", { market_price: 10, market_price_as_of: "2026-10-27" }), mine("empty")],
    statements: [withShares("old", "2025-03-31"), withShares("noprice", "2026-03-31"), withShares("stale", "2026-03-31"), withShares("fresh", "2026-03-31")],
  });
  const titles = section(d, "data").items.map((i) => i.title).join(" | ");
  assert.match(titles, /OLD - the year to 2026-03-31 is not on file/);
  assert.match(titles, /NOPRICE - no share price/);
  assert.match(titles, /STALE - share price is 18 days old/);
  assert.match(titles, /EMPTY - no annual statements/);
  assert.ok(!/FRESH/.test(titles));
  assert.equal(d.total, section(d, "data").items.length);
});

test("new filings lead the digest, newest first, own companies only, with the BSE link", () => {
  const d = buildDigest({
    ...base, workspaces: [mine("a"), mine("b"), ws("ref", { sector: "technology", owner_id: null })],
    filings: [
      { id: "1", workspace_id: "a", kind: "results", headline: "Financial Results Q2", filed_at: "2026-10-09T17:05:11", url: "https://www.bseindia.com/x" },
      { id: "2", workspace_id: "b", kind: "annual_report", headline: "Annual Report FY26", filed_at: "2026-10-20T09:00:00", url: null },
      { id: "3", workspace_id: "ref", kind: "results", headline: "not mine", filed_at: "2026-10-27T09:00:00", url: null },
    ],
  });
  assert.equal(d.sections[0].id, "filings");
  assert.deepEqual(section(d, "filings").items.map((i) => i.title), ["B - annual report filed 2026-10-20", "A - results filed 2026-10-09"]);
  assert.match(section(d, "filings").items[1].detail, /Open on BSE: https:\/\/www\.bseindia\.com\/x/);
  assert.equal(section(d, "filings").items[0].href, "/sentinel/projects/b/import");
});

test("unread reviewer comments are listed with a count; read ones and other people's are not", () => {
  const d = buildDigest({
    ...base, workspaces: [mine("a"), mine("b"), ws("x", { owner_id: "other" })],
    discussion: [{ workspace_id: "a", period_label: "FY26", unread: 2 }, { workspace_id: "b", period_label: "FY26", unread: 0 }, { workspace_id: "x", period_label: "FY26", unread: 5 }],
  });
  assert.deepEqual(section(d, "discussion").items.map((i) => i.title), ["A - 2 new comments on FY26"]);
});

test("an auditor's-report finding on the latest audited year is listed, most serious first; a clean report and other people's companies are not", () => {
  const checks = (o: string, findings: object[]) => JSON.stringify({ o, f: findings });
  const f = (id: string, s: string, t: string, d: string) => ({ id, s, t, d, p: 9 });
  const statements = [
    st("a", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_checks: checks("qualified", [f("qualified", "high", "The auditor has qualified the opinion", "Advances of Rs 120 crore were not provided for.")]) }),
    st("a", { period_label: "FY25", period_end_date: "2025-03-31", annual_report_checks: checks("unmodified", [f("unmodified", "info", "clean", "clean")]) }),
    st("b", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_checks: checks("unmodified", [f("emphasis", "medium", "The auditor draws attention to a matter (emphasis of matter)", "We draw attention to Note 42.")]) }),
    st("c", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_checks: checks("unmodified", [f("unmodified", "info", "clean", "clean")]) }),
    st("x", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_checks: checks("adverse", [f("adverse", "high", "The auditor has given an adverse opinion", "Pervasive.")]) }),
  ];
  const d = buildDigest({ ...base, workspaces: [mine("a"), mine("b"), mine("c"), ws("x", { sector: "technology", owner_id: "other" })], statements, today: "2026-10-28" });
  const items = section(d, "audit").items;
  assert.deepEqual(items.map((i) => i.title), ["A - FY26: the auditor has qualified the opinion", "B - FY26: the auditor draws attention to a matter (emphasis of matter)"]);
  assert.match(items[0].detail, /Advances of Rs 120 crore/);
});

test("covenants: a breached or tight one is listed for the owner with its room and test date; a comfortable one with no test close is not; nobody else's appears", () => {
  const year = st("a", { period_label: "FY26", period_end_date: "2026-03-31", total_debt: 500, cash_and_equivalents: 100, ebitda: 200 });
  const c = (over: Record<string, unknown>) => ({ workspace_id: "a", name: "Term loan", metric: "net_debt_ebitda" as const, comparator: "max" as const, limit_value: 3, ...over });
  const d = buildDigest({
    ...base, workspaces: [mine("a"), mine("b", { owner_id: "someone-else" })], statements: [year, st("b", { total_debt: 900, cash_and_equivalents: 0, ebitda: 100 })],
    covenants: [c({ name: "Comfortable" }), c({ name: "Breached", limit_value: 1.5 }), c({ name: "Tight", limit_value: 2.2 }), c({ name: "Soon", next_test_date: "2026-11-10" }), c({ workspace_id: "b", name: "Not mine", limit_value: 1 })],
  });
  const items = section(d, "covenants").items;
  assert.deepEqual(items.map((i) => i.title), ["A - Breached: covenant breached", "A - Tight: covenant tight", "A - Soon: covenant test coming up"].map((t) => t));
  assert.match(items[0].detail, /33% past the limit/);
  assert.match(items[2].detail, /Next test 2026-11-10 \(13 days\)/);
  assert.equal(items[0].href, "/sentinel/covenants?workspace=a");
});

test("the notes to the accounts: the most serious finding on the latest audited year is listed with its page; info-only, other years and other people's companies are not", () => {
  const notes = (f: object[]) => JSON.stringify({ v: 1, r: {}, f });
  const high = { n: "caro", i: "caro_xi", s: "h", t: "The auditor's CARO answer on fraud is not the clean one", d: "Clause (xi): a report under section 143(12) has been filed.", p: 437 };
  const med = { n: "ageing", i: "ageing_over_1y", s: "m", t: "8.5% of trade receivables is over a year overdue", d: "4,970 of 58,267 crore.", p: 184 };
  const info = { n: "ratios", i: "ratio_x", s: "i", t: "Current ratio moved", d: "x", p: 1 };
  const statements = [
    st("a", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_notes: notes([med, high]) }),
    st("a", { period_label: "FY25", period_end_date: "2025-03-31", annual_report_notes: notes([high]) }),
    st("b", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_notes: notes([med]) }),
    st("c", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_notes: notes([info]) }),
    st("x", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_notes: notes([high]) }),
  ];
  const d = buildDigest({ ...base, workspaces: [mine("a"), mine("b"), mine("c"), ws("x", { sector: "technology", owner_id: "other" })], statements, today: "2026-10-28" });
  const items = section(d, "notes").items;
  assert.deepEqual(items.map((i) => i.title), ["A - FY26: The auditor's CARO answer on fraud is not the clean one", "B - FY26: 8.5% of trade receivables is over a year overdue"]);
  assert.match(items[0].detail, /Auditor's CARO answers, p\.437/);
  assert.match(items[0].detail, /1 more in the notes/);
});

test("with holdings the digest opens with the findings that sit under the biggest positions, and that section is a view, not extra items", () => {
  const notes = JSON.stringify({ v: 1, r: { ageing: 1, ratios: 0, caro: 0, contingent: 0, maturity: 0, related_parties: 0 }, f: [{ n: "ageing", i: "x", s: "h", t: "Receivables over a year old are 40%", d: "as printed", p: 12 }], q: [] });
  const statements = [st("a", { period_label: "FY26", period_end_date: "2026-03-31", annual_report_notes: notes })];
  const workspaces = [mine("a", { market_price: 10, market_price_as_of: "2026-10-28" }), mine("b", { market_price: 10, market_price_as_of: "2026-10-28" })];
  const holdings = [{ workspace_id: "a", quantity: 25, avg_cost: null }, { workspace_id: "b", quantity: 75, avg_cost: null }];
  const without = buildDigest({ ...base, workspaces, statements });
  const d = buildDigest({ ...base, workspaces, statements, holdings });
  assert.equal(d.sections[0].id, "exposures");
  assert.equal(without.sections.some((s) => s.id === "exposures"), false);
  assert.match(section(d, "exposures").items[0].title, /^A - 25\.0% of your book: Receivables over a year old are 40%/);
  assert.equal(section(d, "exposures").items[0].href, "/sentinel/portfolio");
  assert.equal(d.total, without.total); // the same findings, re-ranked: not counted twice
  const none = buildDigest({ ...base, workspaces, statements: [], holdings });
  assert.match(section(none, "exposures").empty, /No holding has a high or medium finding/);
});

test("the alert queue: past due first, then the biggest position, then the nearest date; quiet alerts far from their date wait", () => {
  const al = (id: string, over: Record<string, unknown> = {}) => ({ id, workspace_id: "a", title: id, status: "open", due_at: "2026-11-20T00:00:00Z", severity: "high" as const, indicator_code: null, role: "maker" as const, next: ["propose"], ...over });
  const q = alertQueue([
    al("far-not-mine", { due_at: "2026-12-30T00:00:00Z", next: [], status: "proposed" }),
    al("small", { workspace_id: "b" }),
    al("big", { workspace_id: "a" }),
    al("late", { workspace_id: "b", due_at: "2026-10-20T00:00:00Z", next: [] }),
    al("closed", { status: "closed", due_at: "2026-10-01T00:00:00Z" }),
  ], (id) => (id === "a" ? 0.6 : 0.1), "2026-10-28");
  assert.deepEqual(q.map((x) => x.id), ["late", "big", "small"]);
  assert.equal(q[0].overdue, true);

  const d = buildDigest({ ...base, workspaces: [mine("a")], alerts: [al("Auditor resigned", { indicator_code: "EWS-07", due_at: "2026-10-26T00:00:00Z" })] });
  assert.equal(d.sections[0].id, "alerts");
  assert.deepEqual(section(d, "alerts").items.map((i) => [i.title, i.detail]), [["A - Auditor resigned", "2 days past the due date, EWS-07. Waiting for your proposal."]]);
  assert.equal(buildDigest({ ...base, workspaces: [mine("a")] }).sections.some((s) => s.id === "alerts"), false, "no alert desk, no section");
});

test("a risk event in new filings points to the alert desk, not the import page", () => {
  const d = buildDigest({ ...base, workspaces: [mine("a")], filings: [{ id: "1", workspace_id: "a", kind: "auditor_resigned", headline: "Resignation of Statutory Auditors", filed_at: "2026-10-27T10:00:00", url: null }] });
  assert.equal(section(d, "filings").items[0].title, "A - statutory auditor resigned filed 2026-10-27");
  assert.equal(section(d, "filings").items[0].href, "/sentinel/alerts");
});
