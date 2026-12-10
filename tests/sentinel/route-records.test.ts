// /api/sentinel/records: every save the browser used to make itself (company settings, delete, new project, investigations,
// recommendations, review cycles) now goes through one route that checks who is calling and that the company is theirs.

import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { POST } from "../../app/api/sentinel/records/route";
import { FakeBackend, useBackend } from "./fake-backend";

const A = randomUUID();
const B = randomUUID();
const backend = new FakeBackend();
let wsA = "", wsB = "", wsRef = "", invA = "", invB = "", recA = "", cycleA = "", cycleB = "";

before(async () => {
  await backend.start();
  useBackend(backend);
  backend.addUser("tok-a", A);
  backend.addUser("tok-b", B);
});
after(() => backend.stop());

beforeEach(() => {
  backend.tables = {};
  backend.failNext = null;
  wsA = randomUUID(); wsB = randomUUID(); wsRef = randomUUID();
  invA = randomUUID(); invB = randomUUID(); recA = randomUUID(); cycleA = randomUUID(); cycleB = randomUUID();
  const base = { sector: "tyre", industry: null, fiscal_year_start_month: 4, currency: "INR", currency_unit: "INR_CRORE", comparison_basis: "consolidated" };
  backend.tables.sentinel_workspaces = [
    { id: wsA, owner_id: A, company_name: "Alpha", is_public_reference: false, ...base },
    { id: wsB, owner_id: B, company_name: "Bravo", is_public_reference: false, ...base },
    { id: wsRef, owner_id: null, company_name: "Reference Co", is_public_reference: true, ...base },
  ];
  backend.tables.sentinel_investigations = [
    { id: invA, workspace_id: wsA, period_label: "FY26", status: "pending", ai_narrative: "Draft text", final_narrative: null },
    { id: invB, workspace_id: wsB, period_label: "FY26", status: "pending", ai_narrative: "B draft", final_narrative: null },
  ];
  backend.tables.sentinel_recommendations = [{ id: recA, workspace_id: wsA, status: "pending" }];
  backend.tables.sentinel_review_cycles = [
    { id: cycleA, workspace_id: wsA, label: "A", period_type: "annual", status: "draft", closed_at: null },
    { id: cycleB, workspace_id: wsB, label: "B", period_type: "annual", status: "draft", closed_at: null },
  ];
  backend.tables.sentinel_statements = [{ id: randomUUID(), workspace_id: wsA, period_label: "FY26" }];
});

async function call(body: unknown, token: string | null = "tok-a") {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await POST(new Request("http://localhost/api/sentinel/records", { method: "POST", headers, body: JSON.stringify(body) }));
  return { status: res.status, json: (await res.json()) as any };
}
const ws = (id: string) => backend.rowsOf("sentinel_workspaces").find((w) => w.id === id);
const inv = (id: string) => backend.rowsOf("sentinel_investigations").find((r) => r.id === id);
const cycle = (id: string) => backend.rowsOf("sentinel_review_cycles").find((r) => r.id === id);

test("no token, an unknown token or an unknown operation is refused", async () => {
  assert.equal((await call({ op: "workspace.update", workspace_id: wsA, patch: { company_name: "X" } }, null)).status, 401);
  assert.equal((await call({ op: "workspace.update", workspace_id: wsA, patch: { company_name: "X" } }, "nope")).status, 401);
  assert.equal((await call({ op: "something.else" })).status, 400);
  assert.equal(ws(wsA)?.company_name, "Alpha");
});

test("workspace.create makes a company owned by the caller, in the unit they named", async () => {
  const res = await call({ op: "workspace.create", company_name: " New Co ", sector: "tyre", currency_unit: "lakh", fiscal_year_start_month: 4, comparison_basis: "standalone" });
  assert.equal(res.status, 200);
  assert.equal(res.json.workspace.company_name, "New Co");
  assert.equal(res.json.workspace.owner_id, A);
  assert.equal(res.json.workspace.is_public_reference, false);
  assert.equal(res.json.workspace.currency_unit, "INR_LAKH");
});

