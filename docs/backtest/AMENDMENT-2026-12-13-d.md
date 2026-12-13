# Amendment, 13 December 2026 (d): stand-in reports, and reports excluded

Written after the reports below were received and identified, and **before** any of them was run. It changes no check and no severity. The definition of "flagged" is unchanged.

## Why

Several of the named reports could not be obtained. The ones received instead were either another year of the named company, another company, or a report published after the event. Without a rule, choosing which to run would be made case by case; this fixes the rule first.

## The rule

1. **Case.** If the named report is not available, the latest earlier annual report of the same company may stand in for it, provided it was published before the event. An earlier report is a harder test (it is further from the failure), so this can only lower the catch rate.
2. **Control.** If the named report is not available, a report of the same company one year either side may stand in, provided the company was not in default, insolvency or a regulator's action in that year.
3. **Excluded.** A report published on or after its event date (PROTOCOL.md), a report of a different company (including a parent or group company), and any company not named in PROTOCOL.md or the 2026-12-13 amendment. Excluded reports are not run.

A stand-in is listed in `backtest.json` under its own file name with `stands_in_for` naming the report it replaces. The named report stays listed and is run instead if it arrives before the unseen run is closed; both are then reported, and the named one counts.

## Applied

| Received | Decision | Reason |
|---|---|---|
| DHFL Annual Report 2017-18 (filed with the exchanges 29 Jun 2018) | **Stands in** for `case-dhfl-fy19` as `case-dhfl-fy18` | Same company, published 17 months before the 20 Nov 2019 event |
| Bajaj Finserv Annual Report 2021-22 | **Stands in** for `control-bajajfinserv-fy21` as `control-bajajfinserv-fy22` | Same company, one year later, no distress |
| Suzlon Energy Ltd Annual Report 2024-25 | **Stands in** for `control-suzlon-fy24` as `control-suzlon-fy25` (hard control) | Same company, one year later, no default or insolvency in the year |
| Jet Airways financial statements 2018-19 (filed 28 Jul 2020) | Excluded | Published after the 17 Apr 2019 event |
| Reliance Communications Annual Report 2017-18 (AGM notice 18 Jul 2018) | Excluded | Published after the 15 May 2018 event; it reports the NCLT admission itself |
| IL&FS Ltd Annual Report 2018 | Excluded | The group's parent, not IL&FS Transportation Networks, the named company |
| HDFC Bank Integrated Annual Report 2020-21 (received twice) | Excluded | HDFC Bank, not HDFC Ltd, the named control |
| Reliance Industrial Infrastructure Annual Report 2021-22 | Excluded | Not named |
| Shoppers Stop Annual Report 2025-26 | Excluded | Five years from the named FY2020-21; rule 2 allows one |
| Bajaj Finance Annual Report 2020-21 (second copy) | Not new | Already run as `control-bajajfinance-fy21` |
| Parabolic Drugs 2015-16, Wockhardt 2013-14, GVK Power & Infrastructure 2015-16, DHFL investor presentation (Feb 2019) | Excluded | Not named, or not an annual report |

Received and run earlier the same day, as named: Sintex Industries 2019-20 (`case-sintex-fy20`) and Aditya Birla Capital 2020-21 (`control-adityabirlacapital-fy21`).

## Still missing

Cases: Reliance Capital FY2020-21, Jet Airways FY2017-18, IL&FS Transportation Networks FY2017-18, Reliance Communications FY2016-17 (DHFL FY2018-19 is preferred over its stand-in). Controls: Shoppers Stop FY2020-21 (or FY2019-20 / FY2021-22), HDFC Ltd FY2020-21.
