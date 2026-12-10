// OCR bake-off on pages made here: print a statement page with known figures, degrade it the way scans degrade, run each preprocessing variant of the
// engine over it, and score every figure as exact, misread or missing. See app/sentinel/lib/evaluation/ocrBench.ts for what the score does and does not mean.
//
//   npm run ocr:bench                      all profiles, all variants, 2 pages each
//   npm run ocr:bench -- --pages 1 --profiles clean,grey,noisy --variants baseline,upscale2
//   npm run ocr:bench -- --dump out        also writes each page image and the text the engine returned
//   npm run ocr:bench -- --variants baseline,auto,remote
//                                          also scores the remote engine (SENTINEL_OCR_URL, SENTINEL_OCR_MODEL, SENTINEL_OCR_KEY) on the very same pages
//
// Synthetic pages are a floor, not a promise: score real scanned pages the same way (their figures typed in) before saying anything about them.

import fs from "node:fs";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { exactRate, formatIndian, scoreOcr, syntheticRows, type OcrScore, type TruthRow } from "../app/sentinel/lib/evaluation/ocrBench";
import { rng } from "../app/sentinel/lib/evaluation/reviewSample";
import { ocrImagesDetailed, type OcrOptions } from "../app/sentinel/lib/ocr";
import { ocrRemote, remoteConfigFromEnv } from "../app/sentinel/lib/ocrRemote";

const argv = process.argv.slice(2);
const flag = (n: string, d?: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };

type Profile = { id: string; px: number; font: string; ink: string; figInk?: string; noise: number; skew: number; blur: number };
const PROFILES: Profile[] = [
  { id: "clean", px: 22, font: "DejaVu Sans", ink: "#000000", noise: 0, skew: 0, blur: 0 },
  { id: "small", px: 15, font: "DejaVu Sans", ink: "#000000", noise: 0, skew: 0, blur: 0 },
  { id: "serif", px: 18, font: "DejaVu Serif", ink: "#1a1a1a", noise: 0, skew: 0, blur: 0 },
  { id: "grey", px: 20, font: "DejaVu Sans", ink: "#000000", figInk: "#9a9a9a", noise: 0, skew: 0, blur: 0 },
  { id: "noisy", px: 20, font: "DejaVu Sans", ink: "#202020", noise: 0.04, skew: 0.6, blur: 0 },
  { id: "blurry", px: 20, font: "DejaVu Sans", ink: "#101010", noise: 0.01, skew: 0, blur: 0.55 },
];

const VARIANTS: Record<string, OcrOptions> = {
  baseline: {},
  upscale2: { upscale: 2 },
  fit: { upscale: "fit" },
  otsu: { threshold: "otsu" },
  "otsu+up2": { threshold: "otsu", upscale: 2 },
  cut190: { threshold: 190 },
  cut235: { threshold: 235 },
  "cut235+up2": { threshold: 235, upscale: 2 },
  despeckle: { despeckle: true },
  "despeckle+up2": { despeckle: true, threshold: 235, upscale: 2 },
  auto: "auto",
};

function render(rows: TruthRow[], p: Profile, seed: number): Uint8Array {
  const rand = rng(seed * 31 + 7);
  const lh = Math.round(p.px * 2.1);
  const W = Math.round(p.px * 52), H = lh * (rows.length + 5);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.rotate((p.skew * Math.PI) / 180); ctx.translate(-W / 2, -H / 2);
  ctx.textBaseline = "alphabetic";
  const x0 = p.px * 2, xNote = p.px * 25, xCur = p.px * 38, xPrior = p.px * 49;
  ctx.fillStyle = p.ink; ctx.font = `bold ${p.px + 2}px "${p.font}"`; ctx.textAlign = "left";
  ctx.fillText("Standalone Balance Sheet", x0, lh);
  ctx.font = `${p.px}px "${p.font}"`; ctx.fillText("(In crore)", x0, lh * 1.9);
  ctx.fillText("Particulars", x0, lh * 3); ctx.textAlign = "center"; ctx.fillText("Note", xNote, lh * 3);
  ctx.textAlign = "right"; ctx.fillStyle = p.figInk ?? p.ink; ctx.fillText("2026", xCur, lh * 3); ctx.fillStyle = p.ink; ctx.fillText("2025", xPrior, lh * 3);
  rows.forEach((r, i) => {
    const y = lh * (4 + i);
    ctx.textAlign = "left"; ctx.fillStyle = p.ink; ctx.fillText(r.label, x0, y);
    ctx.textAlign = "center"; if (r.note) ctx.fillText(r.note, xNote, y);
    ctx.textAlign = "right"; ctx.fillStyle = p.figInk ?? p.ink; ctx.fillText(formatIndian(r.figures[0]), xCur, y);
    ctx.fillStyle = p.ink; ctx.fillText(formatIndian(r.figures[1]), xPrior, y);
  });
  ctx.restore();
  if (p.blur > 0) { // a soft scan: shrink and enlarge again
    const s = 1 - p.blur * 0.5;
    const small = createCanvas(Math.round(W * s), Math.round(H * s));
    small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); ctx.drawImage(small, 0, 0, W, H);
  }
  if (p.noise > 0) {
    const f = ctx.getImageData(0, 0, W, H);
    for (let i = 0; i < f.data.length; i += 4) if (rand() < p.noise) { const v = Math.round(rand() * 200); f.data[i] = f.data[i + 1] = f.data[i + 2] = v; }
    ctx.putImageData(f, 0, 0);
  }
  return canvas.toBuffer("image/png");
}

