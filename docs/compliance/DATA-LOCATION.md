# Where Sentinel's data lives

A lender's first question is whether borrower data leaves India. The honest answer: in the default setup some of it can; in an India-only setup none of it does, at the cost of the AI features. This page says which data goes where, and how to run the India-only setup.

## By kind of data

| Data | Stored in | Processed in | Leaves India? |
|---|---|---|---|
| Statements, extracted figures, notes findings, alerts, alert history, checkers, indicator lists, holdings | Supabase Postgres | Vercel Functions | Only if the Supabase project or the Vercel function region is outside India. Both can be set to Mumbai (below). |
| Sign-in (email, password hash, sessions) | Supabase Auth, same project | Supabase | As above. |
| An uploaded annual report PDF | Vercel Blob, until it has been read, then deleted (`app/sentinel/lib/upload.ts`) | Vercel Functions | Only for the minutes it is stored, if the Blob store is outside India. Check the store's region in Vercel. |
| Text of an annual report sent to the AI features (AI extraction, narrative drafts, earnings-call transcripts) | Not stored by Sentinel beyond the result | Anthropic's API | Yes. Anthropic processes in the United States. These three features are the only ones that send borrower text out. |
| Filing alerts (email) | Not stored | Resend | Yes, if turned on: the company name and the exchange headline go in the email. Off unless `RESEND_API_KEY` and `SENTINEL_ALERT_FROM` are set. |
| Morning digest (push) | Not stored | The webhook the deployer sets (`DIGEST_WEBHOOK_URL`) | Depends on that destination (Slack, Teams, an internal endpoint). Off unless set. |
| Exchange announcements | Read from BSE's public feed | Vercel Functions | Public data, read inward only. |

## India-only setup

1. Create the Supabase project in the Mumbai region (ap-south-1). Region is chosen at creation and cannot be moved later; an existing project elsewhere needs a new project and a data copy.
2. Pin the Vercel Functions to Mumbai: add `"regions": ["bom1"]` to `vercel.json`. (Not set in this repository today, because the same repository serves other apps.)
3. Create the Vercel Blob store in an Indian region if Vercel offers one for Blob on the plan used; otherwise accept that an uploaded PDF sits outside India for the minutes before it is read and deleted, and say so to the lender.
4. Leave `ANTHROPIC_API_KEY` unset. The AI extraction, narrative and transcript features then stop working (transcripts says the AI service is not configured; the other two return an error); the rules-based reading of the annual report and its notes, every check, the early-warning checklist, the alert desk, the filing watcher and the digest work without it.
5. Leave `RESEND_API_KEY` unset, or point the email at the lender's own mail relay; point `DIGEST_WEBHOOK_URL` at an endpoint inside the lender's network.

## What this does not cover

- RBI's payment data localisation rule (April 2018) is about payment system data; Sentinel holds none. Many lenders still ask for India hosting in their own policy, which the setup above meets.
- Personal data under the Digital Personal Data Protection Act, 2023: Sentinel holds the users' and checkers' email addresses, and names of directors and auditors as printed in annual reports. A lender's DPO should confirm the lawful basis on their side.
- Backups follow the Supabase project's region and plan. Confirm the backup location and retention with Supabase for the plan in use.
