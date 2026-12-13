// Sentinel - look for new results and annual-report filings of every company that has a BSE scrip code. Runs daily
// (vercel.json); the digest then lists what it stored. A refusal or an unreadable reply from BSE is reported in this
// route's response, per company, so the first scheduled run shows whether the feed is reachable from the host.

import { NextResponse } from "next/server";
import { cronAuthorised, cronRefusal } from "../../../../sentinel/lib/cron";
import { buildAlerts, sendAlerts, type AlertSend } from "../../../../sentinel/lib/filingAlerts";
import { watchFilings } from "../../../../sentinel/lib/filingWatch";
import { getAdmin, isFailure } from "../../../../sentinel/lib/server";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(req: Request) {
  if (!cronAuthorised(req)) return cronRefusal();
  const a = getAdmin();
  if (isFailure(a)) return a.error;
  const { data, error } = await a.admin.from("sentinel_workspaces").select("id,bse_code,owner_id,is_public_reference,company_name");
  if (error) return NextResponse.json({ checked: 0, stored: 0, note: "No BSE codes are stored yet (run the market-feed migration)." });
  // Reference companies are context, not coverage: only companies someone owns are watched.
  const targets = (data ?? []).filter((w) => w.bse_code && w.owner_id && !w.is_public_reference).map((w) => ({ id: w.id as string, bse_code: w.bse_code as string, owner_id: w.owner_id as string }));
  const result = await watchFilings(a.admin, targets);

  // Email the owners about what was stored on this run. Only when a mail key and a sender address are both set; otherwise the filings still reach the digest.
  const key = process.env.RESEND_API_KEY, from = process.env.SENTINEL_ALERT_FROM;
  const fresh = result.fresh ?? [];
  const { fresh: _omit, ...rest } = result;
  void _omit;
  if (fresh.length === 0) return NextResponse.json({ ...rest, email: { sent: 0, note: "No new filings this run." } });
  if (!key || !from) return NextResponse.json({ ...rest, email: { sent: 0, note: "RESEND_API_KEY and SENTINEL_ALERT_FROM are not both set, so no email was sent; the digest still lists the filings." } });
  const owners = new Map((data ?? []).map((w) => [w.id as string, { owner_id: w.owner_id as string | null, company_name: (w as { company_name?: string }).company_name ?? "A company you cover" }]));
  const send: AlertSend = async (mail) => {
    const res = await fetch("https://api.resend.com/emails", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, text: mail.text }), signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`mail service answered ${res.status}`);
  };
  const email = await sendAlerts(buildAlerts(fresh, owners, process.env.NEXT_PUBLIC_APP_URL ?? null), async (uid) => {
    const u = await a.admin.auth.admin.getUserById(uid);
    return u.data.user?.email ?? null;
  }, send);
  return NextResponse.json({ ...rest, email });
}