async function main() {
  const pages = Number(flag("pages", "2"));
  const want = (flag("profiles") ?? PROFILES.map((p) => p.id).join(",")).split(",");
  const variants = (flag("variants") ?? Object.keys(VARIANTS).join(",")).split(",");
  const dump = flag("dump");
  const remote = remoteConfigFromEnv();
  if (variants.includes("remote") && !remote) { console.error("The remote variant needs SENTINEL_OCR_URL (and usually SENTINEL_OCR_MODEL) in the environment."); process.exit(1); }
  if (dump) fs.mkdirSync(dump, { recursive: true });
  const totals: Record<string, OcrScore & { n: number }> = {};
  const table: string[] = [];
  for (const prof of PROFILES.filter((p) => want.includes(p.id))) {
    for (const v of variants) {
      const opts = VARIANTS[v];
      if (!opts && v !== "remote") { console.error(`Unknown variant ${v}`); process.exit(1); }
      const picked: Record<string, number> = {};
      const agg: OcrScore = { rows: 0, figures: 0, exact: 0, misread: 0, missing: 0, rowsExact: 0, errors: [] };
      for (let k = 0; k < pages; k++) {
        const rows = syntheticRows(100 + k);
        const png = render(rows, prof, 100 + k);
        const [page] = v === "remote" ? await ocrRemote([{ num: 1, png }], remote!) : await ocrImagesDetailed([{ num: 1, png }], opts);
        picked[page.variant] = (picked[page.variant] ?? 0) + 1;
        if (dump) { fs.writeFileSync(path.join(dump, `${prof.id}-${k}.png`), png); fs.writeFileSync(path.join(dump, `${prof.id}-${k}-${v}.txt`), page.text); }
        const s = scoreOcr(rows, page.text);
        for (const key of ["rows", "figures", "exact", "misread", "missing", "rowsExact"] as const) agg[key] += s[key];
        agg.errors.push(...s.errors);
      }
      const t = (totals[v] ??= { ...agg, rows: 0, figures: 0, exact: 0, misread: 0, missing: 0, rowsExact: 0, errors: [], n: 0 });
      for (const key of ["rows", "figures", "exact", "misread", "missing", "rowsExact"] as const) t[key] += agg[key];
      table.push(`${prof.id.padEnd(8)} ${v.padEnd(11)} exact ${(exactRate(agg) * 100).toFixed(1).padStart(5)}%   misread ${String(agg.misread).padStart(3)}   missing ${String(agg.missing).padStart(3)}   of ${agg.figures}${v === "auto" ? `   used ${Object.entries(picked).map(([k, n]) => `${k}x${n}`).join(",")}` : ""}`);
    }
    table.push("");
  }
  console.log(table.join("\n"));
  console.log("All profiles together:");
  for (const [v, t] of Object.entries(totals)) console.log(`  ${v.padEnd(11)} exact ${(exactRate(t) * 100).toFixed(1).padStart(5)}%   misread ${String(t.misread).padStart(3)}   missing ${String(t.missing).padStart(3)}   of ${t.figures}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
