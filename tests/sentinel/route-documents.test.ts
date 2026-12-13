// /api/sentinel/documents: read a file to a preview (nothing saved), save only what a person confirms, list, read facts, delete; another person's company is not found.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DELETE, GET, POST } from "../../app/api/sentinel/documents/route";
import { DOC_TYPES } from "../../app/sentinel/lib/docs/registry";
import type { DocType } from "../../app/sentinel/lib/docs/types";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import { FakeBackend, useBackend } from "./fake-backend";

const A = randomUUID(), B = randomUUID();
const backend = new FakeBackend();
let mine = "", theirs = "";

// A tiny report type, registered only for this test: a CSV of month,sales.
const testType: DocType = {
  id: "test_monthly_csv",
  label: "Test monthly sales CSV",
  version: 1,
  accepts: ["csv"],
  sniff: (f) => (f.rows?.[0]?.[0] === "month" ? 0.9 : 0),
  read: (f) => {
    const facts = (f.rows ?? []).slice(1).filter((r) => r[0]).map((r, i) => ({
      period_start: `${r[0]}-01`, period_end: `${r[0]}-28`, grain: "month" as const, metric: "sales", dimension_type: "total" as const, dimension_key: "",
      value: r[1] === "" ? null : Number(r[1]), unit: "INR", source_ref: `row ${i + 2}`, confidence: "high" as const,
    }));
    return { doc_type: "test_monthly_csv", reader_version: 1, period_start: facts[0]?.period_start ?? null, period_end: facts[facts.length - 1]?.period_end ?? null, facts, findings: [{ id: "t.gap", state: "finding", severity: "medium", title: "A month is blank", detail: "Nov has no figure", source_ref: "row 3" }], coverage: { periods: facts.map((x) => x.period_start.slice(0, 7)), not_read: [] }, notes: [], summary: { rows: facts.length } };
  },
  checks: [],
  exportMap: [{ table: "FactMonthly", metrics: ["sales"] }],
};

