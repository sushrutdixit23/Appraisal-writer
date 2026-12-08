// The OCR scoring, worked on paper: lakh grouping, which figures count as exact, as misread (the dangerous kind) and as missing.

import test from "node:test";
import assert from "node:assert/strict";
import { exactRate, formatIndian, numbersIn, scoreOcr, syntheticRows } from "../../app/sentinel/lib/evaluation/ocrBench";

test("figures are printed with Indian grouping, and a negative in brackets", () => {
  assert.equal(formatIndian(126691), "1,26,691");
  assert.equal(formatIndian(148819), "1,48,819");
  assert.equal(formatIndian(10774), "10,774");
  assert.equal(formatIndian(999), "999");
  assert.equal(formatIndian(12345678), "1,23,45,678");
  assert.equal(formatIndian(-2394), "(2,394)");
  assert.deepEqual(numbersIn("Trade receivables   2.8    30,337   (26,413)"), [2.8, 30337, -26413]);
});

test("the same seed gives the same page, a different seed a different one", () => {
  assert.deepEqual(syntheticRows(7), syntheticRows(7));
  assert.notDeepEqual(syntheticRows(7), syntheticRows(8));
  assert.ok(syntheticRows(7).every((r) => r.figures.length === 2 && r.figures.every((f) => f > 0)));
});

test("scoring: exact figures, a misread figure on the right line, a missing line; each counted once", () => {
  const truth = [
    { label: "Trade receivables", note: "2.8", figures: [30337, 26413] },
    { label: "Cash and cash equivalents", note: null, figures: [8727, 14265] },
    { label: "Total assets", note: null, figures: [126691, 124936] },
  ];
  const text = [
    "Particulars     Note      2026       2025",
    "Trade receivables      2.8      30,337     26,413",   // both exact
    "Cash and cash equivalents      29      8,727     14,285", // 14,265 read as 14,285: a misread
    // total assets line absent
  ].join("\n");
  const s = scoreOcr(truth, text);
  assert.deepEqual([s.rows, s.figures, s.exact, s.misread, s.missing, s.rowsExact], [3, 6, 3, 1, 2, 1]);
  assert.deepEqual(s.errors, [{ label: "Cash and cash equivalents", printed: 14265, got: [29, 8727, 14285] }]);
  assert.equal(exactRate(s), 0.5);
});

test("a label shared by two rows is matched to two different lines, not the same one twice", () => {
  const truth = [{ label: "Total current assets", note: null, figures: [100] }, { label: "Total assets", note: null, figures: [200] }];
  const s = scoreOcr(truth, "Total current assets   100\nTotal assets   200");
  assert.equal(s.exact, 2);
});

// ---- Preprocessing and the optional remote engine ----------------------------------------------------------------------
import { AUTO_ACCEPT, AUTO_VARIANTS, fitScale, medianFilter, otsuThreshold } from "../../app/sentinel/lib/ocr";
import { normaliseEngineText, ocrRemote, remoteConfigFromEnv } from "../../app/sentinel/lib/ocrRemote";

test("fit-to-width: narrow pages are enlarged towards 1800 pixels, never past 2.5x, never shrunk; a number is taken as given", () => {
  assert.equal(fitScale(900, "fit"), 2);
  assert.equal(fitScale(1800, "fit"), 1);
  assert.equal(fitScale(2400, "fit"), 1);
  assert.equal(fitScale(500, "fit"), 2.5);
  assert.equal(fitScale(800, 2), 2);
  assert.equal(fitScale(800, undefined), 1);
  assert.equal(fitScale(800, 0.5), 1);
});

test("Otsu: ink at 20 and paper at 230 are split between them; the median filter removes a lone speck and keeps a solid block", () => {
  const hist = new Array(256).fill(0); hist[20] = 300; hist[230] = 700;
  const t = otsuThreshold(hist);
  assert.ok(t >= 20 && t < 230, String(t));
  const w = 7, h = 7;
  const g = new Uint8Array(w * h).fill(255);
  g[3 * w + 3] = 0; // a single black speck
  const out = medianFilter(g, w, h);
  assert.equal(out[3 * w + 3], 255, "speck gone");
  const block = new Uint8Array(w * h).fill(255);
  for (const y of [2, 3, 4]) for (const x of [2, 3, 4]) block[y * w + x] = 0;
  assert.equal(medianFilter(block, w, h)[3 * w + 3], 0, "a solid 3x3 block survives");
});

test("the automatic mode starts with the variant that is right on clean print, only goes further below the accept bar, and every variant has a distinct id", () => {
  assert.equal(AUTO_VARIANTS[0].id, "fit");
  assert.ok(AUTO_ACCEPT >= 80 && AUTO_ACCEPT <= 95);
  assert.equal(new Set(AUTO_VARIANTS.map((v) => v.id)).size, AUTO_VARIANTS.length);
});

test("remote engine: off unless configured, only http(s) addresses, a key is sent as a bearer token, and Markdown tables become spaced columns", async () => {
  assert.equal(remoteConfigFromEnv({}), null);
  assert.equal(remoteConfigFromEnv({ SENTINEL_OCR_URL: "file:///etc/passwd" }), null);
  assert.equal(remoteConfigFromEnv({ SENTINEL_OCR_URL: "not a url" }), null);
  const cfg = remoteConfigFromEnv({ SENTINEL_OCR_URL: "http://gpu.internal:10000/v1/chat/completions", SENTINEL_OCR_KEY: "k", SENTINEL_OCR_MODEL: "m" })!;
  assert.deepEqual([cfg.model, cfg.key], ["m", "k"]);
  const text = normaliseEngineText("## Balance Sheet\n| Particulars | 2026 | 2025 |\n| :--- | ---: | ---: |\n| **Total assets** | 1,26,691 | 1,24,936 |");
  const lines = text.split("\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "Balance Sheet");
  assert.match(lines[2], /^Total assets {2,}1,26,691 {2,}1,24,936$/);
  let seen: { auth: string | null; body: any } | null = null;
  const fake = async (_u: string, init: RequestInit) => { seen = { auth: (init.headers as Record<string, string>).Authorization ?? null, body: JSON.parse(String(init.body)) }; return new Response(JSON.stringify({ choices: [{ message: { content: "Total assets 5" } }] }), { status: 200 }); };
  const pages = await ocrRemote([{ num: 9, png: new Uint8Array([1, 2, 3]) }], cfg, fake);
  assert.deepEqual([pages[0].num, pages[0].text, pages[0].confidence, pages[0].variant], [9, "Total assets 5", -1, "remote"]);
  assert.equal(seen!.auth, "Bearer k");
  assert.equal(seen!.body.temperature, 0);
  assert.match(seen!.body.messages[0].content[1].image_url.url, /^data:image\/png;base64,AQID$/);
  await assert.rejects(() => ocrRemote([{ num: 1, png: new Uint8Array() }], cfg, async () => new Response("no", { status: 503 })), /503/);
  await assert.rejects(() => ocrRemote([{ num: 1, png: new Uint8Array() }], cfg, async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })), /no text/);
});