test("workspace.create checks the details, and a caller cannot make a company for someone else or a reference company", async () => {
  assert.equal((await call({ op: "workspace.create", sector: "tyre" })).status, 400);
  assert.equal((await call({ op: "workspace.create", company_name: "X", sector: "no-such-sector" })).status, 400);
  assert.equal((await call({ op: "workspace.create", company_name: "X", sector: "tyre", fiscal_year_start_month: 13 })).status, 400);
  assert.equal((await call({ op: "workspace.create", company_name: "X", sector: "tyre", currency_unit: "dollars" })).status, 400);
  const res = await call({ op: "workspace.create", company_name: "Mine", sector: "tyre", owner_id: B, is_public_reference: true });
  assert.equal(res.json.workspace.owner_id, A);
  assert.equal(res.json.workspace.is_public_reference, false);
});

test("workspace.update changes only named, valid fields on the owner's own company", async () => {
  const ok = await call({ op: "workspace.update", workspace_id: wsA, patch: { company_name: "Alpha Ltd", market_price: 250.5, ticker: "ALPHA", bse_code: "500001", owner_id: B, is_public_reference: true } });
  assert.equal(ok.status, 200);
  assert.equal(ws(wsA)?.company_name, "Alpha Ltd");
  assert.equal(ws(wsA)?.market_price, 250.5);
  assert.equal(ws(wsA)?.owner_id, A, "an injected owner_id is ignored");
  assert.equal(ws(wsA)?.is_public_reference, false, "an injected flag is ignored");
  assert.equal((await call({ op: "workspace.update", workspace_id: wsA, patch: { company_name: "  " } })).status, 400);
  assert.equal((await call({ op: "workspace.update", workspace_id: wsA, patch: { ticker: "has space" } })).status, 400);
  assert.equal((await call({ op: "workspace.update", workspace_id: wsA, patch: { market_price: -1 } })).status, 400);
  assert.equal((await call({ op: "workspace.update", workspace_id: wsA, patch: { fiscal_year_start_month: 0 } })).status, 400);
  assert.equal((await call({ op: "workspace.update", workspace_id: wsA, patch: { nothing: 1 } })).status, 400);
});

test("workspace.update and delete answer 404 for someone else's company and 403 for a reference company", async () => {
  assert.equal((await call({ op: "workspace.update", workspace_id: wsB, patch: { company_name: "Hijack" } })).status, 404);
  assert.equal(ws(wsB)?.company_name, "Bravo");
  assert.equal((await call({ op: "workspace.update", workspace_id: wsRef, patch: { company_name: "Hijack" } })).status, 403);
  assert.equal((await call({ op: "workspace.delete", workspace_id: wsB, confirm_name: "Bravo" })).status, 404);
  assert.equal((await call({ op: "workspace.delete", workspace_id: wsRef, confirm_name: "Reference Co" })).status, 403);
  assert.ok(ws(wsB) && ws(wsRef));
});

test("workspace.delete needs the exact name, then removes the company and its children", async () => {
  assert.equal((await call({ op: "workspace.delete", workspace_id: wsA, confirm_name: "alpha" })).status, 400);
  assert.ok(ws(wsA));
  const res = await call({ op: "workspace.delete", workspace_id: wsA, confirm_name: "Alpha" });
  assert.equal(res.status, 200);
  assert.equal(ws(wsA), undefined);
  assert.equal(backend.rowsOf("sentinel_statements").filter((s) => s.workspace_id === wsA).length, 0);
  assert.equal(backend.rowsOf("sentinel_investigations").filter((s) => s.workspace_id === wsA).length, 0);
  assert.equal(backend.rowsOf("sentinel_review_cycles").filter((s) => s.workspace_id === wsA).length, 0);
  assert.ok(inv(invB), "another company's rows are untouched");
});

