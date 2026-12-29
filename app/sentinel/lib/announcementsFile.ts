// Sentinel - a company's exchange announcements loaded from a file, for when the filing watcher cannot reach BSE from the server (BSE refuses some hosts).
// BSE's and NSE's announcement pages both offer a download; any CSV with a subject or headline column and a date column is read. Each row is put through the
// same wording rules as the live feed (filings.ts classifyRisk), so a file and the feed raise the same events.

import { createHash } from "node:crypto";
import { classifyRisk, type Filing } from "./filings";
import { splitCsv } from "./portfolio";

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** "29-12-2026 18:30:00", "29/12/2026", "2026-12-29T18:30", "29-Dec-2026 18:30", "29 Dec 2026": the ISO date and time, or null. Day first, as Indian exchanges print it. */
export function announcementDate(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? "00"}:${m[5] ?? "00"}:00`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T${(m[4] ?? "00").padStart(2, "0")}:${m[5] ?? "00"}:00`;
  m = /^(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s,]+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(t);
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}T${(m[4] ?? "00").padStart(2, "0")}:${m[5] ?? "00"}:00`;
  return null;
}

export type AnnouncementsRead = { rows: number; filings: Filing[]; error?: string };

/** The risk events in an announcements CSV, one filing per row that the wording rules recognise. Results and other routine rows are counted, not kept. */
export function readAnnouncementsCsv(text: string): AnnouncementsRead {
  const lines = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return { rows: 0, filings: [], error: "The file has no rows." };
  const head = splitCsv(lines[0]).map((h) => h.trim().toLowerCase());
  const textCols = head.map((h, i) => (/subject|headline|announcement|news|details|description|purpose|category/.test(h) ? i : -1)).filter((i) => i >= 0);
  const dateCol = head.findIndex((h) => /broadcast|date|time|dissemination/.test(h));
  if (textCols.length === 0 || dateCol < 0) return { rows: lines.length - 1, filings: [], error: "No subject or headline column and date column were found in the first row." };
  const filings: Filing[] = [];
  for (const line of lines.slice(1)) {
    const c = splitCsv(line);
    const words = textCols.map((i) => c[i] ?? "").join(" ").replace(/\s+/g, " ").trim();
    const when = announcementDate(c[dateCol] ?? "");
    const kind = words ? classifyRisk(words) : null;
    if (!kind || !when) continue;
    const id = createHash("sha256").update(`${when}|${words}`).digest("hex").slice(0, 24);
    filings.push({ external_id: `file-${id}`, kind, headline: words.slice(0, 400), filed_at: when, url: null });
  }
  return { rows: lines.length - 1, filings };
}
