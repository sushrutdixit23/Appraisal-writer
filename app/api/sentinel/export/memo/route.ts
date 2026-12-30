// Sentinel - the forensic memo as a Word file: the latest annual report's findings, in reading order, each with its PDF page and the words as printed.
// Built on the server from the same function the project page's "Read first" card uses (buildReadingBrief), so it can never say what the page would not.
// The covenants are the caller's own.

import { NextResponse } from "next/server";
import type { CovenantRow } from "../../../../sentinel/lib/covenants";
import type { Decision } from "../../../../sentinel/lib/findingDecisions";
import { parseChargeCsv } from "../../../../sentinel/lib/mcaCharges";
import { parsePolicy } from "../../../../sentinel/lib/memoParts";
import { renderEarningsNoteDocx } from "../../../../sentinel/lib/earningsNoteDocx";
import { buildForensicMemo } from "../../../../sentinel/lib/forensicMemo";
import { authenticate, getAdmin, isFailure, loadWorkspaceFor, rateLimitShared, safeFilename } from "../../../../sentinel/lib/server";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function POST(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "forensic-memo", 20, 10 * 60_000);
  if (limited) return limited.error;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  const loaded = await loadWorkspaceFor(a.admin, who.userId, body.workspace_id, "read");
  if (isFailure(loaded)) return loaded.error;
  const workspace = loaded.workspace;

  const stmts = await a.admin.from("sentinel_statements").select("*").eq("workspace_id", workspace.id);
  if (stmts.error) return fail(stmts.error.message, 500);
  // The caller's own covenants. The table may not exist yet (migrations are run by hand): the memo is written without them.
  const cov = await a.admin.from("sentinel_covenants").select("id,workspace_id,name,metric,comparator,limit_value,next_test_date,notes").eq("workspace_id", workspace.id).eq("owner_id", who.userId);
  const missing = !!cov.error && (cov.error.code === "42P01" || cov.error.code === "PGRST205" || /does not exist|schema cache/i.test(cov.error.message ?? ""));
  if (cov.error && !missing) return fail(cov.error.message, 500);
  const covenants = ((cov.data ?? []) as Record<string, unknown>[]).map((r) => ({ ...r, limit_value: Number(r.limit_value) })) as unknown as CovenantRow[];

  // An optional lender policy. A malformed one is refused with the reasons, not quietly ignored: a memo that skips the rules it was asked to apply would look like a clean one.
  let policy = null;
  if (body.policy != null) {
    const parsed = parsePolicy(body.policy);
    if (!parsed.policy) return fail(`The lender policy was not used: ${parsed.errors.join(" ")}`, 400);
    policy = parsed.policy;
  }
  // An optional charge list (CSV text the analyst downloaded from MCA). Refused with the reasons when it cannot be read, for the same reason as the policy.
  let charges = null;
  if (typeof body.charges_csv === "string" && body.charges_csv.trim() !== "") {
    if (body.charges_csv.length > 500_000) return fail("The charge list is larger than 500 KB; load the open charges only.", 413);
    const parsed = parseChargeCsv(body.charges_csv);
    if (parsed.errors.length > 0 || parsed.charges.length === 0) return fail(`The charge list was not used: ${parsed.errors.join(" ")}`, 400);
    charges = parsed.charges;
  }
  // The caller's own keep / dismiss decisions. The table may not exist yet: the memo is then written without them.
  // With the review columns (migration 20261230100000), a dismissal no checker has agreed with is printed as proposed. Without them, as before.
  let dec: { data: unknown[] | null; error: { code?: string; message: string } | null } = await a.admin.from("sentinel_finding_decisions").select("finding_key,title,decision,reason,decided_at,review_status,checker_note,checked_at").eq("workspace_id", workspace.id).eq("owner_id", who.userId);
  if (dec.error && (dec.error.code === "42703" || /review_status|checker_note|checked_at/.test(dec.error.message))) dec = await a.admin.from("sentinel_finding_decisions").select("finding_key,title,decision,reason,decided_at").eq("workspace_id", workspace.id).eq("owner_id", who.userId);
  const decisions = dec.error ? null : ((dec.data ?? []) as Decision[]);
  // How often a figure was edited after import. The log table may not exist yet; the memo then says the log was not available.
  const log = await a.admin.from("sentinel_statement_changes").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id);
  const changes_logged = log.error ? null : log.count ?? 0;

  const memo = buildForensicMemo(workspace, (stmts.data ?? []) as never, covenants, new Date().toISOString().slice(0, 10), { policy, changes_logged, charges, decisions });
  if (!memo) return fail("This company has no annual statement on file, so there is no report to write a memo about.", 404);
  const bytes = await renderEarningsNoteDocx(memo);
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": DOCX_TYPE,
      "Content-Disposition": `attachment; filename="${safeFilename(workspace.company_name)}_forensic_memo.docx"`,
      "Cache-Control": "no-store",
    },
  });
}
