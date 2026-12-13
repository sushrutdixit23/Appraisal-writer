// Sentinel - documents: every report type Sentinel reads (see app/sentinel/lib/docs). NO MODEL IS CALLED HERE.
//
//   POST multipart (file, workspace_id, optional doc_type)   read the file and return a preview. Nothing is saved.
//   POST JSON { workspace_id, save: {...preview} }            save a preview the person has confirmed.
//   GET  ?workspace_id=                                       the company's documents, newest first.
//   GET  ?workspace_id=&document_id=                          one document's facts.
//   DELETE ?workspace_id=&document_id=                        remove a document and its facts.
//
// Only a company the caller created can take documents; a reference company is read-only. Before the migration
// (supabase/migrations/20261118000000_sentinel_documents.sql) is run, saving answers 501 and listing answers empty.

import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { dedupeFacts, isIsoDate, validateFact } from "../../../sentinel/lib/docs/facts";
import { toRawFile, RawFileError } from "../../../sentinel/lib/docs/rawFile";
import { detectDocType, docTypeById, DOC_TYPES } from "../../../sentinel/lib/docs/registry";
import { DocReadError, type DocFinding, type PeriodFact } from "../../../sentinel/lib/docs/types";
import { authenticate, getAdmin, isFailure, loadWorkspaceFor, rateLimitShared } from "../../../sentinel/lib/server";
import { MAX_FILE_BYTES } from "../../../sentinel/lib/upload";

export const runtime = "nodejs";
export const maxDuration = 300;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const notSetUp = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));
const NOT_SET_UP = "Documents are not set up on this database yet. Run supabase/migrations/20261118000000_sentinel_documents.sql in the Supabase SQL editor.";
const MAX_FACTS = 20_000;
const MAX_FINDINGS = 500;
const DOC_COLUMNS = "id,doc_type,file_name,sha256,period_start,period_end,reader_version,read_summary,created_at";
const FACT_COLUMNS = "period_start,period_end,grain,metric,dimension_type,dimension_key,value,unit,source_ref,confidence";

async function who(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a;
  const u = await authenticate(req, a.admin);
  if (isFailure(u)) return u;
  return { admin: a.admin, userId: u.userId };
}

export async function GET(req: Request) {
  const w = await who(req);
  if (isFailure(w)) return w.error;
  const url = new URL(req.url);
  const loaded = await loadWorkspaceFor(w.admin, w.userId, url.searchParams.get("workspace_id"), "read");
  if (isFailure(loaded)) return loaded.error;
  const docId = url.searchParams.get("document_id");
  if (docId) {
    const doc = await w.admin.from("sentinel_documents").select(DOC_COLUMNS).eq("workspace_id", loaded.workspace.id).eq("id", docId).maybeSingle();
    if (doc.error) return notSetUp(doc.error) ? fail("Document not found.", 404) : fail(doc.error.message, 500);
    if (!doc.data) return fail("Document not found.", 404);
    const facts = await w.admin.from("sentinel_period_facts").select(FACT_COLUMNS).eq("document_id", docId).order("period_end", { ascending: true }).limit(MAX_FACTS);
    if (facts.error) return fail(facts.error.message, 500);
    return NextResponse.json({ document: doc.data, facts: facts.data ?? [] });
  }
  const { data, error } = await w.admin.from("sentinel_documents").select(DOC_COLUMNS).eq("workspace_id", loaded.workspace.id).order("created_at", { ascending: false }).limit(500);
  if (error) return notSetUp(error) ? NextResponse.json({ documents: [], set_up: false, types: typeList() }) : fail(error.message, 500);
  return NextResponse.json({ documents: data ?? [], set_up: true, types: typeList() });
}

const typeList = () => DOC_TYPES.map((t) => ({ id: t.id, label: t.label, accepts: t.accepts, import_via: t.importVia ?? null }));

export async function POST(req: Request) {
  const w = await who(req);
  if (isFailure(w)) return w.error;
  const contentType = req.headers.get("content-type") ?? "";
  return contentType.includes("application/json") ? save(req, w.admin, w.userId) : preview(req, w.admin, w.userId);
}

