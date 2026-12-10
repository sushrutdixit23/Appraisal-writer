// Sentinel - the one place the browser's saves go for everything except statements (those use /api/sentinel/statement).
//
// The browser used to write these tables itself with the public key, which only row-level security could police, and that is
// written but not applied. Every write now arrives here, where the caller is identified from their token and must own the
// company (a public reference company is read-only); only named fields can be written, and timestamps are set here, not trusted
// from the page. With no browser writes left, the database's browser policies can be read-only.
//
// POST { op, ... } with one of:
//   workspace.create            company_name, sector, industry?, fiscal_year_start_month?, currency_unit?, comparison_basis?
//   workspace.update            workspace_id, patch { company_name, sector, industry, fiscal_year_start_month, comparison_basis,
//                                                     market_price, market_price_as_of, ticker, bse_code }
//   workspace.delete            workspace_id, confirm_name (must equal the company's name)
//   investigation.update        investigation_id, action: approve | edit | reject | archive | reopen, text?, reviewer_notes?
//   recommendation.decide       recommendation_id, decision: approve | reject | implement
//   review_cycle.create         workspace_id, label, period_type
//   review_cycle.advance        cycle_id

import { NextResponse } from "next/server";
import { getSectorConfig } from "../../../sentinel/lib/config";
import { BASES } from "../../../sentinel/lib/fields";
import { nextStatus } from "../../../sentinel/lib/reviewCycle";
import { authenticate, getAdmin, isFailure, loadWorkspaceFor } from "../../../sentinel/lib/server";
import { normaliseUnit } from "../../../sentinel/lib/units";
import type { ReviewCycle, ReviewCyclePeriodType, Workspace } from "../../../sentinel/lib/types";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const SYMBOL = /^[A-Za-z0-9&._-]{1,20}$/;
const isText = (v: unknown): v is string => typeof v === "string";
const clean = (v: unknown, max: number): string | null => (isText(v) && v.trim() ? v.trim().slice(0, max) : null);
const CYCLE_TYPES: ReviewCyclePeriodType[] = ["monthly", "quarterly", "annual"];

