// Sentinel - the email that says "a company you cover has filed". It lists only what the watcher stored on this run (filingWatch.ts), one email per person,
// with the headline as the exchange printed it and a link to the filing. It reads nothing from the filing and says nothing about what is in it.
//
// Sending is injected so the message and the grouping can be tested without a mail service. The cron route supplies a sender only when RESEND_API_KEY and
// SENTINEL_ALERT_FROM are both set; otherwise it does nothing and says so.

import type { NewFiling } from "./filingWatch";

export type AlertSend = (mail: { to: string; subject: string; text: string }) => Promise<void>;
export type Alert = { user_id: string; subject: string; text: string; count: number };

const KIND_LABEL: Record<string, string> = { results: "Results", annual_report: "Annual report" };

/** One alert per owner, for the companies they own that have a new filing. Companies with no owner (reference data) never produce one. */
export function buildAlerts(fresh: NewFiling[], owners: Map<string, { owner_id: string | null; company_name: string }>, appUrl: string | null): Alert[] {
  const byUser = new Map<string, Map<string, NewFiling[]>>();
  for (const f of fresh) {
    const w = owners.get(f.workspace_id);
    if (!w?.owner_id) continue;
    const perCompany = byUser.get(w.owner_id) ?? new Map<string, NewFiling[]>();
    perCompany.set(f.workspace_id, [...(perCompany.get(f.workspace_id) ?? []), f]);
    byUser.set(w.owner_id, perCompany);
  }
  return [...byUser.entries()].map(([user_id, companies]) => {
    const lines: string[] = [];
    let count = 0;
    for (const [wid, fs] of companies) {
      const name = owners.get(wid)!.company_name;
      lines.push(name);
      for (const f of fs) {
        count++;
        lines.push(`  - ${KIND_LABEL[f.kind] ?? f.kind}${f.filed_at ? `, ${f.filed_at.slice(0, 10)}` : ""}: ${f.headline}${f.url ? `\n    ${f.url}` : ""}`);
      }
      if (appUrl) lines.push(`  Open in Sentinel: ${appUrl.replace(/\/$/, "")}/sentinel/projects/${wid}`);
      lines.push("");
    }
    const names = [...companies.keys()].map((id) => owners.get(id)!.company_name);
    const subject = `${count} new filing${count === 1 ? "" : "s"}: ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` and ${names.length - 2} more` : ""}`;
    return { user_id, subject, count, text: `${lines.join("\n").trim()}\n\nThis is a notice that a filing exists. Sentinel has not read it. Open the filing before relying on anything about it.` };
  });
}

/** Sends each alert to the address `emailOf` finds; a person with no address, or a send that fails, is reported and does not stop the rest. */
export async function sendAlerts(alerts: Alert[], emailOf: (userId: string) => Promise<string | null>, send: AlertSend): Promise<{ sent: number; failed: string[] }> {
  let sent = 0;
  const failed: string[] = [];
  for (const a of alerts) {
    try {
      const to = await emailOf(a.user_id);
      if (!to) { failed.push(`${a.user_id}: no email address on the account`); continue; }
      await send({ to, subject: a.subject, text: a.text });
      sent++;
    } catch (e) {
      failed.push(`${a.user_id}: ${e instanceof Error ? e.message : "failed"}`);
    }
  }
  return { sent, failed };
}