async function preview(req: Request, admin: Parameters<typeof loadWorkspaceFor>[0], userId: string) {
  const limited = await rateLimitShared(admin, userId, "documents-read", 60, 10 * 60_000);
  if (limited) return limited.error;
  let form: FormData;
  try { form = await req.formData(); } catch { return fail("Could not read the upload.", 400); }
  const loaded = await loadWorkspaceFor(admin, userId, form.get("workspace_id"), "write");
  if (isFailure(loaded)) return loaded.error;
  const file = form.get("file");
  if (!(file instanceof File)) return fail("No file uploaded.", 400);
  if (file.size > MAX_FILE_BYTES) return fail("That file is larger than the 100MB limit.", 413);
  const buffer = Buffer.from(await file.arrayBuffer());
  let raw;
  try { raw = await toRawFile(buffer, file.name.slice(0, 200), file.type); } catch (e) {
    if (e instanceof RawFileError) return fail(e.message, e.status);
    throw e;
  }
  const forced = typeof form.get("doc_type") === "string" ? String(form.get("doc_type")) : "";
  let type = forced ? docTypeById(forced) : undefined;
  if (forced && !type) return fail("That report type is not one Sentinel reads.", 400);
  if (type && !type.accepts.includes(raw.kind)) return fail(`${type.label} cannot be read from a .${raw.kind} file.`, 400);
  if (!type) {
    const d = detectDocType(raw);
    if (d.status === "unknown") return NextResponse.json({ status: "unknown", error: "Sentinel did not recognise this document. Choose its type and try again.", types: typeList() }, { status: 422 });
    if (d.status === "ambiguous") return NextResponse.json({ status: "ambiguous", candidates: d.candidates }, { status: 409 });
    type = d.type;
  }
  if (type.importVia) return NextResponse.json({ status: "elsewhere", doc_type: type.id, error: `This looks like ${type.label.toLowerCase()}. Read it on ${type.importVia}, where it becomes statements.` }, { status: 409 });
  let read;
  try { read = await type.read(raw, { fyStartMonth: loaded.workspace.fiscal_year_start_month ?? 4, pan: null }); } catch (e) {
    if (e instanceof DocReadError) return NextResponse.json({ status: "unreadable", doc_type: type.id, error: e.message }, { status: 422 });
    throw e;
  }
  return NextResponse.json({
    status: "preview",
    file_name: raw.filename,
    sha256: createHash("sha256").update(buffer).digest("hex"),
    doc_label: type.label,
    ...read,
    facts: dedupeFacts(read.facts),
  });
}

const asFindings = (v: unknown): DocFinding[] =>
  Array.isArray(v)
    ? v.slice(0, MAX_FINDINGS).filter((f) => f && typeof f === "object" && typeof (f as DocFinding).id === "string" && typeof (f as DocFinding).title === "string").map((f) => {
        const x = f as DocFinding;
        return { id: x.id.slice(0, 80), state: x.state, severity: x.severity, title: x.title.slice(0, 300), detail: String(x.detail ?? "").slice(0, 2000), source_ref: x.source_ref ? String(x.source_ref).slice(0, 300) : null, ...(x.threshold_note ? { threshold_note: String(x.threshold_note).slice(0, 120) } : {}) };
      })
    : [];

