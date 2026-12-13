# Sentinel compliance pack

What a bank's or NBFC's information security, risk and outsourcing teams ask for before a pilot, answered from the code.

| Document | Answers |
|---|---|
| [ASVS-L2.md](ASVS-L2.md) | How Sentinel measures against OWASP ASVS 4.0.3 Level 2, requirement by requirement, with the file that shows it and what is still open |
| [VENDOR-PACK.md](VENDOR-PACK.md) | The questions in RBI's Master Direction on Outsourcing of IT Services (10 April 2023) that a lender asks its vendor: sub-processors, audit rights, incidents, continuity, exit |
| [DATA-LOCATION.md](DATA-LOCATION.md) | Where each kind of data is stored and processed, what leaves India and when, and how to run Sentinel with everything in India |

## What this pack is, and is not

- It is the vendor's own statement. No third party has audited Sentinel. Every "Met" names the file a reviewer can read to check it.
- "Partly" and "Not met" are listed on purpose, with the next step. A lender's reviewer will find them anyway; finding them here first is cheaper for both sides.
- The alert desk's history (who raised, proposed and signed each early-warning alert, and when) exports as CSV from `/api/sentinel/alerts/export`, for an internal auditor or an inspection. The database refuses any edit or delete of that history (`supabase/migrations/20261116000000_sentinel_alerts.sql`).
- Statement edits are logged in `sentinel_statement_changes` (`supabase/migrations/20261028000000_sentinel_audit.sql`).

Reviewed against the code at the commit that adds this folder. Re-check any line before quoting it after later changes.
