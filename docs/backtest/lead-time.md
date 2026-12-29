# How early would Sentinel have warned?

Run: `bt-p3` (2026-12-29). Made by `node scripts/lead-time.cjs`; do not edit by hand.

Of 18 reports of companies that later defaulted or were referred for insolvency, Sentinel raised a finding on 13. On those, the report it read was public a median of **8.4 months** before the event.

A report Sentinel did not flag is listed too: a miss is part of the result. The lead time is the time an analyst had, from the report being public to the event, not a forecast that Sentinel would have prevented anything.

| Company | Report | Public on | Event | Months before | Sentinel flagged | First high finding |
|---|---|---|---|---|---|---|
| GVK Power & Infrastructure | FY2015-16 | 2016-09-30 (estimated) | 2024-07-12 | 93.4 | yes (1 high) | auditor's report: qualified |
| Unitech | FY2016-17 | 2017-09-30 (estimated) | 2020-01-20 | 27.7 | yes (2 high) | [Auditor's CARO answers] p.55 The auditor's CARO 2016 answer on terms of loans, guarantees or investments prej |
| Parabolic Drugs | FY2015-16 | 2016-09-30 (estimated) | 2018-08-23 | 22.7 | no | - |
| Dewan Housing Finance | FY2017-18 | 2018-06-29 | 2019-11-20 | 16.7 | no | - |
| Future Retail | FY2020-21 | 2021-09-04 | 2022-07-20 | 10.5 | yes (2 high) | [Ratios the company discloses] p.6 Interest coverage ratio -0.27: earnings before interest and tax are negativ |
| Bhushan Steel | FY2015-16 | 2016-09-30 (estimated) | 2017-06-13 | 8.4 | yes (2 high) | [Auditor's CARO answers] p.34 The auditor's CARO 2016 answer on default on borrowings is not the clean one |
| Lanco Infratech | FY2015-16 | 2016-09-30 (estimated) | 2017-06-13 | 8.4 | yes (2 high) | [Auditor's CARO answers] p.80 The auditor's CARO 2016 answer on default on borrowings is not the clean one |
| Monnet Ispat & Energy | FY2015-16 | 2016-09-30 (estimated) | 2017-06-13 | 8.4 | yes (1 high) | auditor's report: qualified |
| Jyoti Structures | FY2015-16 | 2016-09-30 (estimated) | 2017-06-13 | 8.4 | yes (1 high) | auditor's report: qualified |
| Alok Industries | FY2015-16 | 2016-09-30 (estimated) | 2017-06-13 | 8.4 | yes (1 high) | [Events the company discloses] p.66 The auditor has resigned (p. 66) |
| Sintex Industries | FY2019-20 | 2020-09-01 | 2021-05-12 | 8.3 | yes (2 high) | [Ratios the company discloses] p.42 Interest coverage ratio -0.9 (last year 1.19): earnings before interest an |
| Videocon Industries | FY2016-17 | 2017-09-30 (estimated) | 2018-06-06 | 8.2 | yes (2 high) | [Auditor's CARO answers] p.52 The auditor's CARO 2016 answer on default on borrowings is not the clean one |
| Gensol Engineering | FY2023-24 | 2024-09-07 | 2025-04-15 | 7.2 | yes (3 high) | [Related-party transactions] p.158 Loans, advances or guarantees given in the year to management, their relati |
| Brightcom Group | FY2021-22 | 2022-09-08 | 2023-04-01 | 6.7 | yes (1 high) | [Auditor's CARO answers] p.77 The auditor's CARO answer on statutory dues is not the clean one |
| Srei Infrastructure Finance | FY2020-21 | 2021-09-02 | 2021-10-04 | 1.1 | yes (2 high) | [Auditor's CARO answers] p.110 The auditor's CARO 2016 answer on default on borrowings is not the clean one (s |
| IL&FS Transportation Networks | FY2017-18 | 2018-09-30 (estimated) | 2018-10-01 | none: the report came out at or after the event | no | - |
| Coffee Day Enterprises | FY2018-19 | 2019-09-30 (estimated) | 2019-07-31 | none: the report came out at or after the event | no | - |
| Jaypee Infratech | FY2016-17 | 2017-11-29 | 2017-08-09 | none: the report came out at or after the event | no | - |

Estimated publication dates are 30 September after the year end, the usual date for an Indian annual report. Events and their dates are the ones recorded in docs/backtest/backtest.json, with the sources listed there.
