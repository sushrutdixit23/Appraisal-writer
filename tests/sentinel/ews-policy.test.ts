import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPolicy, EMPTY_POLICY, POLICY_ITEMS, signEnabled, validatePolicy } from "../../app/sentinel/lib/ewsPolicy";
import type { EwsChecklist, EwsItem } from "../../app/sentinel/lib/ews";

const item = (id: string, status: EwsItem["status"]): EwsItem => ({ id, group: "rbi_list", wording: `template ${id}`, status, evidence: [], reason: "", how: "", limit: "" });
const list = (): EwsChecklist => ({ period_label: "FY24", basis: "standalone", items: [item("statutory_dues", "hit"), item("unbilled_revenue", "clear"), item("opinion", "not_read")], summary: { hit: 1, clear: 1, not_read: 1, not_readable: 0 }, empty: false });

test("an empty policy leaves the template as it is", () => {
  const out = applyPolicy(list(), EMPTY_POLICY);
  assert.equal(out.hidden, 0);
  assert.deepEqual(out.items.map((i) => i.wording), ["template statutory_dues", "template unbilled_revenue", "template opinion"]);
  assert.deepEqual(out.summary, { hit: 1, clear: 1, not_read: 1, not_readable: 0 });
});

test("switching an indicator off hides it and recounts; own wording and severity replace the template's", () => {
  const out = applyPolicy(list(), { approved_by: "RMC", approved_on: "2026-12-01", rows: [
    { item_id: "statutory_dues", enabled: false, wording: null, severity: null },
    { item_id: "opinion", enabled: true, wording: "Auditor's opinion not clean", severity: "high" },
  ] });
  assert.equal(out.hidden, 1);
  assert.deepEqual(out.items.map((i) => i.id), ["unbilled_revenue", "opinion"]);
  assert.equal(out.items[1].wording, "Auditor's opinion not clean");
  assert.equal(out.items[1].own_wording, true);
  assert.equal(out.items[1].severity, "high");
  assert.deepEqual(out.summary, { hit: 0, clear: 1, not_read: 1, not_readable: 0 });
});

test("validatePolicy refuses unknown ids and trims what it keeps", () => {
  assert.ok("error" in validatePolicy({ rows: [{ item_id: "drop_table" }] }));
  assert.ok("error" in validatePolicy(null));
  const ok = validatePolicy({ approved_by: "  Risk Committee ", approved_on: "1 Dec", rows: [{ item_id: "fig_beneish", enabled: false, wording: "x".repeat(400), severity: "low" }] });
  assert.ok("policy" in ok);
  if ("policy" in ok) {
    assert.equal(ok.policy.approved_by, "Risk Committee");
    assert.equal(ok.policy.approved_on, null);
    assert.equal(ok.policy.rows[0].wording?.length, 300);
    assert.equal(ok.policy.rows[0].severity, null);
    assert.equal(signEnabled(ok.policy, "fig_beneish"), false);
    assert.equal(signEnabled(ok.policy, "fig_altman_distress"), true);
  }
});

test("every indicator in the checklist and every figure sign can be named in a policy", () => {
  const ids = new Set(POLICY_ITEMS.map((i) => i.id));
  for (const id of ["statutory_dues", "promoter_pledge", "caro_fraud", "going_concern", "fig_altman_distress", "fig_interest_cover", "fig_beneish"]) assert.ok(ids.has(id), id);
  assert.equal(ids.size, POLICY_ITEMS.length);
});
