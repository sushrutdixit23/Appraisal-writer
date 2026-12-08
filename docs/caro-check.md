# CARO reader checked against ICAI's Guidance Note

**What was checked.** `app/sentinel/lib/autofill/notes/caro.ts` against the Institute of Chartered Accountants of India's *Guidance Note on CARO 2020* ("GN (A&AS) 35 (Revised 2020)", June 2020 edition, downloaded from resource.cdn.icai.org). The note gives, clause by clause, what the auditor must report and, for some clauses, example wording of a clean and of an unfavourable answer. Where it does, the reader's patterns were compared with that wording.

**What was not checked.**
- The legal text of the Order itself. The Ministry of Corporate Affairs PDF was refused by the site (HTTP 403), and nothing was done to get round that. The Guidance Note quotes each clause heading, which is what was used.
- The 2022 revised edition of the Guidance Note, which was not obtained. Clause wording in the Order has not changed since 2020 as far as this check could tell, but this was not confirmed.
- Real reports with the new wordings. The five fixture reports (TCS, Infosys, Tech Mahindra, Wipro, HCLTech) still read exactly as before, so the new rules raise nothing on them. That shows no new false alarms on those five; it does not show the new patterns catch real adverse wording, because none of the five contains it. The new adverse patterns rest on ICAI's illustrations and are unit-tested on them only.

## What changed

| Clause | Before | Now |
|---|---|---|
| 3(ix)(a), (b) default, wilful defaulter | read | unchanged |
| 3(ix)(c) term loans diverted | not read | read, raised only when recognised (`ix.c`) |
| 3(ix)(d) short-term funds used long-term | not read | read, ICAI's unfavourable wording matched (`ix.d`) |
| 3(ix)(e) funds taken for subsidiaries, associates, JVs | not read | read (`ix.e`) |
| 3(ix)(f) loans on pledged group shares | partly (a default was caught, a pledge was not) | read (`ix.f`) |
| 3(iii)(b) terms prejudicial to the company | not read | read (`iii.b`); ICAI's unfavourable example matched |
| 3(iii)(c) repayment schedule and regularity | not read | read (`iii.c`) |
| 3(iii)(d) overdue more than 90 days | not read | read (`iii.d`) |
| 3(iii)(e) renewal or refinancing of overdue loans (evergreening) | not read | read (`iii.e`) |
| 3(iii)(f) loans repayable on demand or without terms | not read | read (`iii.f`) |
| 3(xiii) related-party transactions, sections 177 and 188 | not read | read |
| 3(xviii) resignation of statutory auditors | not read | read, ICAI's two example answers matched |

**The gap that mattered.** Clause (ix) is one block of text holding six questions. The reader took "has not defaulted" in (a) as the answer for the whole block, so an adverse (d), for example "has used funds raised on short-term basis aggregating to Rs. X crores for long-term purposes", would have been shown as clear. Now (c) to (f) are read on their own, so that case raises a finding with its own id (`caro_ix_d`), and (a) stays clear.

**Rule kept.** Sub-clauses (c) to (f) are raised only when the wording is recognised either way. Wording the reader does not recognise adds nothing for those four, because the clause is already read as a whole; it is not shown as clear.

## Still not read

- 3(iii)(a) (the table of loans, guarantees and security granted) and the percentages and amounts inside (d), (e) and (f). Clause (iii) is now read for its answers, not its tables.
- Clause (iii) adverse wording: the clean answers in all five real reports are recognised (Infosys and Tech Mahindra answer every sub-clause in the standard words), but none of the five contains an adverse (iii) answer. The adverse patterns rest on the Guidance Note's text (para 50 to 53, and its unfavourable example for (b)) and on unit tests with synthetic wording. Before relying on them, run them over real reports that carry such answers.
- 3(x) use of public-issue money, 3(xi)(c) whistle-blower complaints (the auditor only states whether they considered them), 3(xvi) registration as an NBFC, 3(v) deposits, 3(iv) sections 185 and 186.
- The tables inside a clause.

Adding any of these needs several real annual reports that carry the adverse wording; the five in the fixtures do not.
