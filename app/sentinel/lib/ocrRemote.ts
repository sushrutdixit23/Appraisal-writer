// Sentinel - an optional second OCR engine: any server that speaks the OpenAI-compatible chat-completions protocol with image input (for example a vision-
// language OCR model run behind SGLang or vLLM on a GPU machine you control). Off unless SENTINEL_OCR_URL is set, so by default nothing leaves this server.
// When it is set, the page images ARE sent to that address: point it only at a service you are allowed to send filings to.
//
// What comes back is text (often Markdown with tables). It goes through exactly the same rules reader as Tesseract's text and every figure is still marked
// low confidence: a model that reads pixels can misread a digit as easily as Tesseract can, and no footing check can tell a consistent misreading.
// This path has been tested against a fake server only; it has not been run against a real OCR model. Score it with the bake-off before trusting it.

import type { OcrPage } from "./ocr";

export type RemoteOcrConfig = { url: string; model: string; key: string | null; timeoutMs: number };

export const OCR_PROMPT = "Transcribe every line of this page exactly as printed, as plain text. Keep each table row on one line with its label first and its figures after it, in the same column order. Copy every digit, comma, bracket and decimal point exactly. Do not summarise, correct, translate or add anything.";

export function remoteConfigFromEnv(env: Record<string, string | undefined> = process.env): RemoteOcrConfig | null {
  const url = env.SENTINEL_OCR_URL?.trim();
  if (!url) return null;
  try { const u = new URL(url); if (u.protocol !== "https:" && u.protocol !== "http:") return null; } catch { return null; }
  return { url, model: env.SENTINEL_OCR_MODEL?.trim() || "ocr", key: env.SENTINEL_OCR_KEY?.trim() || null, timeoutMs: Math.max(5_000, Number(env.SENTINEL_OCR_TIMEOUT_MS) || 120_000) };
}

/** A model's Markdown becomes the column-spaced text the rules reader expects: table pipes become gaps, separator rows and emphasis marks go, and
 * a heading's hashes go. Figures are not touched. */
export function normaliseEngineText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => !/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l)) // | --- | --- | separator rows
    .map((l) => l.replace(/^\s*#{1,6}\s+/, "").replace(/\*\*|__/g, "").replace(/\s*\|\s*/g, "    ").replace(/^\s+(?=\S)/, (m) => (l.trimStart().startsWith("|") ? "" : m)).trimEnd())
    .join("\n");
}

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** One page at a time (a page's text is independent, and a GPU server batches by itself). Throws on any failure so the caller can fall back. */
export async function ocrRemote(images: { num: number; png: Uint8Array }[], cfg: RemoteOcrConfig, fetchImpl: FetchLike = fetch as FetchLike): Promise<OcrPage[]> {
  const pages: OcrPage[] = [];
  for (const img of images) {
    const res = await fetchImpl(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cfg.key ? { Authorization: `Bearer ${cfg.key}` } : {}) },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        max_tokens: 8192,
        messages: [{ role: "user", content: [{ type: "text", text: OCR_PROMPT }, { type: "image_url", image_url: { url: `data:image/png;base64,${Buffer.from(img.png).toString("base64")}` } }] }],
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
    if (!res.ok) throw new Error(`The OCR service answered ${res.status} for page ${img.num}.`);
    const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.trim() === "") throw new Error(`The OCR service returned no text for page ${img.num}.`);
    // confidence -1: the service does not report one, so nothing downstream may treat this page as "confident".
    pages.push({ num: img.num, text: normaliseEngineText(content), confidence: -1, variant: "remote" });
  }
  return pages;
}
