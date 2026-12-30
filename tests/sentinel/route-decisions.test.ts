// /api/sentinel/decisions: keep / dismiss on a finding is private to the person who made it, a dismissal needs a reason, and the memo shows dismissals.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { DELETE, GET, PATCH, POST } from "../../app/api/sentinel/decisions/route";
import { POST as MEMO } from "../../app/api/sentinel/export/memo/route";
import { serialiseNotes } from "../../app/sentinel/lib/autofill/notes";
import { decisionKey } from "../../app/sentinel/lib/findingDecisions";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import { FakeBackend, useBackend } from "./fake-backend";
import { st } from "./helpers";

const A = randomUUID(), B = randomUUID();
const backend = new FakeBackend();
let mine = "", theirs = "";
before(async () => { await backend.start(); useBackend(backend); backend.addUser("tok-a", A); backend.addUser("tok-b", B); });
after(() => backend.stop());
const TITLE = "Contingent liability - claims: 1,944 crore";
const notes = serialiseNotes({ read: { ageing: 0, ratios: 0, caro: 0, contingent: 1, maturity: 0, related_parties: 0 }, ratios: [], caro_clauses: [], findings: [{ note: "contingent", id: "contingent", severity: "medium", title: TITLE, page: 262, detail: "not acknowledged as debts" }] } as never);
beforeEach(() => {
  resetRateLimits();
  backend.tables = {};
  mine = randomUUID(); theirs = randomUUID();
  const base = { sector: "technology", industry: null, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated", is_public_reference: false };
  backend.tables.sentinel_workspaces = [{ id: mine, owner_id: A, company_name: "Mine", ...base }, { id: theirs, owner_id: B, company_name: "Theirs", ...base }];
  backend.tables.sentinel_statements = [{ id: randomUUID(), ...st(mine, { period_label: "FY26", period_end_date: "2026-03-31", basis: "consolidated", annual_report_notes: notes }) }];
});

const req = (token: string | null, method: string, body?: unknown, url = "http://localhost/api/sentinel/decisions") =>
  new Request(url, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
const KEY = decisionKey({ source: "notes", page: 262, title: TITLE });
const put = (token: string | null, workspace: string, over: Record<string, unknown> = {}) => POST(req(token, "POST", { workspace_id: workspace, finding_key: KEY, title: TITLE, decision: "dismiss", reason: "Management explained: tax matter under appeal", ...over }));
const list = async (token: string, workspace: string) => (await GET(req(token, "GET", undefined, `http://localhost/api/sentinel/decisions?workspace_id=${workspace}`))).json() as Promise<{ decisions: { finding_key: string; decision: string; reason: string | null }[] }>;

test("a dismissal needs a reason; a keep does not; one decision per finding, replaced on a second save", async () => {
  assert.equal((await put("tok-a", mine, { reason: "" })).status, 400);
  assert.equal((await put("tok-a", mine, { decision: "maybe" })).status, 400);
  assert.equal((await put("tok-a", mine)).status, 201);
  assert.equal((await put("tok-a", mine, { decision: "keep", reason: undefined })).status, 200);
  const rows = (await list("tok-a", mine)).decisions;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].decision, "keep");
});

test("decisions are private: another person's company is not found and their own list is empty", async () => {
  await put("tok-a", mine);
  assert.equal((await put("tok-b", mine)).status, 404);
  assert.equal((await GET(req("tok-b", "GET", undefined, `http://localhost/api/sentinel/decisions?workspace_id=${mine}`))).status, 404);
  assert.equal((await put(null, mine)).status, 401);
  assert.equal((await DELETE(req("tok-b", "DELETE", undefined, `http://localhost/api/sentinel/decisions?workspace_id=${mine}&finding_key=${encodeURIComponent(KEY)}`))).status, 404);
  assert.equal((await list("tok-a", mine)).decisions.length, 1);
});

test("clearing a decision removes it", async () => {
  await put("tok-a", mine);
  assert.equal((await DELETE(req("tok-a", "DELETE", undefined, `http://localhost/api/sentinel/decisions?workspace_id=${mine}&finding_key=${encodeURIComponent(KEY)}`))).status, 200);
  assert.equal((await list("tok-a", mine)).decisions.length, 0);
});

const memoXml = async () => {
  const res = await MEMO(req("tok-a", "POST", { workspace_id: mine }, "http://localhost/api/sentinel/export/memo"));
  assert.equal(res.status, 200);
  return (await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()))).file("word/document.xml")!.async("string");
};
const C = randomUUID();
const nameChecker = () => { backend.addUser("tok-c", C); backend.tables.sentinel_workspace_checkers = [{ id: randomUUID(), workspace_id: mine, checker_id: C, revoked_at: null }]; };
const review = (token: string, action: string, note = "") => PATCH(req(token, "PATCH", { workspace_id: mine, finding_key: KEY, action, note }));

test("a dismissal waits for a second person: until a checker agrees, the memo lists it as proposed, not dismissed", async () => {
  await put("tok-a", mine);
  assert.equal((await list("tok-a", mine)).decisions[0].decision, "dismiss");
  assert.equal(((await list("tok-a", mine)).decisions[0] as { review_status?: string }).review_status, "proposed");
  let xml = await memoXml();
  assert.ok(xml.includes("Dismissals waiting for a checker") && xml.includes("tax matter under appeal") && xml.includes("1,944 crore"));
  assert.ok(!xml.includes("Dismissed by the analyst"));
  nameChecker();
  // The checker sees it waiting, agrees, and only then does the memo count it as dismissed.
  const waiting = await (await GET(req("tok-c", "GET", undefined, "http://localhost/api/sentinel/decisions?review=1"))).json() as { waiting: { title: string; company_name: string }[] };
  assert.deepEqual(waiting.waiting.map((w) => [w.title, w.company_name]), [[TITLE, "Mine"]]);
  assert.equal((await review("tok-c", "agree", "Read the appeal order")).status, 200);
  xml = await memoXml();
  assert.ok(xml.includes("Dismissed by the analyst") && xml.includes("Read the appeal order") && xml.includes("it does not remove the finding"));
  assert.equal(((await (await GET(req("tok-c", "GET", undefined, "http://localhost/api/sentinel/decisions?review=1"))).json()) as { waiting: unknown[] }).waiting.length, 0);
});

test("only a named checker can agree or send back, never the owner who dismissed it, and a send-back needs a note", async () => {
  await put("tok-a", mine);
  assert.equal((await review("tok-a", "agree")).status, 403, "the owner cannot check their own dismissal");
  assert.equal((await review("tok-b", "agree")).status, 404, "someone with no role on the company does not see it");
  nameChecker();
  assert.equal((await review("tok-c", "send_back")).status, 400);
  assert.equal((await review("tok-c", "send_back", "Ask for the appeal order first")).status, 200);
  assert.equal((await review("tok-c", "agree")).status, 409, "a sent-back dismissal is not waiting any more");
  const xml = await memoXml();
  assert.ok(xml.includes("Dismissals waiting for a checker") && xml.includes("Ask for the appeal order first"));
  // The owner proposes again with a new reason, and it waits for the checker again.
  await put("tok-a", mine, { reason: "Appeal order attached to the file" });
  assert.equal(((await list("tok-a", mine)).decisions[0] as { review_status?: string }).review_status, "proposed");
});
