// /api/sentinel/export/memo: who can download the memo, that it is built from the caller's own company, and the refusals.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { POST } from "../../app/api/sentinel/export/memo/route";
import { serialiseNotes, type AnnualNotes } from "../../app/sentinel/lib/autofill/notes";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import { FakeBackend, useBackend } from "./fake-backend";
import { st } from "./helpers";

const A = randomUUID(), B = randomUUID();
const backend = new FakeBackend();
let mine = "", theirs = "", bare = "";
before(async () => { await backend.start(); useBackend(backend); backend.addUser("tok-a", A); backend.addUser("tok-b", B); });
after(() => backend.stop());

const notes = serialiseNotes({ read: { ageing: 0, ratios: 0, caro: 0, contingent: 1, maturity: 0, related_parties: 0, disclosures: 0 }, ratios: [], caro_clauses: [], findings: [{ note: "contingent", id: "contingent", severity: "medium", title: "Contingent liability - claims: 1,944 crore", page: 262, detail: "Claims against the Company, not acknowledged as debts" }] } as AnnualNotes);

beforeEach(() => {
  resetRateLimits();
  backend.tables = {};
  mine = randomUUID(); theirs = randomUUID(); bare = randomUUID();
  const base = { sector: "technology", industry: null, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated", is_public_reference: false };
  backend.tables.sentinel_workspaces = [
    { id: mine, owner_id: A, company_name: "Acme Systems", ...base },
    { id: theirs, owner_id: B, company_name: "Theirs", ...base },
    { id: bare, owner_id: A, company_name: "No Years", ...base },
  ];
  backend.tables.sentinel_statements = [
    { id: randomUUID(), ...st(mine, { period_label: "FY26", period_end_date: "2026-03-31", basis: "consolidated", annual_report_notes: notes }) },
    { id: randomUUID(), ...st(theirs, { period_label: "FY26", period_end_date: "2026-03-31", basis: "consolidated", annual_report_notes: notes.replace("1,944", "7,777") }) },
  ];
});

const call = (token: string | null, body: unknown) => POST(new Request("http://localhost/api/sentinel/export/memo", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));
const xmlOf = async (res: Response) => (await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()))).file("word/document.xml")!.async("string");

test("the owner downloads a Word memo named for the company, with the finding's page and printed words", async () => {
  const res = await call("tok-a", { workspace_id: mine });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /wordprocessingml\.document/);
  assert.match(res.headers.get("content-disposition") ?? "", /filename="Acme_Systems_forensic_memo\.docx"/);
  const xml = await xmlOf(res);
  assert.ok(xml.includes("Acme Systems: forensic memo, FY26") && xml.includes("1,944 crore") && xml.includes("262") && xml.includes("not acknowledged as debts"));
});

test("another person's company is refused as not found, and none of its figures appear", async () => {
  assert.equal((await call("tok-a", { workspace_id: theirs })).status, 404);
  const own = await xmlOf(await call("tok-a", { workspace_id: mine }));
  assert.ok(!own.includes("7,777"));
});

test("no token: 401; a company with no annual statement: 404; a bad id: 404", async () => {
  assert.equal((await call(null, { workspace_id: mine })).status, 401);
  assert.equal((await call("tok-a", { workspace_id: bare })).status, 404);
  assert.equal((await call("tok-a", { workspace_id: "nope" })).status, 404);
});

test("a lender policy in the request puts Policy breaches in the memo; a malformed one is refused with reasons, not ignored", async () => {
  const policy = { name: "Bank X", rules: [{ id: "cr", label: "Current ratio at least 1.33", type: "ratio", metric: "current_ratio", limit: 1.33 }] };
  const ok = await call("tok-a", { workspace_id: mine, policy });
  assert.equal(ok.status, 200);
  const xml = await xmlOf(ok);
  assert.ok(xml.includes("Policy breaches: Bank X") && xml.includes("How this memo was made"));
  const bad = await call("tok-a", { workspace_id: mine, policy: { rules: [{ type: "ratio", metric: "roe", limit: 1 }] } });
  assert.equal(bad.status, 400);
  assert.match(JSON.stringify(await bad.json()), /lender policy was not used/);
});
