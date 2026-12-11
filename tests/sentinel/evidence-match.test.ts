// The evidence view's matcher: a figure matches only as a whole number, years and bare small numbers are not searched for, and nothing is invented when there is no match.
import test from "node:test";
import assert from "node:assert/strict";
import { figuresIn, matchItems } from "../../app/sentinel/lib/evidenceMatch";

test("figures are taken from a finding's title and detail, without years or tiny numbers", () => {
  assert.deepEqual(figuresIn("8.5% of trade receivables has been outstanding over a year. 4,970 crore of 58,267 crore gross; FY2026, March 31, 2026, note 7"), ["8.5", "4,970", "58,267"]);
  assert.deepEqual(figuresIn("The auditor has qualified the opinion"), []);
  assert.deepEqual(figuresIn("Contingent liability - claims: 1,944 crore"), ["1,944"]);
});

test("a figure matches only as the whole number printed, never inside a longer one", () => {
  const items = [{ str: "Over one year  4,970" }, { str: "14,970" }, { str: "4,9701" }, { str: "of which 4,970." }, { str: "58,267 crore" }, { str: "8.5%" }, { str: "18.5%" }];
  assert.deepEqual(matchItems(items, ["4,970"]), [0, 3]);
  assert.deepEqual(matchItems(items, ["58,267", "8.5"]), [4, 5]);
  assert.deepEqual(matchItems(items, []), []);
  assert.deepEqual(matchItems(items, ["999"]), []);
});

test("the PDF worker served from /public is byte-for-byte the one in the installed pdfjs-dist", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = process.cwd();
  const a = fs.readFileSync(path.join(root, "public", "pdf.worker.min.mjs"));
  const b = fs.readFileSync(path.join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs"));
  assert.ok(a.equals(b), "run: cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs public/ after changing the pdfjs-dist version");
});