before(async () => { await backend.start(); useBackend(backend); backend.addUser("tok-a", A); backend.addUser("tok-b", B); DOC_TYPES.push(testType); });
after(() => { backend.stop(); DOC_TYPES.splice(DOC_TYPES.indexOf(testType), 1); });
beforeEach(() => {
  resetRateLimits();
  backend.tables = {};
  mine = randomUUID(); theirs = randomUUID();
  const base = { sector: "retail", industry: null, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated", is_public_reference: false };
  backend.tables.sentinel_workspaces = [{ id: mine, owner_id: A, company_name: "Mine", ...base }, { id: theirs, owner_id: B, company_name: "Theirs", ...base }];
  backend.tables.sentinel_documents = [];
  backend.tables.sentinel_period_facts = [];
});

const URL0 = "http://localhost/api/sentinel/documents";
const auth = (t: string | null): Record<string, string> => (t ? { authorization: `Bearer ${t}` } : {});
const upload = (token: string | null, workspace: string, content: string, name = "sales.csv", docType?: string) => {
  const form = new FormData();
  form.set("workspace_id", workspace);
  form.set("file", new File([content], name, { type: "text/csv" }));
  if (docType) form.set("doc_type", docType);
  return POST(new Request(URL0, { method: "POST", headers: auth(token), body: form }));
};
const json = (token: string | null, method: string, body?: unknown, url = URL0) => new Request(url, { method, headers: { "content-type": "application/json", ...auth(token) }, body: body === undefined ? undefined : JSON.stringify(body) });
const CSV = "month,sales\n2026-10,500\n2026-11,\n";

test("a preview reads the file and saves nothing; a blank month stays blank", async () => {
  const res = await upload("tok-a", mine, CSV);
  assert.equal(res.status, 200);
  const p = await res.json();
  assert.equal(p.status, "preview");
  assert.equal(p.doc_type, "test_monthly_csv");
  assert.equal(p.facts.length, 2);
  assert.equal(p.facts[1].value, null);
  assert.match(p.sha256, /^[0-9a-f]{64}$/);
  assert.equal(backend.tables.sentinel_documents.length, 0);
  assert.equal(backend.tables.sentinel_period_facts.length, 0);
});

test("saving a confirmed preview stores the document and its facts; the same file twice is refused", async () => {
  const p = await (await upload("tok-a", mine, CSV)).json();
  const res = await POST(json("tok-a", "POST", { workspace_id: mine, save: p }));
  assert.equal(res.status, 201);
  const { document_id } = await res.json();
  assert.equal(backend.tables.sentinel_documents.length, 1);
  assert.equal(backend.tables.sentinel_period_facts.length, 2);
  assert.equal(backend.tables.sentinel_documents[0].read_summary.findings[0].id, "t.gap");
  assert.equal((await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).status, 409);
  const list = await (await GET(json("tok-a", "GET", undefined, `${URL0}?workspace_id=${mine}`))).json();
  assert.equal(list.documents.length, 1);
  assert.ok(list.types.some((t: { id: string }) => t.id === "annual_report"));
  const one = await (await GET(json("tok-a", "GET", undefined, `${URL0}?workspace_id=${mine}&document_id=${document_id}`))).json();
  assert.equal(one.facts.length, 2);
});

test("a fact with no source or a bad date is refused on save", async () => {
  const p = await (await upload("tok-a", mine, CSV)).json();
  p.facts[0].source_ref = "";
  assert.equal((await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).status, 400);
  p.facts[0].source_ref = "row 2"; p.facts[0].period_end = "Oct";
  assert.equal((await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).status, 400);
  assert.equal(backend.tables.sentinel_documents.length, 0);
});

test("another person's company is not found, and signing in is required", async () => {
  assert.equal((await upload("tok-b", mine, CSV)).status, 404);
  assert.equal((await upload(null, mine, CSV)).status, 401);
  const p = await (await upload("tok-a", mine, CSV)).json();
  assert.equal((await POST(json("tok-b", "POST", { workspace_id: mine, save: p }))).status, 404);
  const saved = await (await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).json();
  assert.equal((await GET(json("tok-b", "GET", undefined, `${URL0}?workspace_id=${mine}&document_id=${saved.document_id}`))).status, 404);
  assert.equal((await DELETE(json("tok-b", "DELETE", undefined, `${URL0}?workspace_id=${mine}&document_id=${saved.document_id}`))).status, 404);
  assert.equal(backend.tables.sentinel_documents.length, 1);
});

test("removing a document removes its facts", async () => {
  const p = await (await upload("tok-a", mine, CSV)).json();
  const saved = await (await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).json();
  assert.equal((await DELETE(json("tok-a", "DELETE", undefined, `${URL0}?workspace_id=${mine}&document_id=${saved.document_id}`))).status, 200);
  assert.equal(backend.tables.sentinel_documents.length, 0);
  assert.equal(backend.tables.sentinel_period_facts.length, 0);
});

test("an unrecognised file asks for its type; an annual report is sent to Import files; a forced type must accept the file", async () => {
  const u = await upload("tok-a", mine, "a,b\n1,2\n");
  assert.equal(u.status, 422);
  assert.equal((await u.json()).status, "unknown");
  assert.equal((await upload("tok-a", mine, "a,b\n1,2\n", "x.csv", "annual_report")).status, 400);
  assert.equal((await upload("tok-a", mine, CSV, "x.csv", "no_such_type")).status, 400);
  const saved = await POST(json("tok-a", "POST", { workspace_id: mine, save: { doc_type: "annual_report", sha256: "0".repeat(64), file_name: "ar.pdf", facts: [] } }));
  assert.equal(saved.status, 409);
});

test("before the migration is run, the list is empty and saving says what to run", async () => {
  const missing = { code: "PGRST205", message: "Could not find the table 'public.sentinel_documents' in the schema cache" };
  backend.failNext = { table: "sentinel_documents", method: "GET", status: 404, body: missing };
  const list = await (await GET(json("tok-a", "GET", undefined, `${URL0}?workspace_id=${mine}`))).json();
  assert.equal(list.set_up, false);
  const p = await (await upload("tok-a", mine, CSV)).json();
  backend.failNext = { table: "sentinel_documents", method: "GET", status: 404, body: missing };
  const res = await POST(json("tok-a", "POST", { workspace_id: mine, save: p }));
  assert.equal(res.status, 501);
  assert.match((await res.json()).error, /20261118000000_sentinel_documents\.sql/);
});

test("a GSTR-3B JSON reads, saves with one fact per GSTIN and month, and a 3B with no header is refused with a reason", async () => {
  const { GSTIN_MH, json3b } = await import("./fixtures/gst/make");
  const body = JSON.stringify(json3b(GSTIN_MH, 2026, 3, 1_000_000, { late: 50 }));
  const form = new FormData();
  form.set("workspace_id", mine);
  form.set("file", new File([body], "3b.json", { type: "application/json" }));
  const res = await POST(new Request(URL0, { method: "POST", headers: auth("tok-a"), body: form }));
  assert.equal(res.status, 200);
  const p = await res.json();
  assert.equal(p.doc_type, "gstr3b");
  assert.equal(p.summary.gstin, GSTIN_MH);
  const saved = await POST(json("tok-a", "POST", { workspace_id: mine, save: p }));
  assert.equal(saved.status, 201);
  const turnover = backend.tables.sentinel_period_facts.filter((f) => f.metric === "gst_turnover");
  assert.equal(turnover.length, 1);
  assert.equal(turnover[0].dimension_key, GSTIN_MH);
  const bad = new FormData();
  bad.set("workspace_id", mine);
  bad.set("file", new File([JSON.stringify({ gstin: GSTIN_MH, ret_period: "132026", sup_details: {} })], "bad.json", { type: "application/json" }));
  bad.set("doc_type", "gstr3b");
  const r = await POST(new Request(URL0, { method: "POST", headers: auth("tok-a"), body: bad }));
  assert.equal(r.status, 422);
  assert.match((await r.json()).error, /GSTIN, year or month/);
});

test("a stock statement in Excel reads to a preview in rupees and saves", async () => {
  const { oneMonthRows, toXlsx } = await import("./fixtures/stock/make");
  const form = new FormData();
  form.set("workspace_id", mine);
  form.set("file", new File([new Uint8Array(await toXlsx(oneMonthRows()))], "stock.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const res = await POST(new Request(URL0, { method: "POST", headers: auth("tok-a"), body: form }));
  assert.equal(res.status, 200);
  const p = await res.json();
  assert.equal(p.doc_type, "stock_statement");
  assert.equal(p.facts.find((f: { metric: string }) => f.metric === "stock_total").value, 35_050_000);
  assert.equal((await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).status, 201);
  assert.ok(backend.tables.sentinel_period_facts.some((f) => f.metric === "dp_outstanding" && Number(f.value) === 25_000_000));
});

test("a bank statement export reads to a preview by account and saves", async () => {
  const { splitLayout, txns, toXlsx } = await import("./fixtures/bank/make");
  const form = new FormData();
  form.set("workspace_id", mine);
  form.set("file", new File([new Uint8Array(await toXlsx(splitLayout(txns())))], "statement.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const res = await POST(new Request(URL0, { method: "POST", headers: auth("tok-a"), body: form }));
  assert.equal(res.status, 200);
  const p = await res.json();
  assert.equal(p.doc_type, "bank_statement");
  assert.equal((await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).status, 201);
  assert.ok(backend.tables.sentinel_period_facts.some((f) => f.dimension_type === "account" && f.metric === "bank_credits_customers"));
});

test("a GSTR-1 JSON reads to a preview and saves its buyer and state splits", async () => {
  const { json1 } = await import("./fixtures/gst/make1");
  const { GSTIN_MH } = await import("./fixtures/gst/make");
  const form = new FormData();
  form.set("workspace_id", mine);
  form.set("file", new File([JSON.stringify(json1(GSTIN_MH, 2026, 10))], "GSTR1_102026.json", { type: "application/json" }));
  const res = await POST(new Request(URL0, { method: "POST", headers: auth("tok-a"), body: form }));
  assert.equal(res.status, 200);
  const p = await res.json();
  assert.equal(p.doc_type, "gstr1");
  assert.equal((await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).status, 201);
  assert.ok(backend.tables.sentinel_period_facts.some((f) => f.dimension_type === "counterparty" && f.metric === "gstr1_buyer_taxable"));
});

test("a store MIS in Excel reads to a preview by store and saves", async () => {
  const { longRows, toXlsx } = await import("./fixtures/stores/make");
  const form = new FormData();
  form.set("workspace_id", mine);
  form.set("file", new File([new Uint8Array(await toXlsx(longRows()))], "store_mis.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const res = await POST(new Request(URL0, { method: "POST", headers: auth("tok-a"), body: form }));
  assert.equal(res.status, 200);
  const p = await res.json();
  assert.equal(p.doc_type, "store_mis");
  assert.equal((await POST(json("tok-a", "POST", { workspace_id: mine, save: p }))).status, 201);
  assert.ok(backend.tables.sentinel_period_facts.some((f) => f.dimension_type === "store" && f.metric === "store_sales"));
});
