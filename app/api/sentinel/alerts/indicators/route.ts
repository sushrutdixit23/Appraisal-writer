// Sentinel - the lender's own early-warning indicator list, so every alert carries the lender's indicator code and turnaround, not only Sentinel's.
//   GET   the caller's list
//   PUT   { csv }  replace the whole list from CSV (code,label,checks,tat_days; checks separated by |, a trailing * matches a prefix).
//         Alerts already raised keep the code and clock they were raised with.

import { NextResponse } from "next/server";
import { parseIndicatorCsv } from "../../../../sentinel/lib/alerts";
import { ALERTS_NOT_SET_UP, notSetUp } from "../../../../sentinel/lib/alertsServer";
import { authenticate, getAdmin, isFailure, rateLimitShared } from "../../../../sentinel/lib/server";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const MAX_CSV = 200_000;

export async function GET(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const { data, error } = await a.admin.from("sentinel_ews_indicators").select("code,label,checks,tat_days,active").eq("owner_id", who.userId).order("code");
  if (error) return notSetUp(error) ? NextResponse.json({ indicators: [], set_up: false }) : fail(error.message, 500);
  return NextResponse.json({ indicators: data ?? [], set_up: true });
}

export async function PUT(req: Request) {
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const who = await authenticate(req, a.admin);
  if (isFailure(who)) return who.error;
  const limited = await rateLimitShared(a.admin, who.userId, "alert-indicators", 20, 10 * 60_000);
  if (limited) return limited.error;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("The request body is not valid JSON.", 400); }
  if (typeof body.csv !== "string" || body.csv.length > MAX_CSV) return fail("Send the list as CSV text (code,label,checks,tat_days), at most 200 KB.", 400);
  const parsed = parseIndicatorCsv(body.csv);
  if (!parsed.ok) return NextResponse.json({ error: "The list has problems. Nothing was saved.", problems: parsed.errors }, { status: 400 });
  const del = await a.admin.from("sentinel_ews_indicators").delete().eq("owner_id", who.userId);
  if (del.error) return notSetUp(del.error) ? fail(ALERTS_NOT_SET_UP, 501) : fail(del.error.message, 500);
  if (parsed.indicators.length) {
    const ins = await a.admin.from("sentinel_ews_indicators").insert(parsed.indicators.map((i) => ({ ...i, owner_id: who.userId })));
    if (ins.error) return fail(ins.error.message, 500);
  }
  return NextResponse.json({ saved: parsed.indicators.length });
}
