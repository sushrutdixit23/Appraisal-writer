// lib/alerts.ts: the pure half of the alert desk - mapping to the lender's indicators, the clock, the order of work, and who may do what.
import test from "node:test";
import assert from "node:assert/strict";
import { applyAction, clockOf, historyCsv, indicatorFor, manualCandidate, nextSteps, parseAction, parseIndicatorCsv, toRow, turnaround, workOrder, type Alert } from "../../app/sentinel/lib/alerts";

const NOW = new Date("2026-12-13T06:00:00Z");
const base: Alert = {
  id: "a1", workspace_id: "w1", owner_id: "u-maker", alert_key: "k", source: "manual", check_id: "manual:other", indicator_code: null, indicator_label: null,
  title: "Promoter pledge up", detail: null, page: null, evidence_url: null, severity: "high", status: "open", raised_at: "2026-12-01T00:00:00Z", due_at: "2026-12-31T00:00:00Z",
  maker_id: null, maker_outcome: null, maker_note: null, made_at: null, checker_id: null, checker_note: null, checked_at: null,
};

test("indicator list: a CSV with a header is read, every problem is listed, and a trailing * covers a family", () => {
  const ok = parseIndicatorCsv("code,label,checks,tat_days\nEWS-07,Auditor opinion,ews:opinion|ews:going_concern,21\nEWS-12,\"Notes, high\",note:*,");
  assert.ok(ok.ok);
  if (!ok.ok) return;
  assert.equal(ok.indicators.length, 2);
  assert.equal(ok.indicators[1].tat_days, 30);
  assert.equal(indicatorFor("ews:going_concern", ok.indicators)?.code, "EWS-07");
  assert.equal(indicatorFor("note:contingent", ok.indicators)?.code, "EWS-12");
  assert.equal(indicatorFor("filing:auditor_resigned", ok.indicators), null);
  const bad = parseIndicatorCsv("code,label,checks,tat_days\n,No code,ews:opinion,21\nEWS-1,Too long,ews:opinion,400");
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.ok(bad.errors.length >= 2, bad.errors.join(" | "));
});

test("a raised alert takes its clock from the lender's indicator, or 30 days without one", () => {
  const c = manualCandidate({ title: "Promoter pledge up" }, "2026-12-13");
  assert.ok(c.ok);
  if (!c.ok) return;
  const plain = toRow(c.candidate, { id: "w1", owner_id: "u" }, [], NOW);
  assert.equal(plain.due_at, "2027-01-12T06:00:00.000Z");
  const mapped = toRow(c.candidate, { id: "w1", owner_id: "u" }, [{ code: "EWS-03", label: "Pledge", checks: ["manual:*"], tat_days: 15, active: true }], NOW);
  assert.equal(mapped.indicator_code, "EWS-03");
  assert.equal(mapped.due_at, "2026-12-28T06:00:00.000Z");
  assert.equal(manualCandidate({ title: "x" }, "2026-12-13").ok, false);
});

test("the clock: days left, due soon inside a week, overdue after the date, and none once closed", () => {
  assert.deepEqual(clockOf(base, NOW), { days_left: 17, overdue: false, due_soon: false, label: "17 days left" });
  assert.equal(clockOf({ ...base, due_at: "2026-12-18T00:00:00Z" }, NOW)?.due_soon, true);
  const late = clockOf({ ...base, due_at: "2026-12-10T00:00:00Z" }, NOW)!;
  assert.equal(late.overdue, true);
  assert.match(late.label, /past the due date/);
  assert.equal(clockOf({ ...base, status: "closed" }, NOW), null);
  assert.deepEqual(turnaround({ ...base, status: "closed", checked_at: "2026-12-11T00:00:00Z" }), { took_days: 10, allowed_days: 30, in_time: true });
});

