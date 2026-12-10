# Accruals-based earnings-quality scores: what was checked, what was added

**Question.** Which published accruals-based methods can Sentinel compute from the lines it holds, and which of them can it stand behind?

**How this was checked.** Web searches for each method. The primary papers sit on hosts this environment cannot reach, so every definition below comes from search summaries and secondary pages, not from the papers. Where only one secondary source gave a figure, it says so. Nothing here was run against a real company's statements.

## What exists already

Beneish M, Altman Z'' and Piotroski F are in `ratios.ts`. The Beneish coefficients (-4.84; 0.920, 0.528, 0.404, 0.892, 0.115, -0.172, 4.679, -0.327) and the -1.78 line agree across the search results; the original paper's table was not read. One page gives a separate rule of thumb of -2.22 for "look closer"; that was not confirmed and Sentinel does not use it. Sentinel already states its two substitutions (leverage; accruals as PAT less cash from operations).

## Added: accruals ratio

`accrualRatio(s, prior)` in `app/sentinel/lib/ratios.ts`, metric id `accrual_ratio`: **(profit after tax - cash from operations) / average total assets**, full years only. It shows on the KPI page next to Beneish and in the tidy export.

- Source of the definition: Sloan (1996) showed that profit not backed by cash persists less; Hribar and Collins (2002) showed the balance-sheet way of measuring accruals picks up errors from acquisitions and disposals and argued for the cash-flow way, which is the one used here. Both points come from search summaries of those papers.
- Why it adds something: Sentinel already shows cash from operations to PAT, but that is a ratio of two flows with no size scaling and breaks down when PAT is near zero. This one is scaled by assets, so years and companies compare.
- **No cutoff is applied.** Sloan sorted companies into tenths. No published absolute line was verified, so the card says to read it against the company's own years and its peers, and the note only says whether profit is ahead of cash.
- Tested by hand-worked numbers; blank for a quarter or a missing input.

## Not added, and why

| Method | Why not |
|---|---|
| Dechow et al. (2011) F-score, Model 1 | Needs RSST accruals, which split the balance sheet into working-capital, non-current operating and financial parts (investments, advances and debt lines Sentinel does not hold), plus a debt-or-equity issuance indicator. The secondary sources disagree on one coefficient (the change-in-ROA term appears as both -0.923 and -0.932), and the 0.0037 base rate used to scale it was not checked against the paper. The sample is US firms with SEC enforcement actions, 1982 to 2005. Too many unverified parts to ship as a score. |
| Sloan's balance-sheet accruals | Needs changes in cash, short-term debt and taxes payable that Sentinel does not hold, and Hribar and Collins' objection applies. |
| Modified Jones / discretionary accruals | A regression across many companies in the same industry and year. Sentinel holds a handful. |
| Dechow and Dichev accruals quality | Needs several years of cash flows per company; from memory, not checked. |

## Limits of the one that was added

- Under Ind AS 7 a company may classify interest paid as operating or financing, so a change in that choice moves PAT less CFO with no change in earnings quality.
- Non-cash items in PAT (share of profit of a joint venture, fair-value gains) and one-off tax items count as "accruals".
- Not meaningful for a bank or NBFC, whose cash from operations includes lending. The KPI card says so.
- It is a screen that points to a question. It does not say a number was manipulated.

## What would show it is right

Not me and not the unit tests. The check is outside: compute it, with Beneish alongside, for Indian companies where the outcome is known (accounts later restated, auditors resigned, or enforcement action) and for matched companies where nothing happened, from audited filings, and see whether the ratio separates them better than chance. The scorecard sample (254 findings) and the held-out reports in the open-items list are the place to do it. Until then the ratio is a starting assumption.
