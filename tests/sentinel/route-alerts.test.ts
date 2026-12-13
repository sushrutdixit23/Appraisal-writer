// /api/sentinel/alerts: raise once, two different people sign, a checker sees only the companies they were named on, and the history exports.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { GET, PATCH, POST } from "../../app/api/sentinel/alerts/route";
import { DELETE as UNCHECK, POST as CHECKER } from "../../app/api/sentinel/alerts/checkers/route";
import { GET as EXPORT } from "../../app/api/sentinel/alerts/export/route";
import { GET as INDICATORS, PUT as SET_INDICATORS } from "../../app/api/sentinel/alerts/indicators/route";
import { serialiseNotes } from "../../app/sentinel/lib/autofill/notes";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import { FakeBackend, useBackend } from "./fake-backend";
import { st } from "./helpers";

const OWNER = randomUUID(), CHECK = randomUUID(), OTHER = randomUUID();
const backend = new FakeBackend();
let mine = "", theirs = "";
before(async () => {
  await backend.start(); useBackend(backend);
  backend.addUser("tok-owner", OWNER, "owner@bank.example");
  backend.addUser("tok-check", CHECK, "Checker@Bank.example");
  backend.addUser("tok-other", OTHER, "other@bank.example");
});
after(() => backend.stop());
const notes = serialiseNotes({ read: { ageing: 0, ratios: 0, caro: 0, contingent: 1, maturity: 0, related_parties: 0 }, ratios: [], caro_clauses: [], findings: [{ note: "contingent", id: "contingent_large", severity: "high", title: "Contingent claims are 140 percent of net worth", page: 262, detail: "not acknowledged as debts" }] } as never);
beforeEach(() => {
  resetRateLimits();
  backend.tables = {};
  backend.unique.sentinel_alerts = ["workspace_id", "alert_key"];
  backend.unique.sentinel_workspace_checkers = ["workspace_id", "checker_email"];
  mine = randomUUID(); theirs = randomUUID();
  const base = { sector: "technology", industry: null, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated", is_public_reference: false };
  backend.tables.sentinel_workspaces = [{ id: mine, owner_id: OWNER, company_name: "Alpha Ltd", ...base }, { id: theirs, owner_id: OTHER, company_name: "Other Ltd", ...base }];
  backend.tables.sentinel_statements = [{ id: randomUUID(), ...st(mine, { period_label: "FY26", period_end_date: "2026-03-31", basis: "consolidated", annual_report_notes: notes }) }];
  backend.tables.sentinel_alerts = [];
  backend.tables.sentinel_alert_events = [];
  backend.tables.sentinel_workspace_checkers = [];
  backend.tables.sentinel_ews_indicators = [];
});

const URL0 = "http://localhost/api/sentinel/alerts";
const req = (token: string | null, method: string, body?: unknown, url = URL0) =>
  new Request(url, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
type Listed = { alerts: { id: string; status: string; check_id: string; role: string; next: string[]; indicator_code: string | null; clock: { label: string } | null }[]; companies: { id: string; role: string }[] };
const list = async (token: string) => (await GET(req(token, "GET"))).json() as Promise<Listed>;

test("raising from the annual report is idempotent, and only the owner can raise", async () => {
  const first = await POST(req("tok-owner", "POST", { workspace_id: mine, action: "raise" }));
  const body = await first.json();
  assert.equal(first.status, 201, JSON.stringify(body));
  assert.ok(body.raised >= 1);
  const again = await (await POST(req("tok-owner", "POST", { workspace_id: mine, action: "raise" }))).json();
  assert.equal(again.raised, 0);
  assert.equal(again.already, body.raised);
  assert.equal((await POST(req("tok-other", "POST", { workspace_id: mine, action: "raise" }))).status, 404);
  const rows = (await list("tok-owner")).alerts;
  assert.ok(rows.some((r) => r.check_id === "contingent:contingent_large"));
  assert.ok(rows.every((r) => r.status === "open" && r.role === "maker" && r.next[0] === "propose" && r.clock));
});

test("the lender's indicator list maps new alerts and its turnaround sets the clock", async () => {
  const bad = await SET_INDICATORS(req("tok-owner", "PUT", { csv: "code,label,checks,tat_days\n,x,manual:*,10" }, `${URL0}/indicators`));
  assert.equal(bad.status, 400);
  assert.equal((await SET_INDICATORS(req("tok-owner", "PUT", { csv: "code,label,checks,tat_days\nEWS-21,Analyst flag,manual:*,10" }, `${URL0}/indicators`))).status, 200);
  assert.equal(((await (await INDICATORS(req("tok-owner", "GET", undefined, `${URL0}/indicators`))).json()).indicators as unknown[]).length, 1);
  assert.equal((await POST(req("tok-owner", "POST", { workspace_id: mine, action: "manual", title: "Promoter pledge rose to 60 percent" }))).status, 201);
  const a = (await list("tok-owner")).alerts.find((r) => r.check_id === "manual:other")!;
  assert.equal(a.indicator_code, "EWS-21");
  assert.match(a.clock!.label, /^(9|10) days left$/);
});

test("two sign-offs: the owner proposes, the named checker agrees; nobody else sees or acts", async () => {
  await POST(req("tok-owner", "POST", { workspace_id: mine, action: "manual", title: "Promoter pledge rose to 60 percent" }));
  const id = (await list("tok-owner")).alerts[0].id;
  const patch = (token: string, body: Record<string, unknown>) => PATCH(req(token, "PATCH", { alert_id: id, ...body }));

  assert.equal((await patch("tok-owner", { action: "propose", outcome: "monitor", note: "" })).status, 400);
  assert.equal((await patch("tok-owner", { action: "propose", outcome: "monitor", note: "Pledge is for a group loan; watch quarterly" })).status, 200);
  assert.equal((await patch("tok-owner", { action: "approve", note: "self approve" })).status, 403);
  assert.equal((await patch("tok-check", { action: "approve", note: "agreed" })).status, 404, "not named yet, so the alert does not exist for them");
  assert.equal((await list("tok-check")).alerts.length, 0);

  assert.equal((await CHECKER(req("tok-owner", "POST", { workspace_id: mine, email: "owner@bank.example" }, `${URL0}/checkers`))).status, 400, "the owner cannot name themself");
  assert.equal((await CHECKER(req("tok-other", "POST", { workspace_id: mine, email: "checker@bank.example" }, `${URL0}/checkers`))).status, 404);
  assert.equal((await CHECKER(req("tok-owner", "POST", { workspace_id: mine, email: "checker@bank.example" }, `${URL0}/checkers`))).status, 201);

  const seen = await list("tok-check");
  assert.deepEqual(seen.companies.map((c) => [c.id, c.role]), [[mine, "checker"]]);
  assert.deepEqual(seen.alerts[0].next, ["approve", "send_back"]);
  assert.equal((await patch("tok-check", { action: "propose", outcome: "escalate", note: "mine now" })).status, 403);
  assert.equal((await patch("tok-other", { action: "approve", note: "drive-by" })).status, 404);

  assert.equal((await patch("tok-check", { action: "send_back", note: "Attach the pledge filing" })).status, 200);
  assert.equal((await list("tok-owner")).alerts[0].status, "open");
  assert.equal((await patch("tok-owner", { action: "propose", outcome: "monitor", note: "Filing attached: pledge for group loan" })).status, 200);
  assert.equal((await patch("tok-check", { action: "approve", note: "Agreed, monitor" })).status, 200);
  assert.equal((await list("tok-owner")).alerts[0].status, "closed");
  assert.equal((await patch("tok-check", { action: "send_back", note: "reopen" })).status, 409);

  const csv = await EXPORT(req("tok-owner", "GET", undefined, `${URL0}/export?workspace_id=${mine}`));
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-type") ?? "", /text\/csv/);
});

test("a revoked checker loses the alerts at once", async () => {
  await POST(req("tok-owner", "POST", { workspace_id: mine, action: "manual", title: "Rating downgraded two notches" }));
  await CHECKER(req("tok-owner", "POST", { workspace_id: mine, email: "checker@bank.example" }, `${URL0}/checkers`));
  assert.equal((await list("tok-check")).alerts.length, 1);
  assert.equal((await UNCHECK(req("tok-owner", "DELETE", undefined, `${URL0}/checkers?workspace_id=${mine}&email=checker@bank.example`))).status, 200);
  assert.equal((await list("tok-check")).alerts.length, 0);
  assert.equal((await GET(req(null, "GET"))).status, 401);
});