test("investigation.update: approve keeps the draft as approved, an edited text is 'edited', reject clears the narrative, archive and reopen work", async () => {
  assert.equal((await call({ op: "investigation.update", investigation_id: invA, action: "approve", text: "Draft text" })).status, 200);
  assert.equal(inv(invA)?.status, "approved");
  assert.equal(inv(invA)?.final_narrative, "Draft text");
  await call({ op: "investigation.update", investigation_id: invA, action: "approve", text: "Changed text", reviewer_notes: "checked" });
  assert.equal(inv(invA)?.status, "edited");
  assert.equal(inv(invA)?.reviewer_notes, "checked");
  await call({ op: "investigation.update", investigation_id: invA, action: "reject" });
  assert.equal(inv(invA)?.status, "rejected");
  assert.equal(inv(invA)?.final_narrative, null);
  await call({ op: "investigation.update", investigation_id: invA, action: "archive" });
  assert.equal(inv(invA)?.status, "archived");
  assert.ok(inv(invA)?.archived_at);
  await call({ op: "investigation.update", investigation_id: invA, action: "reopen" });
  assert.equal(inv(invA)?.status, "pending");
  assert.equal(inv(invA)?.archived_at, null);
});

test("investigation.update refuses an empty approval, an unknown action, someone else's investigation and a missing one", async () => {
  assert.equal((await call({ op: "investigation.update", investigation_id: invA, action: "approve", text: "  " })).status, 400);
  assert.equal((await call({ op: "investigation.update", investigation_id: invA, action: "delete" })).status, 400);
  assert.equal((await call({ op: "investigation.update", investigation_id: invB, action: "archive" })).status, 404);
  assert.equal(inv(invB)?.status, "pending");
  assert.equal((await call({ op: "investigation.update", investigation_id: randomUUID(), action: "archive" })).status, 404);
});

test("recommendation.decide sets the status for the owner only", async () => {
  assert.equal((await call({ op: "recommendation.decide", recommendation_id: recA, decision: "approve" })).status, 200);
  assert.equal(backend.rowsOf("sentinel_recommendations")[0].status, "approved");
  assert.equal((await call({ op: "recommendation.decide", recommendation_id: recA, decision: "maybe" })).status, 400);
  assert.equal((await call({ op: "recommendation.decide", recommendation_id: recA, decision: "reject" }, "tok-b")).status, 404);
  assert.equal(backend.rowsOf("sentinel_recommendations")[0].status, "approved");
});

test("review_cycle.create is owner-only and checks the label and type; advance moves one step and stamps closed_at once", async () => {
  const made = await call({ op: "review_cycle.create", workspace_id: wsA, label: " July review ", period_type: "monthly" });
  assert.equal(made.status, 200);
  assert.equal(made.json.cycle.label, "July review");
  assert.equal(made.json.cycle.status, "draft");
  assert.equal(made.json.cycle.created_by, A);
  assert.equal((await call({ op: "review_cycle.create", workspace_id: wsA, label: "", period_type: "monthly" })).status, 400);
  assert.equal((await call({ op: "review_cycle.create", workspace_id: wsA, label: "x", period_type: "weekly" })).status, 400);
  assert.equal((await call({ op: "review_cycle.create", workspace_id: wsB, label: "x", period_type: "monthly" })).status, 404);
  assert.equal((await call({ op: "review_cycle.create", workspace_id: wsRef, label: "x", period_type: "monthly" })).status, 403);

  const first = await call({ op: "review_cycle.advance", cycle_id: cycleA });
  assert.equal(first.status, 200);
  assert.notEqual(first.json.cycle.status, "draft");
  let guard = 0;
  while (cycle(cycleA)?.status !== "closed" && guard++ < 10) await call({ op: "review_cycle.advance", cycle_id: cycleA });
  assert.equal(cycle(cycleA)?.status, "closed");
  assert.ok(cycle(cycleA)?.closed_at);
  assert.equal((await call({ op: "review_cycle.advance", cycle_id: cycleA })).status, 409);
  assert.equal((await call({ op: "review_cycle.advance", cycle_id: cycleB })).status, 200 - 0 === 200 ? 404 : 404);
  assert.equal(cycle(cycleB)?.status, "draft");
});
