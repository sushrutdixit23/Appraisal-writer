# Backtest amendment, 2026-12-13: unseen failures, and seen cases counted apart

**Status: pre-registered. Written before any report named below as "unseen" has been run through the readers, and before any control has been run.** It adds to `PROTOCOL.md` and `EXPANSION.md`; it changes neither. The definition of "flagged" (at least one high finding, or an auditor's report that is qualified, adverse, a disclaimer or carries a going-concern paragraph) stands unchanged.

## Why

By 2026-12-12 the readers had been run, and then changed, on six failed companies: Srei, Future Retail, Brightcom, Gensol, Videocon and Coffee Day (4 of 6 flagged in run "phase 5"). Every fix was made with those six reports open. A catch rate on them therefore says the readers can read those layouts. It does not say they would catch a failure nobody has looked at. No healthy company had been run at all, so the false-alarm rate was unknown.

## What changes

1. **Seen and unseen are counted apart.** Each case in `backtest.json` carries `"seen": true` if the readers were developed or tuned on its report. `npm run score:notes -- <folder> --backtest docs/backtest/backtest.json` now prints three catch rates (all cases, unseen cases, seen cases). Only the unseen rate may be quoted as evidence that Sentinel catches failures.
2. **Each flag is traced to its check.** The scorecard lists, for every check that raised a high finding, how many cases and how many controls it fired on. A check that fires on healthy companies as often as on failures is noise and must be turned down or removed, whatever the overall rate.
3. **Six unseen cases are added.** None of these reports has been opened while building the readers.

| Report file | Company | Report | Event | Event date | Source of the date |
|---|---|---|---|---|---|
| case-reliancecapital-fy21 | Reliance Capital | FY2020-21 | RBI supersedes the board (already in PROTOCOL.md, never run) | 2021-11-29 | PROTOCOL.md |
| case-dhfl-fy19 | Dewan Housing Finance | FY2018-19 | RBI supersedes the board and appoints an administrator | 2019-11-20 | RBI press release of 20 Nov 2019 (rbi.org.in, prid=48684) |
| case-jetairways-fy18 | Jet Airways | FY2017-18 | Suspends all flights | 2019-04-17 | Press reports of the company's statement, 17 Apr 2019 |
| case-ilfstransport-fy18 | IL&FS Transportation Networks | FY2017-18 | Government supersedes the IL&FS group board (NCLT order) | 2018-10-01 | Business Standard, 1 Oct 2018 |
| case-sintex-fy20 | Sintex Industries | FY2019-20 | NCLT Ahmedabad admits insolvency | 2021-05-12 (date reported; the order's own date to be confirmed) | mergersindia.com report of 12 May 2021; IBBI order list for CIN L17110GJ1931PLC000454 |
| case-rcom-fy17 | Reliance Communications | FY2016-17 | NCLT admits Ericsson's insolvency petition | 2018-05-15 | Business Standard, 16 May 2018 |

Chosen by the rule: a listed Indian company with a dated regulatory, court or operational-failure event, whose last annual report before the event uses CARO 2016 or CARO 2020 (which the CARO reader reads). Known limits: IL&FS Transportation's event is a group event; Jet Airways' is operational, not a default; DHFL and Reliance Capital are financial companies whose key signals (stage-3 assets, ALM) the readers do not read. Each of these is reported as it falls.

A report published **after** its event is excluded, as PROTOCOL.md says. The IL&FS Transportation FY2017-18 report must be checked for this: its AGM may fall close to 1 Oct 2018.

## Controls

The fifteen controls named in PROTOCOL.md stand. They are the false-alarm test. Controls for the unseen cases are **not** named here, for the reason EXPANSION.md gives (they must be picked by the rule by someone who has not seen results); the false-alarm rate is measured on the original fifteen first.

## How the result will be reported

- Unseen catch rate with its Wilson 95% interval. With 6 unseen cases, 4 of 6 is about 30% to 90%: this can show the readers are not useless, not that they are accurate.
- False-alarm rate on the controls with its interval. 0 of 15 is 0% to 20%; 3 of 15 is 7% to 45%.
- The by-check table, and any check turned down because of it, named in a dated amendment **before** the next run.
- The output folder committed unedited.
