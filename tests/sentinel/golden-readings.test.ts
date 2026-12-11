// The frozen reading test. For each of the five FY26 annual reports whose note pages are kept as fixtures (TCS, Infosys, Tech Mahindra, Wipro,
// HCLTech), the pages are run through the whole notes reader and the result is compared with a stored copy: every finding with its page, severity
// and printed words, how many tables or clauses each reader recognised, the company's own ratios, and every CARO clause with its status.
//
// This is not a claim that the readings are right (see docs/scorecard for what has and has not been checked). It stops a change made for another
// reason (a new look, a refactor, a shared helper) from quietly changing what Sentinel says about a filing. If a reader is changed on purpose, read
// the difference, then regenerate the file and commit it with the reason:
//
//   UPDATE_GOLDEN=1 npm run test:sentinel
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join } from "node:path";
import { readAnnualNotes } from "../../app/sentinel/lib/autofill/notes";

const dir = join(process.cwd(), "tests", "sentinel", "fixtures", "notes");
const goldenFile = join(process.cwd(), "tests", "sentinel", "golden", "readings.json");
const COMPANIES = ["tcs", "infosys", "tml", "wipro", "hcl"];

type Page = { num: number; text: string };
function pagesOf(co: string): Page[] {
  const byNum = new Map<number, Page>();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(`-${co}.json`))) {
    for (const p of JSON.parse(fs.readFileSync(join(dir, f), "utf8")) as Page[]) byNum.set(p.num, p);
  }
  return [...byNum.values()].sort((a, b) => a.num - b.num);
}

function reading(co: string) {
  const n = readAnnualNotes(pagesOf(co));
  return {
    pages_used: pagesOf(co).map((p) => p.num),
    read: n.read,
    findings: n.findings.map((f) => ({ note: f.note, id: f.id, severity: f.severity, page: f.page, title: f.title, detail: f.detail })),
    ratios: n.ratios,
    caro_clauses: n.caro_clauses ?? [],
  };
}

test("the five fixture reports read exactly as they did when the readings were frozen", () => {
  const now = Object.fromEntries(COMPANIES.map((c) => [c, reading(c)]));
  if (process.env.UPDATE_GOLDEN === "1") {
    fs.mkdirSync(join(process.cwd(), "tests", "sentinel", "golden"), { recursive: true });
    fs.writeFileSync(goldenFile, JSON.stringify(now, null, 1) + "\n");
    return;
  }
  const frozen = JSON.parse(fs.readFileSync(goldenFile, "utf8"));
  for (const c of COMPANIES) assert.deepEqual(now[c], frozen[c], `${c}: the notes reading changed. If that is intended, regenerate with UPDATE_GOLDEN=1 and say why in the commit.`);
});

test("the frozen readings are not empty: every company has pages, and the readers found something to read", () => {
  const frozen = JSON.parse(fs.readFileSync(goldenFile, "utf8"));
  for (const c of COMPANIES) {
    assert.ok(frozen[c].pages_used.length > 0, `${c} has no pages`);
    assert.ok(Object.values(frozen[c].read as Record<string, number>).some((v) => v > 0), `${c}: nothing was recognised`);
  }
});

test("the published spread of the concern score matches the five frozen readings", async () => {
  const { CONCERN_REFERENCE, concernPoints } = await import("../../app/sentinel/lib/memoParts");
  const golden = JSON.parse(fs.readFileSync(goldenFile, "utf8")) as Record<string, { findings: { severity: string }[] }>;
  const pts = COMPANIES.map((c) => concernPoints(golden[c].findings.filter((f) => f.severity === "high" || f.severity === "medium") as { severity: "high" | "medium" }[])).sort((a, b) => a - b);
  assert.equal(pts.length, CONCERN_REFERENCE.reports);
  assert.deepEqual([pts[0], pts[2], pts[pts.length - 1]], [CONCERN_REFERENCE.min, CONCERN_REFERENCE.median, CONCERN_REFERENCE.max]);
});
