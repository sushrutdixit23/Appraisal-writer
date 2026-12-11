// The filing-alert email: grouped per owner, never for a company with no owner, says it has not read the filing, and one failure does not stop the others.
import test from "node:test";
import assert from "node:assert/strict";
import { buildAlerts, sendAlerts } from "../../app/sentinel/lib/filingAlerts";

const owners = new Map([
  ["w1", { owner_id: "u1", company_name: "Acme Ltd" }],
  ["w2", { owner_id: "u1", company_name: "Beta Ltd" }],
  ["w3", { owner_id: "u2", company_name: "Gamma Ltd" }],
  ["ref", { owner_id: null, company_name: "Public reference" }],
]);
const f = (workspace_id: string, headline: string, kind = "results") => ({ workspace_id, kind, headline, filed_at: "2026-12-10T17:05:11", url: "https://example.test/f.pdf" });

test("one alert per owner, naming every company with a new filing, and none for reference companies", () => {
  const alerts = buildAlerts([f("w1", "Q2 results"), f("w2", "Annual report FY26", "annual_report"), f("w3", "Q2 results"), f("ref", "Q2 results"), f("unknown", "x")], owners, "https://app.test/");
  assert.equal(alerts.length, 2);
  const u1 = alerts.find((a) => a.user_id === "u1")!;
  assert.equal(u1.count, 2);
  assert.match(u1.subject, /2 new filings: Acme Ltd, Beta Ltd/);
  assert.match(u1.text, /Annual report, 2026-12-10: Annual report FY26/);
  assert.match(u1.text, /https:\/\/app\.test\/sentinel\/projects\/w1/);
  assert.match(u1.text, /Sentinel has not read it/);
  assert.ok(!alerts.some((a) => /Public reference/.test(a.text)));
});

test("a person with no address, or a failed send, is reported and the rest still go out", async () => {
  const alerts = buildAlerts([f("w1", "a"), f("w3", "b")], owners, null);
  const sent: string[] = [];
  const out = await sendAlerts(alerts, async (u) => (u === "u1" ? null : "u2@example.test"), async (m) => { sent.push(m.to); });
  assert.deepEqual(sent, ["u2@example.test"]);
  assert.equal(out.sent, 1);
  assert.match(out.failed[0], /u1: no email address/);
  const boom = await sendAlerts(alerts, async () => "x@example.test", async () => { throw new Error("mail service answered 500"); });
  assert.equal(boom.sent, 0);
  assert.equal(boom.failed.length, 2);
});