export async function POST(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const { admin } = a;
  const who = await authenticate(req, admin);
  if (isFailure(who)) return who.error;
  const userId = who.userId;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return fail("The request body is not valid JSON.", 400);
  }
  if (!body || typeof body !== "object") return fail("Missing request.", 400);
  const now = new Date().toISOString();

  switch (body.op) {
    case "workspace.create": {
      const name = clean(body.company_name, 120);
      const sector = isText(body.sector) ? body.sector : "";
      if (!name || !sector) return fail("Provide company_name and sector.", 400);
      try {
        getSectorConfig(sector);
      } catch (e) {
        return fail(e instanceof Error ? e.message : "Invalid sector.", 400);
      }
      const basis = body.comparison_basis ?? "consolidated";
      if (!(BASES as readonly unknown[]).includes(basis)) return fail('comparison_basis must be "standalone" or "consolidated".', 400);
      const fyStart = body.fiscal_year_start_month ?? 4;
      if (!Number.isInteger(fyStart) || (fyStart as number) < 1 || (fyStart as number) > 12) return fail("fiscal_year_start_month must be a month number from 1 to 12.", 400);
      const unit = body.currency_unit == null ? "INR_CRORE" : normaliseUnit(String(body.currency_unit));
      if (!unit) return fail("currency_unit is not a recognised reporting unit.", 400);
      const { data, error } = await admin
        .from("sentinel_workspaces")
        .insert({ owner_id: userId, company_name: name, sector, industry: clean(body.industry, 80), is_public_reference: false, fiscal_year_start_month: fyStart, currency: "INR", currency_unit: unit, comparison_basis: basis })
        .select()
        .single();
      if (error || !data) return fail(error?.message ?? "Could not create the project.", 500);
      return NextResponse.json({ workspace: data as Workspace });
    }

    case "workspace.update": {
      const loaded = await loadWorkspaceFor(admin, userId, body.workspace_id, "write");
      if (isFailure(loaded)) return loaded.error;
      const p = body.patch && typeof body.patch === "object" && !Array.isArray(body.patch) ? (body.patch as Record<string, unknown>) : null;
      if (!p) return fail("Provide a patch.", 400);
      const patch: Record<string, unknown> = {};
      if ("company_name" in p) {
        const n = clean(p.company_name, 120);
        if (!n) return fail("A project needs a name.", 400);
        patch.company_name = n;
      }
      if ("sector" in p) {
        try {
          getSectorConfig(String(p.sector));
        } catch (e) {
          return fail(e instanceof Error ? e.message : "Invalid sector.", 400);
        }
        patch.sector = p.sector;
      }
      if ("industry" in p) patch.industry = clean(p.industry, 80);
      if ("fiscal_year_start_month" in p) {
        if (!Number.isInteger(p.fiscal_year_start_month) || (p.fiscal_year_start_month as number) < 1 || (p.fiscal_year_start_month as number) > 12) return fail("fiscal_year_start_month must be a month number from 1 to 12.", 400);
        patch.fiscal_year_start_month = p.fiscal_year_start_month;
      }
      if ("comparison_basis" in p) {
        if (!(BASES as readonly unknown[]).includes(p.comparison_basis)) return fail('comparison_basis must be "standalone" or "consolidated".', 400);
        patch.comparison_basis = p.comparison_basis;
      }
      if ("market_price" in p) {
        if (p.market_price !== null && !(typeof p.market_price === "number" && Number.isFinite(p.market_price) && p.market_price >= 0)) return fail("market_price must be a number of zero or more, or empty.", 400);
        patch.market_price = p.market_price;
      }
      if ("market_price_as_of" in p) {
        if (p.market_price_as_of !== null && !(isText(p.market_price_as_of) && !Number.isNaN(Date.parse(p.market_price_as_of)))) return fail("market_price_as_of must be a date, or empty.", 400);
        patch.market_price_as_of = p.market_price_as_of;
      }
      for (const key of ["ticker", "bse_code"] as const) {
        if (key in p) {
          const v = p[key] == null ? "" : String(p[key]).trim();
          if (v !== "" && !SYMBOL.test(v)) return fail("Exchange symbols use letters, digits and & . _ - only, with no spaces.", 400);
          patch[key] = v || null;
        }
      }
      if (Object.keys(patch).length === 0) return fail("Nothing to change.", 400);
      const { error } = await admin.from("sentinel_workspaces").update(patch).eq("id", loaded.workspace.id);
      if (error) return fail(error.message, 500);
      return NextResponse.json({ status: "updated", workspace_id: loaded.workspace.id });
    }

    case "workspace.delete": {
      const loaded = await loadWorkspaceFor(admin, userId, body.workspace_id, "write");
      if (isFailure(loaded)) return loaded.error;
      if (body.confirm_name !== loaded.workspace.company_name) return fail("Type the project name exactly to confirm deletion.", 400);
      // Children before the parent, stopping at the first failure so a half-deleted project is never left behind without saying which step stopped.
      const steps: [string, string][] = [
        ["recommendations", "sentinel_recommendations"],
        ["investigations", "sentinel_investigations"],
        ["periods", "sentinel_statements"],
        ["review cycles", "sentinel_review_cycles"],
      ];
      for (const [label, table] of steps) {
        const { error } = await admin.from(table).delete().eq("workspace_id", loaded.workspace.id);
        if (error) return fail(`Could not delete the project's ${label}: ${error.message}. Nothing after this step was deleted; try again.`, 500);
      }
      const { error } = await admin.from("sentinel_workspaces").delete().eq("id", loaded.workspace.id);
      if (error) return fail(`The project's data was deleted but the project itself could not be: ${error.message}`, 500);
      return NextResponse.json({ status: "deleted", workspace_id: loaded.workspace.id });
    }

    case "investigation.update": {
      const { data: inv, error: readError } = await admin.from("sentinel_investigations").select("id, workspace_id, ai_narrative").eq("id", String(body.investigation_id ?? "")).maybeSingle();
      if (readError) return fail(readError.message, 500);
      if (!inv) return fail("Investigation not found.", 404);
      const loaded = await loadWorkspaceFor(admin, userId, inv.workspace_id, "write");
      if (isFailure(loaded)) return loaded.error;
      const notes = isText(body.reviewer_notes) && body.reviewer_notes.trim() ? body.reviewer_notes.slice(0, 4000) : null;
      let update: Record<string, unknown>;
      switch (body.action) {
        case "approve": {
          if (!isText(body.text) || !body.text.trim()) return fail("There is no narrative to approve.", 400);
          update = { status: body.text === inv.ai_narrative ? "approved" : "edited", final_narrative: body.text, reviewer_notes: notes, updated_at: now };
          break;
        }
        case "reject":
          update = { status: "rejected", final_narrative: null, reviewer_notes: notes, updated_at: now };
          break;
        case "archive":
          update = { status: "archived", archived_at: now };
          break;
        case "reopen":
          update = { status: "pending", final_narrative: null, archived_at: null, updated_at: now };
          break;
        default:
          return fail("action must be approve, reject, archive or reopen.", 400);
      }
      const { error } = await admin.from("sentinel_investigations").update(update).eq("id", inv.id);
      if (error) return fail(error.message, 500);
      return NextResponse.json({ status: "updated", investigation_id: inv.id });
    }

    case "recommendation.decide": {
      const { data: rec, error: readError } = await admin.from("sentinel_recommendations").select("id, workspace_id").eq("id", String(body.recommendation_id ?? "")).maybeSingle();
      if (readError) return fail(readError.message, 500);
      if (!rec) return fail("Recommendation not found.", 404);
      const loaded = await loadWorkspaceFor(admin, userId, rec.workspace_id, "write");
      if (isFailure(loaded)) return loaded.error;
      const status = body.decision === "approve" ? "approved" : body.decision === "reject" ? "rejected" : body.decision === "implement" ? "implemented" : null;
      if (!status) return fail("decision must be approve, reject or implement.", 400);
      const { error } = await admin.from("sentinel_recommendations").update({ status, updated_at: now }).eq("id", rec.id);
      if (error) return fail(error.message, 500);
      return NextResponse.json({ status: "updated", recommendation_id: rec.id });
    }

    case "review_cycle.create": {
      const loaded = await loadWorkspaceFor(admin, userId, body.workspace_id, "write");
      if (isFailure(loaded)) return loaded.error;
      const label = clean(body.label, 120);
      if (!label) return fail("Give this review a label.", 400);
      if (!CYCLE_TYPES.includes(body.period_type as ReviewCyclePeriodType)) return fail("period_type must be monthly, quarterly or annual.", 400);
      const { data, error } = await admin
        .from("sentinel_review_cycles")
        .insert({ workspace_id: loaded.workspace.id, label, period_type: body.period_type, status: "draft", created_by: userId })
        .select()
        .single();
      if (error || !data) return fail(error?.message ?? "Could not create the review.", 500);
      return NextResponse.json({ cycle: data as ReviewCycle });
    }

    case "review_cycle.advance": {
      const { data: cycle, error: readError } = await admin.from("sentinel_review_cycles").select("*").eq("id", String(body.cycle_id ?? "")).maybeSingle();
      if (readError) return fail(readError.message, 500);
      if (!cycle) return fail("Review cycle not found.", 404);
      const loaded = await loadWorkspaceFor(admin, userId, cycle.workspace_id, "write");
      if (isFailure(loaded)) return loaded.error;
      const next = nextStatus((cycle as ReviewCycle).status);
      if (!next) return fail("This review is already closed.", 409);
      const patch: Record<string, unknown> = { status: next };
      // Reaching Approved stamps closed_at; a cycle that jumps straight to Closed is stamped there too.
      if ((next === "approved" || next === "closed") && !(cycle as ReviewCycle).closed_at) patch.closed_at = now;
      const { data, error } = await admin.from("sentinel_review_cycles").update(patch).eq("id", cycle.id).select().single();
      if (error || !data) return fail(error?.message ?? "Could not advance the review.", 500);
      return NextResponse.json({ cycle: data as ReviewCycle });
    }

    default:
      return fail("Unknown operation.", 400);
  }
}