async function save(req: Request, admin: Parameters<typeof loadWorkspaceFor>[0], userId: string) {
  const limited = await rateLimitShared(admin, userId, "documents-save", 60, 10 * 60_000);
  if (limited) return limited.error;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  const loaded = await loadWorkspaceFor(admin, userId, body.workspace_id, "write");
  if (isFailure(loaded)) return loaded.error;
  const s = (body.save ?? null) as Record<string, unknown> | null;
  if (!s || typeof s !== "object") return fail("Send the preview to save as `save`.", 400);
  const type = typeof s.doc_type === "string" ? docTypeById(s.doc_type) : undefined;
  if (!type) return fail("That report type is not one Sentinel reads.", 400);
  if (type.importVia) return fail(`Save ${type.label.toLowerCase()} on ${type.importVia}.`, 409);
  const sha = typeof s.sha256 === "string" && /^[0-9a-f]{64}$/.test(s.sha256) ? s.sha256 : null;
  if (!sha) return fail("The preview's sha256 is missing.", 400);
  const fileName = typeof s.file_name === "string" && s.file_name.trim() ? s.file_name.trim().slice(0, 200) : null;
  if (!fileName) return fail("The preview's file_name is missing.", 400);
  if (!Array.isArray(s.facts)) return fail("The preview has no facts list.", 400);
  if (s.facts.length > MAX_FACTS) return fail(`At most ${MAX_FACTS} facts per document.`, 413);
  const facts: PeriodFact[] = [];
  for (const raw of s.facts) {
    const v = validateFact(raw);
    if (!v.ok) return fail(v.error, 400);
    facts.push(v.fact);
  }
  const clean = dedupeFacts(facts);
  const ends = clean.map((f) => f.period_end).sort();
  const starts = clean.map((f) => f.period_start).sort();
  const docRow = {
    workspace_id: loaded.workspace.id,
    owner_id: userId,
    doc_type: type.id,
    file_name: fileName,
    sha256: sha,
    period_start: isIsoDate(s.period_start) ? s.period_start : starts[0] ?? null,
    period_end: isIsoDate(s.period_end) ? s.period_end : ends[ends.length - 1] ?? null,
    reader_version: type.version,
    read_summary: {
      summary: s.summary && typeof s.summary === "object" ? s.summary : {},
      findings: asFindings(s.findings),
      coverage: s.coverage && typeof s.coverage === "object" ? s.coverage : { periods: [], not_read: [] },
      notes: Array.isArray(s.notes) ? s.notes.slice(0, 50).map((n) => String(n).slice(0, 500)) : [],
    },
  };
  const dup = await admin.from("sentinel_documents").select("id").eq("workspace_id", loaded.workspace.id).eq("sha256", sha).eq("doc_type", type.id).maybeSingle();
  if (dup.error) return notSetUp(dup.error) ? fail(NOT_SET_UP, 501) : fail(dup.error.message, 500);
  if (dup.data) return NextResponse.json({ error: "This file is already saved for this company.", document_id: (dup.data as { id: string }).id }, { status: 409 });
  const ins = await admin.from("sentinel_documents").insert(docRow).select("id").single();
  if (ins.error) return notSetUp(ins.error) ? fail(NOT_SET_UP, 501) : fail(ins.error.message, 500);
  const documentId = (ins.data as { id: string }).id;
  for (let i = 0; i < clean.length; i += 1000) {
    const chunk = clean.slice(i, i + 1000).map((f) => ({ ...f, workspace_id: loaded.workspace.id, document_id: documentId }));
    const r = await admin.from("sentinel_period_facts").insert(chunk);
    if (r.error) {
      // Never leave a document without its facts.
      await admin.from("sentinel_documents").delete().eq("id", documentId);
      return fail(r.error.message, 500);
    }
  }
  return NextResponse.json({ status: "saved", document_id: documentId, facts: clean.length }, { status: 201 });
}

export async function DELETE(req: Request) {
  const w = await who(req);
  if (isFailure(w)) return w.error;
  const url = new URL(req.url);
  const loaded = await loadWorkspaceFor(w.admin, w.userId, url.searchParams.get("workspace_id"), "write");
  if (isFailure(loaded)) return loaded.error;
  const docId = url.searchParams.get("document_id");
  if (!docId) return fail("Say which document to remove.", 400);
  const found = await w.admin.from("sentinel_documents").select("id").eq("workspace_id", loaded.workspace.id).eq("id", docId).maybeSingle();
  if (found.error) return notSetUp(found.error) ? fail("Document not found.", 404) : fail(found.error.message, 500);
  if (!found.data) return fail("Document not found.", 404);
  // Facts go with the document (on delete cascade); deleted here too so a database without the cascade stays clean.
  const f = await w.admin.from("sentinel_period_facts").delete().eq("document_id", docId);
  if (f.error) return fail(f.error.message, 500);
  const d = await w.admin.from("sentinel_documents").delete().eq("id", docId).eq("workspace_id", loaded.workspace.id);
  if (d.error) return fail(d.error.message, 500);
  return NextResponse.json({ status: "removed" });
}
