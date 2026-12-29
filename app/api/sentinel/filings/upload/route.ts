// Sentinel - load outside signals from a file: a credit rating rationale (PDF) or a company's exchange announcements (CSV). Each is read by rules
// (lib/ratingRationale.ts, lib/announcementsFile.ts), and what it amounts to is stored as filings and raised on the alert desk, exactly as the watcher does.
// The file itself is not kept.

import { NextResponse } from "next/server";
// Before pdf-parse itself, as in the other PDF routes: it embeds the worker so serverless functions do not crash looking for it.
import "pdf-parse/worker";
import { PDFParse } from "pdf-parse";
import { readAnnouncementsCsv } from "../../../../sentinel/lib/announcementsFile";
import { storeFilings } from "../../../../sentinel/lib/filingWatch";
import { rationaleFiling, readRationale } from "../../../../sentinel/lib/ratingRationale";
import { authenticate, getAdmin, isFailure, loadWorkspaceFor, rateLimitShared } from "../../../../sentinel/lib/server";

export const runtime = "nodejs";
const MAX = 10 * 1024 * 1024;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "filings-upload", 20, 10 * 60_000);
  if (limited) return limited.error;
  let form: FormData;
  try { form = await req.formData(); } catch { return fail("Could not read the upload.", 400); }
  const loaded = await loadWorkspaceFor(a.admin, who.userId, form.get("workspace_id"), "write");
  if (isFailure(loaded)) return loaded.error;
  const file = form.get("file");
  if (!(file instanceof File)) return fail("No file uploaded.", 400);
  if (file.size > MAX) return fail("That file is larger than the 10MB limit.", 413);
  const buffer = Buffer.from(await file.arrayBuffer());
  const name = file.name.slice(0, 200);
  const isPdf = buffer.subarray(0, 5).toString("latin1") === "%PDF-";

  let filings, summary: string;
  if (isPdf) {
    const parser = new PDFParse({ data: buffer });
    let text: string;
    try { text = (await parser.getText()).pages.map((p) => p.text).join("\n"); } catch { await parser.destroy(); return fail("Could not read this PDF.", 400); }
    await parser.destroy();
    const r = readRationale(text);
    if (!r.agency && r.moves.length === 0) return fail("This does not look like a credit rating rationale: no agency and no rating was found in it.", 422);
    const f = rationaleFiling(r, name);
    filings = f ? [f] : [];
    summary = `${r.agency ?? "An agency"}${r.date ? `, ${r.date}` : ""}: ${r.moves.length} rating${r.moves.length === 1 ? "" : "s"} read${r.liquidity ? `, liquidity ${r.liquidity}` : ""}. ${f ? f.headline : "Nothing adverse: the ratings were reaffirmed, assigned or raised."}`;
  } else {
    const r = readAnnouncementsCsv(buffer.toString("utf8"));
    if (r.error) return fail(r.error, 422);
    filings = r.filings;
    summary = `${r.rows} announcement${r.rows === 1 ? "" : "s"} read; ${r.filings.length} ${r.filings.length === 1 ? "is a risk event" : "are risk events"} (default, insolvency, auditor resigned, results delayed, investigation, rating cut, pledge, key people resigning).`;
  }
  const stored = await storeFilings(a.admin, { id: loaded.workspace.id, owner_id: loaded.workspace.owner_id }, filings, "upload", new Date());
  if (stored.not_set_up) return fail("The filing watcher is not set up on this database yet. Run the Sentinel migrations bundle in the Supabase SQL editor.", 501);
  return NextResponse.json({ summary, found: filings.length, stored: stored.stored, alerts_raised: stored.alerts_raised, failed: stored.failed });
}
