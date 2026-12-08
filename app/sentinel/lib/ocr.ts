// Sentinel - reading a scanned filing. A scanned PDF has pictures of pages and no text, so the usual reader finds nothing.
// Here the pages the person names are rendered to images and read by Tesseract (open source, runs inside this server -
// nothing is sent to a third party), and the text it returns goes through the SAME rules reader as any text PDF. OCR is
// the least trustworthy way in, so every figure that comes out of it is marked low confidence by the caller.
//
// Only a page range is read, never the whole file: a 300-page report is minutes of recognition, and the statements
// are a few pages the person can point at.

import os from "node:os";
import path from "node:path";
import type { PdfPage } from "./extraction";

export const MAX_OCR_PAGES = 25;

/** "140-160", "5,7,9-11" -> sorted unique page numbers; an error message when it cannot be used. */
export function parsePageRange(spec: string, max = MAX_OCR_PAGES): number[] | { error: string } {
  const pages = new Set<number>();
  for (const part of spec.split(",").map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/.exec(part);
    if (!m) return { error: `"${part}" is not a page or a range like 140-160.` };
    const from = Number(m[1]), to = m[2] ? Number(m[2]) : from;
    if (from < 1 || to < from) return { error: `"${part}" is not a valid page range.` };
    if (to - from + 1 > max) return { error: `A range of more than ${max} pages is too long to read by OCR. Name just the statement pages.` };
    for (let p = from; p <= to; p++) pages.add(p);
    if (pages.size > max) return { error: `More than ${max} pages in total. Name just the statement pages.` };
  }
  if (pages.size === 0) return { error: "Say which pages to read, e.g. 140-160." };
  return [...pages].sort((a, b) => a - b);
}

/** Pixels lighter than this become white, darker become black. Annual reports often print the current-year column and its
 * header in light grey; Tesseract drops that print entirely (a "2026 2025" header came back as "om 200"), and the rules
 * reader then cannot tell which column is which year. Forcing every pixel to black or white keeps the grey. */
const BLACK_BELOW = 215;

export type EnhanceOptions = {
  /** A fixed cut-off (pixels lighter become white), or "otsu" to pick the cut-off that best separates ink from paper on THIS page. Default: the fixed 215. */
  threshold?: number | "otsu";
  /** Enlarge the image by this factor before recognition (Tesseract reads small print poorly), or "fit" to enlarge a narrow page to about 1800 pixels
   * across (never more than 2.5x, never smaller). Default 1. */
  upscale?: number | "fit";
  /** Replace each pixel by the median of its 3x3 neighbourhood before the cut-off: removes the speckle a photocopier or a poor scan leaves, at the cost of
   * thinning 1-pixel strokes, so it is a fallback for noisy pages, not the default. */
  despeckle?: boolean;
};

/** The cut-off that best splits a page's pixels into ink and paper (Otsu's method: maximise the variance between the two groups). */
export function otsuThreshold(hist: number[]): number {
  const total = hist.reduce((a, b) => a + b, 0);
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, bestVar = -1;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > bestVar) { bestVar = v; best = t; }
  }
  return best;
}

/** How much to enlarge a page `width` pixels across: a number as given (1 or more), or "fit" to reach about 1800 pixels (at most 2.5x). */
export function fitScale(width: number, upscale: number | "fit" | undefined): number {
  if (upscale === "fit") return Math.min(2.5, Math.max(1, 1800 / Math.max(1, width)));
  return typeof upscale === "number" && upscale > 1 ? upscale : 1;
}

/** 3x3 median of a grey image (one byte per pixel); edges copy the original. */
export function medianFilter(grey: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(grey);
  const win = new Uint8Array(9);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) win[n++] = grey[(y + dy) * w + x + dx];
      for (let i = 1; i < 9; i++) { const v = win[i]; let j = i - 1; while (j >= 0 && win[j] > v) { win[j + 1] = win[j]; j--; } win[j + 1] = v; }
      out[y * w + x] = win[4];
    }
  }
  return out;
}

