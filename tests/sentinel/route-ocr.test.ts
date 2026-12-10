// /api/sentinel/ocr: a scanned PDF - pictures only, no text - is read through Tesseract and the same rules reader, and
// every figure that comes out of it is marked for review. The text reader alone refuses the same file.

import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { POST } from "../../app/api/sentinel/ocr/route";
import { parsePageRange } from "../../app/sentinel/lib/ocr";
import { readFileToResult, ReadFileError } from "../../app/sentinel/lib/autofill/readFile";
import { resetRateLimits } from "../../app/sentinel/lib/server";
import { FakeBackend, useBackend } from "./fake-backend";
import { makeScannedPdf } from "./scan-fixtures";

const A = randomUUID();
const backend = new FakeBackend();
let scanned: Buffer;

before(async () => {
  await backend.start();
  useBackend(backend);
  backend.addUser("tok-a", A);
  scanned = await makeScannedPdf();
});
after(() => backend.stop());
beforeEach(() => resetRateLimits());

async function call(file: Buffer | null, pages: string, token: string | null = "tok-a") {
  const form = new FormData();
  if (file) form.append("file", new File([new Uint8Array(file)], "scan.pdf", { type: "application/pdf" }));
  form.append("pages", pages);
  const res = await POST(new Request("http://localhost/api/sentinel/ocr", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body: form }));
  return { status: res.status, json: (await res.json()) as any };
}

test("page ranges: lists and ranges become sorted unique pages; nonsense and over-long ranges say why", () => {
  assert.deepEqual(parsePageRange("5, 7, 9-11, 7"), [5, 7, 9, 10, 11]);
  assert.deepEqual(parsePageRange("140-142"), [140, 141, 142]);
  for (const bad of ["", "abc", "0-3", "9-3", "1-500"]) assert.ok("error" in (parsePageRange(bad) as object), bad);
});

test("the plain text reader refuses a scanned PDF - that is the gap OCR fills", async () => {
  await assert.rejects(() => readFileToResult(scanned, "scan.pdf", "application/pdf", {}), (e: unknown) => e instanceof ReadFileError && e.status === 422);
});

test("a scanned filing's statement pages are recognised and read into figures, all marked for review", async () => {
  const r = await call(scanned, "1-2");
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const fy26 = r.json.periods.find((p: any) => p.period_label === "FY26");
  assert.ok(fy26, "the FY26 column was found: " + JSON.stringify(r.json.periods.map((p: any) => p.period_label)));
  assert.equal(fy26.fields.revenue_from_operations.value, 1000);
  assert.equal(fy26.fields.profit_before_tax.value, 150);
  assert.equal(fy26.fields.total_assets.value, 2000);
  assert.equal(fy26.fields.total_equity.value, 1100);
  assert.ok(Object.values(fy26.fields).every((h: any) => h.confidence === "low"), "OCR output must never be marked trustworthy");
  assert.match(r.json.notes[0], /scanned images by OCR/);
});

test("OCR refuses: no login, no pages, a bad range, a file that is not a PDF, and pages that are not in the file", async () => {
  assert.equal((await call(scanned, "1-2", null)).status, 401);
  assert.equal((await call(scanned, "")).status, 400);
  assert.equal((await call(scanned, "2-1")).status, 400);
  assert.equal((await call(Buffer.from("not a pdf"), "1")).status, 400);
  assert.equal((await call(null, "1")).status, 400);
  assert.equal((await call(scanned, "40-41")).status, 400);
});

test("the notes name the engine: built-in by default, and nothing is said to have gone to a third party that did not", async () => {
  const r = await call(scanned, "1-2");
  assert.ok(r.json.notes.some((n: string) => /built-in engine \(Tesseract\); nothing was sent to a third party/.test(n)), JSON.stringify(r.json.notes));
});

test("a configured OCR service is used when it answers, and the built-in engine takes over, with a note, when it does not", async () => {
  const http = await import("node:http");
  let calls = 0, mode: "ok" | "fail" = "ok";
  const server = http.createServer((req, res) => {
    calls++;
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
      if (mode === "fail") { res.statusCode = 500; res.end("down"); return; }
      assert.match(body, /data:image\/png;base64,/);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: "# Standalone Statement of Profit and Loss\n\n(In crore)\n\n| Particulars | Note | Year ended March 31, |\n| --- | --- | --- |\n| | | 2026 | 2025 |\n| Revenue from operations | | 1,000 | 900 |\n| Total income | | 1,010 | 910 |\n| Profit before tax | | 150 | 130 |\n| Profit for the year | | 110 | 95 |\n" } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  process.env.SENTINEL_OCR_URL = `http://127.0.0.1:${port}/v1/chat/completions`;
  try {
    const good = await call(scanned, "1-2");
    assert.equal(good.status, 200, JSON.stringify(good.json));
    assert.ok(calls >= 1);
    assert.ok(good.json.notes.some((n: string) => /OCR service configured for this deployment/.test(n)));
    assert.ok(Object.values(good.json.periods.find((p: any) => p.period_label === "FY26").fields).every((h: any) => h.confidence === "low"), "a remote engine's figures are low confidence too");
    mode = "fail";
    const fell = await call(scanned, "1-2");
    assert.equal(fell.status, 200, JSON.stringify(fell.json));
    assert.ok(fell.json.notes.some((n: string) => /could not be used, so the built-in engine/.test(n)));
    assert.equal(fell.json.periods.find((p: any) => p.period_label === "FY26").fields.revenue_from_operations.value, 1000);
  } finally {
    delete process.env.SENTINEL_OCR_URL;
    await new Promise<void>((r) => server.close(() => r()));
  }
});