test("work order: open and proposed first, nearest due date first, high before medium", () => {
  const rows = [
    { ...base, id: "closed", status: "closed" as const, due_at: "2026-01-01T00:00:00Z" },
    { ...base, id: "later", due_at: "2027-01-05T00:00:00Z" },
    { ...base, id: "overdue", due_at: "2026-12-01T00:00:00Z" },
    { ...base, id: "medium", severity: "medium" as const, due_at: "2026-12-20T00:00:00Z" },
    { ...base, id: "high", due_at: "2026-12-20T00:00:00Z" },
  ];
  assert.deepEqual(workOrder(rows).map((r) => r.id), ["overdue", "high", "medium", "later", "closed"]);
});

test("maker-checker: the owner proposes, a different person checks, and a closed alert stays closed", () => {
  assert.equal(parseAction({ action: "propose", outcome: "monitor", note: "" }).ok, false);
  assert.equal(parseAction({ action: "propose", outcome: "fine", note: "checked" }).ok, false);
  const propose = parseAction({ action: "propose", outcome: "escalate", note: "pledge at 80 percent" });
  const approve = parseAction({ action: "approve", note: "agreed" });
  const back = parseAction({ action: "send_back", note: "need the pledge filing" });
  assert.ok(propose.ok && approve.ok && back.ok);
  if (!propose.ok || !approve.ok || !back.ok) return;

  assert.equal((applyAction(base, propose.action, "u-check", "checker", NOW) as { status: number }).status, 403);
  const p = applyAction(base, propose.action, "u-maker", "maker", NOW);
  assert.ok(p.ok);
  if (!p.ok) return;
  const proposed = { ...base, ...p.patch } as Alert;
  assert.equal(proposed.status, "proposed");
  assert.deepEqual(nextSteps(proposed, "maker", "u-maker"), []);
  assert.deepEqual(nextSteps(proposed, "checker", "u-check"), ["approve", "send_back"]);

  assert.equal((applyAction(proposed, approve.action, "u-maker", "maker", NOW) as { status: number }).status, 403);
  assert.equal((applyAction(proposed, approve.action, "u-maker", "checker", NOW) as { status: number }).status, 403, "the maker cannot check their own proposal even if named");
  const sentBack = applyAction(proposed, back.action, "u-check", "checker", NOW);
  assert.ok(sentBack.ok && sentBack.patch.status === "open");
  const done = applyAction(proposed, approve.action, "u-check", "checker", NOW);
  assert.ok(done.ok && done.patch.status === "escalated", "an escalate proposal ends escalated");
  const closed = { ...proposed, ...(done.ok ? done.patch : {}) } as Alert;
  assert.equal((applyAction(closed, back.action, "u-check", "checker", NOW) as { status: number }).status, 409);
  const monitor = applyAction({ ...base, status: "proposed", maker_id: "u-maker", maker_outcome: "monitor" }, approve.action, "u-check", "checker", NOW);
  assert.ok(monitor.ok && monitor.patch.status === "closed");
});

test("history CSV: one row per step, oldest first, and a cell that starts like a formula is defused", () => {
  const csv = historyCsv(
    [{ ...base, title: "=HYPERLINK(\"x\")" }],
    [
      { alert_id: "a1", actor_id: "u-check", action: "closed", from_status: "proposed", to_status: "closed", outcome: "monitor", note: "ok", at: "2026-12-12T00:00:00Z" },
      { alert_id: "a1", actor_id: null, action: "raised", from_status: null, to_status: "open", outcome: null, note: null, at: "2026-12-01T00:00:00Z" },
      { alert_id: "zz", actor_id: null, action: "raised", from_status: null, to_status: "open", outcome: null, note: null, at: "2026-12-01T00:00:00Z" },
    ],
    (id) => (id == null ? "Sentinel" : "checker@bank.example"),
    () => "Alpha Ltd"
  );
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 3);
  assert.match(lines[1], /,raised,/);
  assert.match(lines[2], /,closed,/);
  assert.ok(lines[1].includes("\"'=HYPERLINK(\"\"x\"\")\""), lines[1]);
  assert.ok(/^[\x00-\x7f]*$/.test(csv));
});
