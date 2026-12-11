// Standalone against consolidated: only when both are on file for the same year, thresholds named, and one basis alone is a stated blind spot, not a pass.
import test from "node:test";
import assert from "node:assert/strict";
import { buildBasisGap } from "../../app/sentinel/lib/basisGap";
import { buildForensicMemo } from "../../app/sentinel/lib/forensicMemo";
import { st, ws } from "./helpers";

const W = ws("a", { owner_id: "me", is_public_reference: false, company_name: "Acme Ltd", currency_unit: "INR_CRORE" });
const fy = (basis: "standalone" | "consolidated", over: Record<string, unknown>) => st("a", { period_label: "FY26", period_end_date: "2026-03-31", basis, ...over });

test("no statements: nothing; one basis only: said plainly as not compared", () => {
  assert.equal(buildBasisGap(W, []), null);
  const one = buildBasisGap(W, [fy("consolidated", { revenue_from_operations: 100 })])!;
  assert.equal(one.status, "one_basis");
  assert.match((one as { reason: string }).reason, /Only the consolidated statement for FY26 is on file, so the other basis was not compared/);
});

test("a standalone entity that is a small part of the group, that lost money, and holds little of the cash, is flagged with the figures", () => {
  const gap = buildBasisGap(W, [
    fy("standalone", { revenue_from_operations: 300, profit_before_tax: -20, cash_and_equivalents: 10, total_debt: 95, total_equity: 50 }),
    fy("consolidated", { revenue_from_operations: 1000, profit_before_tax: 150, cash_and_equivalents: 200, total_debt: 100, total_equity: 400 }),
  ])!;
  assert.equal(gap.status, "both");
  if (gap.status !== "both") return;
  assert.deepEqual(gap.items.map((i) => i.id), ["revenue_share", "standalone_loss", "cash_in_subsidiaries", "debt_at_parent"]);
  // A debt-free group: where the cash sits is not a lender's concern, so no cash line.
  const free = buildBasisGap(W, [fy("standalone", { revenue_from_operations: 900, cash_and_equivalents: 10, total_debt: 0 }), fy("consolidated", { revenue_from_operations: 1000, cash_and_equivalents: 200, total_debt: 0 })])!;
  assert.ok(free.status === "both" && !free.items.some((i) => i.id === "cash_in_subsidiaries"));
  assert.match(gap.items[0].text, /30% of consolidated/);
  assert.equal(gap.rows.find((r) => r.line === "Total debt")!.standalone, 95);
});

test("a standalone entity close to the group raises nothing at medium", () => {
  const gap = buildBasisGap(W, [
    fy("standalone", { revenue_from_operations: 900, profit_before_tax: 140, cash_and_equivalents: 150, total_debt: 60, total_equity: 380 }),
    fy("consolidated", { revenue_from_operations: 1000, profit_before_tax: 150, cash_and_equivalents: 200, total_debt: 100, total_equity: 400 }),
  ])!;
  assert.ok(gap.status === "both" && gap.items.length === 0);
});

test("a lakh-reporting company is compared in crore, and the memo carries the section or the blind spot", () => {
  const lakh = { ...W, currency_unit: "INR_LAKH" };
  const gap = buildBasisGap(lakh, [fy("standalone", { revenue_from_operations: 100000 }), fy("consolidated", { revenue_from_operations: 200000 })])!;
  assert.ok(gap.status === "both" && gap.rows[0].standalone === 1000);
  const memo = buildForensicMemo(W, [fy("consolidated", { revenue_from_operations: 100 })], [], "2026-12-10")!;
  assert.match(JSON.stringify(memo.sections), /other basis was not compared/);
  const both = buildForensicMemo(W, [fy("standalone", { revenue_from_operations: 300 }), fy("consolidated", { revenue_from_operations: 1000 })], [], "2026-12-10")!;
  assert.ok(both.sections.some((s) => s.heading.startsWith("Standalone against consolidated")));
});
