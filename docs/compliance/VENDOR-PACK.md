# Vendor pack for a lender's outsourcing review

RBI's Master Direction on Outsourcing of Information Technology Services (10 April 2023, in force from 1 October 2023) makes the bank or NBFC responsible for what its IT vendors do. Its outsourcing and information security teams will ask the questions below before a pilot. Each answer is what Sentinel does today. Lines marked **[decide]** are commitments only the vendor can make; they are proposals to confirm before they go in a contract.

## 1. What the service is, and whether it is material

| Question | Answer |
|---|---|
| What does Sentinel do? | Reads borrowers' annual reports and exchange filings, checks them against RBI's early-warning signal list and the auditor's CARO answers, raises alerts with a turnaround clock and records a two-person sign-off on each. Analysts decide; Sentinel decides nothing. |
| Is it a material outsourcing? | The lender decides. Points for their assessment: Sentinel holds no customer (retail) data and no payment data, does not touch core banking, and makes no credit decision. It does hold borrower financial analysis and the record of early-warning reviews, which an inspection may ask for. |
| Can the lender keep working if Sentinel stops? | Yes. Every alert, its steps and notes export as CSV at any time (`/api/sentinel/alerts/export`); statements export as Excel, CSV, SQL and JSON from the Export page. |

## 2. Sub-processors

| Who | What for | Data they see | Can it be turned off? |
|---|---|---|---|
| Supabase | Database and sign-in | All stored data | No (core). Region selectable, Mumbai available. |
| Vercel | Hosting, server functions, temporary file storage | All data in transit through the app; uploaded PDFs until read | No (core). Function region selectable, Mumbai available. |
| Anthropic | AI extraction, narrative drafts, transcripts | Text of the documents sent to those features | Yes: leave `ANTHROPIC_API_KEY` unset (DATA-LOCATION.md). |
| Resend | Filing alert email | Company name, filing headline, the user's email | Yes: off unless configured. |
| BSE | Public announcements feed | Nothing from the lender (read only) | Yes: no scrip code, no watch. |

Sentinel adds or changes a sub-processor only after telling the lender **[decide: how many days' notice, and whether the lender can object]**.

## 3. The contract clauses the Direction expects, and what Sentinel offers

| Clause | Sentinel's position |
|---|---|
| Scope and service levels | Scope as section 1. Availability follows Vercel and Supabase; Sentinel has no SLA of its own today **[decide: uptime target and support hours for a pilot]**. |
| Confidentiality and security | Controls in ASVS-L2.md, with the open items listed. No other customer can see a lender's data: every route checks the caller (ASVS-L2.md, V4). |
| Right to audit and inspect, for the lender and for RBI | Offered: read access to the code, the database schema and migrations, the test suite and the alert history; access for RBI or the lender's auditors on request **[decide: notice period]**. |
| Sub-contracting | As section 2. |
| Incident notification | Sentinel tells the lender of any security incident affecting their data **[decide: within how many hours of becoming aware]**, so the lender can meet its own reporting duties (CERT-In's 2022 directions set six hours for reporting a cyber incident). |
| Business continuity and recovery | Database backups follow the Supabase plan; the app redeploys from this repository. **[decide: recovery time and recovery point for a pilot]**. |
| Data location | DATA-LOCATION.md. India-only setup available. |
| Termination and exit | On exit the lender downloads everything (section 1) and Sentinel deletes the lender's companies, statements, alerts and history within **[decide: days]**, and confirms in writing. |
| Concentration and lock-in | Exports are open formats (CSV, Excel, SQL, JSON). The indicator list is the lender's own CSV. |

## 4. What Sentinel cannot show yet

- No SOC 2 report or ISO 27001 certificate. ASVS-L2.md is the self-assessment in their place.
- No penetration test by a third party. **[decide: commission one before a paid contract]**.
- Multi-factor sign-in is not enforced, and there is no Content-Security-Policy yet (ASVS-L2.md lists both with the fix).
- The back-test of how often the checks catch failed borrowers on companies they were not tuned on, and how often they flag healthy ones, waits on the annual reports to run it (`docs/backtest/AMENDMENT-2026-12-13.md`). Until it runs, no catch rate should be quoted.
