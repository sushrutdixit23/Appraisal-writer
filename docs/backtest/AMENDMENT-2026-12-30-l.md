# Amendment (l), 30 December 2026: headline measures, plain checks to beat, and the freeze

**Written before any PROTOCOL-v2 report has been read.** `v2/sources.md` and `v2/controls.csv` are still empty and no IBBI list has been downloaded. It adds to `PROTOCOL-v2.md` and changes nothing in it. It went to GitHub in pull request #102, whose timeline GitHub keeps and nobody can backdate; that, with the tag `backtest-v2-frozen` on the same commit, is the evidence that these rules came first.

## 1. The headline measures, fixed now

PROTOCOL-v2 and amendments (j) and (k) leave five rules side by side. Choosing the best one after the run would undo the point of fixing them. So two are named now as the headline, and every summary of the v2 result (the scorecard's first lines, the public page, any post) leads with these two, on the **last report before the event**:

1. **Sentinel's flag rule**: at least one high finding (`PROTOCOL.md`).
2. **Early-v4**: amendment (k), early signs only, admitted findings left out.

Early-i, early-v2, early-v3 and every rate on the report before that are reported in full, as secondary measures, and never quoted alone.

## 2. The plain checks Sentinel has to beat

A catch rate means little until it is set against what a plain ratio check would have caught on the same reports. Both are worked out from the same statement year Sentinel judged (`app/sentinel/lib/evaluation/baseline.ts`):

- **Interest cover below 1** in the year read. This is the main baseline: it is the first ratio a credit analyst looks at.
- **Altman Z'' below 1.1** (the emerging-market version Sentinel already computes).
- **Either** of the two.

A lender gets neither, since both are built for a company that sells things, not a balance sheet of loans. A check that cannot be worked out counts as not flagged, on the same denominator as Sentinel's rules, and the number of such reports is printed beside it. The scorecard also lists the cases Sentinel's two headline rules flag that the plain check does not ("adds"), and the reverse ("misses").

**Known gap.** On the 37 earlier reports Altman's Z'' could never be worked out, because the statement reader does not split retained earnings out of other equity. If the reader is fixed before the first v2 report is read, Altman counts as a baseline in v2; a fix made after that is a new amendment and Altman is reported as not worked out.

## 3. Months of warning

For every case, `scripts/lead-time.cjs` gives the months from the report being public to IBBI's commencement date, with Sentinel's flag, early-v4 and the interest-cover check beside it. The publication date is the one on the exchange filing where it is found, otherwise 30 September after the year end, marked as an estimate. A case not flagged is listed too.

## 4. Published whatever it shows

The v2 result goes on the public page and in the post kit as it comes out, misses included. If the interest-cover check catches as many cases as a headline rule with no more false alarms, that is said in the same place as the catch rate.

## 5. The freeze

After this commit, the readers, the early rules, the baselines and the sample may not change until the v2 run is done. A change found to be needed after the first v2 report is read goes in a new amendment, is run beside the frozen rules, and is reported apart as written after seeing v2.

## What the plain checks show on the 37 earlier reports (in-sample, for reference)

Worked out from `tests/sentinel/fixtures/early-inputs.json` (the 37 reports' statements as read; 17 cases and 16 controls counted). This is not evidence about v2; it is written down so v2 can be compared with it.

| Measure | Cases flagged | Controls flagged |
|---|---|---|
| Sentinel's flag rule | 13 of 17 | 1 of 16 |
| Early-v4 | 10 of 17 | 2 of 16 |
| Interest cover below 1 | 8 of 17 | 3 of 16 |
| Altman Z'' below 1.1 | not worked out on any report | not worked out on any report |

Interest cover could not be worked out on 6 cases and 4 controls (the 6 lenders, and 4 cases whose finance costs or profit were not read). Over the interest-cover check, Sentinel's flag rule adds 6 cases (Brightcom, Gensol, Lanco, Monnet, Srei, Unitech) and misses 1 (Parabolic); early-v4 adds 2 (Gensol, Unitech) and misses none. In plain words: on these reports most of what the early signs catch, interest cover alone would have caught, and Sentinel's edge comes mostly from reading what the auditor and the notes say. v2 tests whether that holds on companies nobody picked.