/** Convert a page image to pure black and white before recognition. */
export async function enhanceForOcr(png: Uint8Array, opts: EnhanceOptions = {}): Promise<Uint8Array> {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const img = await loadImage(Buffer.from(png));
  const k = fitScale(img.width, opts.upscale);
  const w = Math.round(img.width * k), h = Math.round(img.height * k);
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const frame = ctx.getImageData(0, 0, w, h);
  const d = frame.data;
  const greyAt = (i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  let plane: Uint8Array | null = null;
  if (opts.despeckle) {
    const g = new Uint8Array(w * h);
    for (let p = 0, i = 0; p < g.length; p++, i += 4) g[p] = Math.round(greyAt(i));
    plane = medianFilter(g, w, h);
  }
  const grey = (i: number) => (plane ? plane[i >> 2] : greyAt(i));
  let cut = BLACK_BELOW;
  if (opts.threshold === "otsu") {
    const hist = new Array<number>(256).fill(0);
    for (let i = 0; i < d.length; i += 4) hist[Math.min(255, Math.round(grey(i)))]++;
    // Otsu can land low on a page that is mostly paper with faint print; never go below a cut that keeps mid-grey ink.
    cut = Math.max(150, otsuThreshold(hist));
  } else if (typeof opts.threshold === "number") cut = opts.threshold;
  for (let i = 0; i < d.length; i += 4) {
    const v = grey(i) < cut ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(frame, 0, 0);
  return canvas.toBuffer("image/png");
}

/** Tesseract often reads the thousands comma as a full stop ("10,459" as "10.459", "1,48,819" as "148.819"). A statement in crore, lakh or
 * million never prints three decimals, so a dot followed by exactly three digits is a mangled comma. Applied to OCR text only. */
export function repairOcrNumbers(text: string): string {
  return text.replace(/(?<![\d.])(\d{1,3})\.(\d{3})(?![\d.])/g, "$1,$2");
}

export type OcrOptions = EnhanceOptions | "auto";
export type OcrPage = { num: number; text: string; /** Tesseract's mean word confidence for the page, 0 to 100. */ confidence: number; /** Which preprocessing produced this text. */ variant: string };

/** Preprocessing variants tried, in order, by "auto". Measured on pages made by scripts/ocr-bench.ts: the first is right on clean and on small print (it enlarges narrow
 * pages); the second is a harder cut-off; the third and fourth rescue noise and blur that the others cannot. Which one to keep is decided per page by Tesseract's own
 * confidence, not by a fixed rule. */
export const AUTO_VARIANTS: { id: string; opts: EnhanceOptions }[] = [
  { id: "fit", opts: { upscale: "fit" } },
  { id: "cut235+up2", opts: { threshold: 235, upscale: 2 } },
  { id: "otsu", opts: { threshold: "otsu" } },
  { id: "despeckle", opts: { despeckle: true } },
  { id: "despeckle+up2", opts: { despeckle: true, threshold: 235, upscale: 2 } },
];
/** A page whose mean confidence is at or above this is accepted without trying the other variants. */
export const AUTO_ACCEPT = 90;

/** Recognise each page image. One worker is reused for every page and always shut down. With "auto", a page the first variant reads at low confidence is
 * read again with the others and the most confident reading is kept; a clean page costs one pass. */
export async function ocrImagesDetailed(images: { num: number; png: Uint8Array }[], mode: OcrOptions = {}): Promise<OcrPage[]> {
  const { createWorker } = await import("tesseract.js");
  // The English model ships in node_modules (@tesseract.js-data/eng) so nothing is downloaded at run time.
  const langPath = path.join(process.cwd(), "node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int");
  const worker = await createWorker("eng", 1, { langPath, gzip: true, cachePath: os.tmpdir() });
  try {
    // Keep the gaps between words: a statement is columns, and the rules reader tells the year columns and the note column
    // apart by where the numbers sit, which is lost if Tesseract collapses the spaces.
    await worker.setParameters({ preserve_interword_spaces: "1" });
    const variants = mode === "auto" ? AUTO_VARIANTS : [{ id: "custom", opts: mode }];
    const pages: OcrPage[] = [];
    for (const img of images) {
      let best: OcrPage | null = null;
      for (const v of variants) {
        const { data } = await worker.recognize(Buffer.from(await enhanceForOcr(img.png, v.opts)));
        const page: OcrPage = { num: img.num, text: repairOcrNumbers(data.text), confidence: data.confidence ?? 0, variant: v.id };
        if (!best || page.confidence > best.confidence) best = page;
        if (best.confidence >= AUTO_ACCEPT) break;
      }
      pages.push(best!);
    }
    return pages;
  } finally {
    await worker.terminate();
  }
}

/** Page text only, for callers that do not need the confidence. */
export async function ocrImages(images: { num: number; png: Uint8Array }[], mode: OcrOptions = {}): Promise<PdfPage[]> {
  return (await ocrImagesDetailed(images, mode)).map((p) => ({ num: p.num, text: p.text }));
}
