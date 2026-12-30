# Sentinel notes reader - scorecard

Run on 2026-12-29 over the PDFs in `/mnt/project-files/sentinel/backtest/pdfs`. Not a claim of accuracy: see the end of this file.

## What each reader found, per report

A zero means the reader did not recognise that note in that report. It is not a statement that the note is clean.

| Report | Pages | Receivables ageing | Ratios the company discloses | Auditor's CARO answers | Contingent liabilities | When borrowings fall due | Related-party transactions | Events the company discloses | High | Medium | Time |
|---|---|---|---|---|---|---|---|---|---|---|---|
| case-alok-fy16 | 178 | 0 | 0 | 0 | 2 | 0 | 18 | 2061 | 1 | 3 | 0.6s |
| case-bhushansteel-fy16 | 103 | 0 | 0 | 11 | 2 | 0 | 62 | 1544 | 1 | 0 | 0.4s |
| case-brightcom-fy22 | 174 | 0 | 0 | 13 | 1 | 0 | 0 | 2036 | 1 | 2 | 0.5s |
| case-ccd-fy19 | 320 | 0 | 2 | 12 | 13 | 1 | 12 | 3444 | 0 | 1 | 0.9s |
| case-dhfl-fy18 | 267 | 0 | 0 | 0 | 7 | 0 | 4 | 3034 | 0 | 1 | 1.0s |
| case-futureretail-fy21 | 174 | 0 | 5 | 11 | 0 | 0 | 3 | 1999 | 2 | 5 | 0.4s |
| case-gammon-fy18 | 212 | 0 | 0 | 0 | 38 | 11 | 14 | 2802 | 0 | 3 | 0.9s |
| case-gensol-fy24 | 292 | 6 | 0 | 18 | 0 | 0 | 367 | 3659 | 3 | 2 | 1.0s |
| case-gvkpower-fy16 | 181 | 0 | 0 | 11 | 3 | 0 | 50 | 1950 | 0 | 1 | 0.6s |
| case-hcc-fy18 | 270 | 0 | 0 | 12 | 28 | 16 | 22 | 3459 | 1 | 4 | 0.8s |
| case-ilfstransport-fy18 | 344 | 0 | 0 | 13 | 4 | 0 | 76 | 3216 | 0 | 2 | 1.3s |
| case-jaypeeinfratech-fy17 | 132 | 0 | 0 | 8 | 0 | 17 | 0 | 2089 | 0 | 3 | 0.5s |
| case-jyotistructures-fy16 | 120 | 0 | 0 | 0 | 6 | 0 | 0 | 1138 | 0 | 2 | 0.3s |
| case-lancoinfratech-fy16 | 212 | 0 | 0 | 11 | 12 | 0 | 0 | 2351 | 1 | 2 | 0.9s |
| case-monnetispat-fy16 | 135 | 0 | 0 | 0 | 15 | 0 | 0 | 1256 | 0 | 2 | 0.3s |
| case-parabolic-fy16 | 101 | 0 | 0 | 0 | 3 | 0 | 12 | 1144 | 0 | 2 | 0.3s |
| case-sintex-fy20 | 150 | 0 | 3 | 11 | 9 | 0 | 7 | 2463 | 2 | 5 | 0.5s |
| case-srei-fy21 | 285 | 0 | 0 | 11 | 11 | 0 | 6 | 4264 | 1 | 3 | 1.3s |
| case-unitech-fy17 | 238 | 0 | 0 | 13 | 0 | 15 | 0 | 3443 | 2 | 1 | 1.1s |
| case-videocon-fy17 | 117 | 0 | 0 | 13 | 0 | 0 | 0 | 2454 | 1 | 0 | 0.7s |
| case-wockhardt-fy14 | 116 | 0 | 1 | 0 | 0 | 0 | 22 | 1517 | 0 | 3 | 0.5s |
| control-adityabirlacapital-fy21 | 360 | 0 | 0 | 14 | 17 | 1 | 18 | 3926 | 0 | 2 | 1.0s |
| control-avenuesupermarts-fy21 | 205 | 0 | 10 | 11 | 9 | 0 | 0 | 2618 | 0 | 2 | 0.6s |
| control-bajajfinance-fy21 | 328 | 0 | 0 | 0 | 18 | 0 | 186 | 3258 | 0 | 3 | 0.8s |
| control-bajajfinserv-fy22 | 322 | 2 | 4 | 15 | 16 | 0 | 208 | 2983 | 0 | 2 | 0.8s |
| control-cholamandalam-fy21 | 260 | 0 | 0 | 14 | 9 | 0 | 0 | 2953 | 0 | 7 | 0.8s |
| control-cigniti-fy22 | 268 | 0 | 2 | 12 | 0 | 8 | 0 | 3897 | 1 | 1 | 0.9s |
| control-jswsteel-fy16 | 257 | 0 | 0 | 10 | 12 | 0 | 62 | 2993 | 0 | 1 | 0.9s |
| control-kpigreen-fy24 | 245 | 2 | 22 | 0 | 6 | 16 | 0 | 3862 | 0 | 0 | 0.9s |
| control-lt-fy16 | 412 | 0 | 1 | 14 | 0 | 0 | 0 | 4646 | 0 | 1 | 1.6s |
| control-nucleus-fy22 | 268 | 0 | 0 | 18 | 0 | 12 | 0 | 3938 | 0 | 2 | 1.0s |
| control-sasken-fy22 | 200 | 2 | 0 | 11 | 8 | 0 | 0 | 2937 | 0 | 0 | 0.9s |
| control-shriramtransport-fy21 | 336 | 0 | 0 | 0 | 8 | 0 | 0 | 2615 | 0 | 2 | 1.3s |
| control-suzlon-fy25 | 444 | 4 | 17 | 13 | 7 | 14 | 14 | 5181 | 0 | 2 | 1.1s |
| control-tatasteel-fy16 | 300 | 0 | 2 | 11 | 10 | 0 | 78 | 4712 | 0 | 3 | 0.8s |
| control-trent-fy21 | 300 | 0 | 0 | 11 | 0 | 0 | 0 | 2373 | 0 | 3 | 0.5s |
| control-waareert-fy24 | 256 | 0 | 11 | 14 | 0 | 13 | 0 | 2808 | 0 | 2 | 0.7s |

## Tie-outs: receivables gross less allowance against the net figure printed on the page

| Report | Tables | Tied | No match | Not testable | No-match pages |
|---|---|---|---|---|---|
| case-alok-fy16 | 0 | 0 | 0 | 0 | - |
| case-bhushansteel-fy16 | 0 | 0 | 0 | 0 | - |
| case-brightcom-fy22 | 0 | 0 | 0 | 0 | - |
| case-ccd-fy19 | 0 | 0 | 0 | 0 | - |
| case-dhfl-fy18 | 0 | 0 | 0 | 0 | - |
| case-futureretail-fy21 | 0 | 0 | 0 | 0 | - |
| case-gammon-fy18 | 0 | 0 | 0 | 0 | - |
| case-gensol-fy24 | 6 | 1 | 1 | 4 | p217 |
| case-gvkpower-fy16 | 0 | 0 | 0 | 0 | - |
| case-hcc-fy18 | 0 | 0 | 0 | 0 | - |
| case-ilfstransport-fy18 | 0 | 0 | 0 | 0 | - |
| case-jaypeeinfratech-fy17 | 0 | 0 | 0 | 0 | - |
| case-jyotistructures-fy16 | 0 | 0 | 0 | 0 | - |
| case-lancoinfratech-fy16 | 0 | 0 | 0 | 0 | - |
| case-monnetispat-fy16 | 0 | 0 | 0 | 0 | - |
| case-parabolic-fy16 | 0 | 0 | 0 | 0 | - |
| case-sintex-fy20 | 0 | 0 | 0 | 0 | - |
| case-srei-fy21 | 0 | 0 | 0 | 0 | - |
| case-unitech-fy17 | 0 | 0 | 0 | 0 | - |
| case-videocon-fy17 | 0 | 0 | 0 | 0 | - |
| case-wockhardt-fy14 | 0 | 0 | 0 | 0 | - |
| control-adityabirlacapital-fy21 | 0 | 0 | 0 | 0 | - |
| control-avenuesupermarts-fy21 | 0 | 0 | 0 | 0 | - |
| control-bajajfinance-fy21 | 0 | 0 | 0 | 0 | - |
| control-bajajfinserv-fy22 | 2 | 0 | 1 | 1 | p137 |
| control-cholamandalam-fy21 | 0 | 0 | 0 | 0 | - |
| control-cigniti-fy22 | 0 | 0 | 0 | 0 | - |
| control-jswsteel-fy16 | 0 | 0 | 0 | 0 | - |
| control-kpigreen-fy24 | 2 | 0 | 0 | 2 | - |
| control-lt-fy16 | 0 | 0 | 0 | 0 | - |
| control-nucleus-fy22 | 0 | 0 | 0 | 0 | - |
| control-sasken-fy22 | 2 | 0 | 0 | 2 | - |
| control-shriramtransport-fy21 | 0 | 0 | 0 | 0 | - |
| control-suzlon-fy25 | 4 | 4 | 0 | 0 | - |
| control-tatasteel-fy16 | 0 | 0 | 0 | 0 | - |
| control-trent-fy21 | 0 | 0 | 0 | 0 | - |
| control-waareert-fy24 | 0 | 0 | 0 | 0 | - |

No match is not proof of an error (a report may print its net on another page); it is the list to look at first.

## Backtest (pre-registered protocol: docs/backtest/PROTOCOL.md)

- Cases flagged before the event: **13 of 17 (76%; 95% interval 53%-90%)**
  - cases the readers were never tuned on: **6 of 7 (86%; 95% interval 49%-97%)**
  - cases the readers were tuned on (shows the layout is read, not that a new failure would be caught): 7 of 10 (70%; 95% interval 40%-89%)
- Controls flagged (false alarms): **1 of 16 (6%; 95% interval 1%-28%)**
- Hard controls (distressed, survived) flagged: 0 of 3 (0%; 95% interval 0%-56%)

### Early signs only (amendment i, written before this was run)

The same reports, counting only signs that come before an admitted default: the CARO default and unpaid-dues answers, a modified audit opinion and a lender's own bad-loan disclosures are left out, and signs read from the statements are added. In-sample: the rules were written by someone who had seen these reports.

- Cases flagged early: **10 of 17 (59%; 95% interval 36%-78%)**
  - unseen cases: **4 of 7 (57%; 95% interval 25%-84%)**
- Controls flagged early (false alarms): **6 of 16 (38%; 95% interval 18%-61%)**
- Hard controls flagged early: 2 of 3 (67%; 95% interval 21%-94%)

The early-v2 rule (PROTOCOL-v2.md: interest cover under one is high only two years running), on the same reports. Also in-sample, since it was written after amendment (i)'s run; it is here so the v2 test can be compared with it, not as evidence.

- Cases flagged early-v2: 10 of 17 (59%; 95% interval 36%-78%)
- Controls flagged early-v2: 4 of 16 (25%; 95% interval 10%-49%)

The early-v3 rule (AMENDMENT-2026-12-30-j.md: early-v2, plus a strong parent, the auditor's answer, cash against short-term debt and growth-adjusted receivables). In-sample: its causes were found on these reports. The reader fixes of rules 2 and 5 apply to every measure in this run.

- Cases flagged early-v3: 10 of 17 (59%; 95% interval 36%-78%)
  - unseen cases: 4 of 7 (57%; 95% interval 25%-84%)
- Controls flagged early-v3: 4 of 16 (25%; 95% interval 10%-49%)

The early-v4 rule (AMENDMENT-2026-12-30-k.md, written after seeing early-v3's result: a group-only sign does not count towards two medium signs). In-sample.

- Cases flagged early-v4: 10 of 17 (59%; 95% interval 36%-78%)
  - unseen cases: 4 of 7 (57%; 95% interval 25%-84%)
- Controls flagged early-v4: 2 of 16 (13%; 95% interval 3%-36%)

| Report | Label | Flagged early | Signs |
|---|---|---|---|
| case-alok-fy16 | case | yes | disclosure_auditor_resigned, fig_interest_cover, fig_receivable_days, fig_net_debt_ebitda |
| case-bhushansteel-fy16 | case | yes | fig_interest_cover |
| case-brightcom-fy22 | case | no | - |
| case-ccd-fy19 | case | no | - |
| case-dhfl-fy18 | case | no | - |
| case-futureretail-fy21 | case | yes | leverage_interest_cover, leverage_debt_equity, fig_interest_cover, fig_cfo_negative_twice, fig_net_debt_ebitda |
| case-gensol-fy24 | case | yes | rpt_loans_to_insiders, rpt_top_sale_insider, rpt_top_purchase_insider |
| case-gvkpower-fy16 | case | yes | fig_interest_cover |
| case-ilfstransport-fy18 | case | no | - |
| case-jyotistructures-fy16 | case | yes | fig_interest_cover, fig_cfo_negative_twice, fig_receivable_days, fig_net_debt_ebitda |
| case-lancoinfratech-fy16 | case | no | - |
| case-monnetispat-fy16 | case | no | - |
| case-parabolic-fy16 | case | yes | fig_interest_cover, fig_receivable_days, fig_net_debt_ebitda |
| case-sintex-fy20 | case | yes | leverage_interest_cover, fig_interest_cover |
| case-srei-fy21 | case | no | - |
| case-unitech-fy17 | case | yes | caro16_iii_a |
| case-videocon-fy17 | case | yes | fig_interest_cover |
| control-adityabirlacapital-fy21 | control | no | - |
| control-avenuesupermarts-fy21 | control | no | - |
| control-bajajfinance-fy21 | control | no | - |
| control-bajajfinserv-fy22 | control | no | - |
| control-cholamandalam-fy21 | control | no | - |
| control-cigniti-fy22 | control | yes | maturity_borrowings |
| control-jswsteel-fy16 | control | yes | fig_interest_cover |
| control-kpigreen-fy24 | control | yes | fig_profit_not_cash, fig_receivable_days |
| control-lt-fy16 | control | yes | fig_cfo_negative_twice, fig_profit_not_cash, fig_net_debt_ebitda |
| control-nucleus-fy22 | control | no | - |
| control-sasken-fy22 | control | no | - |
| control-shriramtransport-fy21 | control | no | - |
| control-suzlon-fy25 | control | no | - |
| control-tatasteel-fy16 | control | yes | fig_interest_cover |
| control-trent-fy21 | control | yes | fig_interest_cover |
| control-waareert-fy24 | control | no | - |

Run but left out of every rate above, because the protocol counts only a company with a dated failure and a report published before it:

- case-gammon-fy18 (not flagged): No event: IBBI lists 25 tribunal orders on it up to April 2024 and none is an admission.
- case-hcc-fy18 (flagged): No event found: its lenders restructured the debt outside the insolvency code (completed September 2022). The 2018 insolvency was its affiliate Lavasa, not HCC.
- case-jaypeeinfratech-fy17 (not flagged): Its report came out after the event: its notice is dated 29 November 2017 and signed by the resolution professional.
- case-wockhardt-fy14 (not flagged): No event found after the report. A winding-up petition was admitted and then stayed in March 2011, three years before it.

| Report | Label | High | Medium | Flagged | Top finding | Readers that did not recognise their note |
|---|---|---|---|---|---|---|
| case-alok-fy16 | case (unseen) | 1 | 3 | yes | [Events the company discloses] p.66 The auditor has resigned (p. 66) | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due |
| case-bhushansteel-fy16 | case (unseen) | 2 | 0 | yes | [Auditor's CARO answers] p.34 The auditor's CARO 2016 answer on default on borrowings is not the clean one | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| case-brightcom-fy22 | case (tuned on) | 1 | 2 | yes | [Auditor's CARO answers] p.77 The auditor's CARO answer on statutory dues is not the clean one | Receivables ageing, Ratios the company discloses, When borrowings fall due, Related-party transactions |
| case-ccd-fy19 | case (tuned on) | 0 | 1 | no | - | Receivables ageing |
| case-dhfl-fy18 | case (unseen) | 0 | 1 | no | - | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due |
| case-futureretail-fy21 | case (tuned on) | 2 | 5 | yes | [Ratios the company discloses] p.6 Interest coverage ratio -0.27: earnings before interest and tax are negative: interest cover -0.27 | Receivables ageing, Contingent liabilities, When borrowings fall due |
| case-gammon-fy18 | case (tuned on) | 0 | 3 | no | - | Receivables ageing, Ratios the company discloses, Auditor's CARO answers |
| case-gensol-fy24 | case (tuned on) | 3 | 2 | yes | [Related-party transactions] p.158 Loans, advances or guarantees given in the year to management, their relatives or companies they control: 7 parties, 232.66 in all | Ratios the company discloses, Contingent liabilities, When borrowings fall due |
| case-gvkpower-fy16 | case (tuned on) | 1 | 1 | yes | auditor's report: qualified | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| case-hcc-fy18 | case (tuned on) | 2 | 4 | yes | [Auditor's CARO answers] p.74 The auditor's CARO 2016 answer on default on borrowings is not the clean one (standalone) | Receivables ageing, Ratios the company discloses |
| case-ilfstransport-fy18 | case (tuned on) | 0 | 2 | no | - | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| case-jaypeeinfratech-fy17 | case (tuned on) | 0 | 3 | no | - | Receivables ageing, Ratios the company discloses, Contingent liabilities, Related-party transactions |
| case-jyotistructures-fy16 | case (unseen) | 1 | 2 | yes | auditor's report: qualified | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due, Related-party transactions |
| case-lancoinfratech-fy16 | case (unseen) | 2 | 2 | yes | [Auditor's CARO answers] p.80 The auditor's CARO 2016 answer on default on borrowings is not the clean one | Receivables ageing, Ratios the company discloses, When borrowings fall due, Related-party transactions |
| case-monnetispat-fy16 | case (unseen) | 1 | 2 | yes | auditor's report: qualified | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due, Related-party transactions |
| case-parabolic-fy16 | case (tuned on) | 0 | 2 | no | - | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due |
| case-sintex-fy20 | case (unseen) | 2 | 5 | yes | [Ratios the company discloses] p.42 Interest coverage ratio -0.9 (last year 1.19): earnings before interest and tax are negative: interest cover -0.9 | Receivables ageing, When borrowings fall due |
| case-srei-fy21 | case (tuned on) | 2 | 3 | yes | [Auditor's CARO answers] p.110 The auditor's CARO 2016 answer on default on borrowings is not the clean one (standalone) | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| case-unitech-fy17 | case (tuned on) | 2 | 1 | yes | [Auditor's CARO answers] p.55 The auditor's CARO 2016 answer on terms of loans, guarantees or investments prejudicial to the company is not the clean one (standalone) | Receivables ageing, Ratios the company discloses, Contingent liabilities, Related-party transactions |
| case-videocon-fy17 | case (tuned on) | 2 | 0 | yes | [Auditor's CARO answers] p.52 The auditor's CARO 2016 answer on default on borrowings is not the clean one | Receivables ageing, Ratios the company discloses, Contingent liabilities, When borrowings fall due, Related-party transactions |
| case-wockhardt-fy14 | case (tuned on) | 0 | 3 | no | - | Receivables ageing, Auditor's CARO answers, Contingent liabilities, When borrowings fall due |
| control-adityabirlacapital-fy21 | control | 0 | 2 | no | - | Receivables ageing, Ratios the company discloses |
| control-avenuesupermarts-fy21 | control | 0 | 2 | no | - | Receivables ageing, When borrowings fall due, Related-party transactions |
| control-bajajfinance-fy21 | control | 0 | 3 | no | - | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due |
| control-bajajfinserv-fy22 | control | 0 | 2 | no | - | When borrowings fall due |
| control-cholamandalam-fy21 | control | 0 | 7 | no | - | Receivables ageing, Ratios the company discloses, When borrowings fall due, Related-party transactions |
| control-cigniti-fy22 | control | 1 | 1 | yes | [When borrowings fall due] p.188 100% of borrowings fall due within a year (26% of the liabilities in the table) | Receivables ageing, Contingent liabilities, Related-party transactions |
| control-jswsteel-fy16 | control (hard) | 0 | 1 | no | - | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| control-kpigreen-fy24 | control | 0 | 0 | no | - | Auditor's CARO answers, Related-party transactions |
| control-lt-fy16 | control | 0 | 1 | no | - | Receivables ageing, Contingent liabilities, When borrowings fall due, Related-party transactions |
| control-nucleus-fy22 | control | 0 | 2 | no | - | Receivables ageing, Ratios the company discloses, Contingent liabilities, Related-party transactions |
| control-sasken-fy22 | control | 0 | 0 | no | - | Ratios the company discloses, When borrowings fall due, Related-party transactions |
| control-shriramtransport-fy21 | control | 0 | 2 | no | - | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due, Related-party transactions |
| control-suzlon-fy25 | control (hard) | 0 | 2 | no | - | - |
| control-tatasteel-fy16 | control (hard) | 0 | 3 | no | - | Receivables ageing, When borrowings fall due |
| control-trent-fy21 | control | 0 | 3 | no | - | Receivables ageing, Ratios the company discloses, Contingent liabilities, When borrowings fall due, Related-party transactions |
| control-waareert-fy24 | control | 0 | 2 | no | - | Receivables ageing, Contingent liabilities, Related-party transactions |

With this few reports the intervals are wide. This shows whether the idea is worth pursuing; it does not establish an accuracy.

### Which check raised each flag

A check that fires on controls about as often as on cases is noise. Controls are healthy companies, so every count in the Controls column is a false alarm.

| Check | Cases | Controls | Controls it fired on |
|---|---|---|---|
| maturity:maturity_borrowings | 0 | 1 | control-cigniti-fy22 |
| auditor_report | 7 | 0 | - |
| caro:caro16_viii | 6 | 0 | - |
| ratios:leverage_interest_cover | 2 | 0 | - |
| caro:caro_vii | 1 | 0 | - |
| caro:caro16_iii_a | 1 | 0 | - |
| disclosures:disclosure_auditor_resigned | 1 | 0 | - |
| ratios:leverage_debt_equity | 1 | 0 | - |
| related_parties:rpt_loans_to_insiders | 1 | 0 | - |
| related_parties:rpt_top_purchase_insider | 1 | 0 | - |
| related_parties:rpt_top_sale_insider | 1 | 0 | - |

## Findings raised (high and medium)

### case-alok-fy16 (annexure not found)

- **high** [Events the company discloses] p.66: The auditor has resigned (p. 66)
- **medium** [Events the company discloses] p.25: An insolvency or winding-up proceeding is disclosed (p. 25, 26, 126, 171)
- **medium** [Events the company discloses] p.83: A default or delay in paying lenders is disclosed (p. 83, 85, 103)
- **medium** [Events the company discloses] p.55: Debt has been restructured, or a moratorium taken on it (p. 55, 112)

- statement reader: 4 period(s) read in 1.2s load + 0.6s read

### case-bhushansteel-fy16 (16 clauses (unknown))

- **high** [Auditor's CARO answers] p.34: The auditor's CARO 2016 answer on default on borrowings is not the clean one

- statement reader: 2 period(s) read in 0.8s load + 0.4s read

### case-brightcom-fy22 (20 clauses (unknown))

- **high** [Auditor's CARO answers] p.77: The auditor's CARO answer on statutory dues is not the clean one
- **medium** [Events the company discloses] p.44: A regulator or investigating agency has acted (p. 44, 47, 71, 122)
- **medium** [Events the company discloses] p.78: Shares or warrants were issued on a preferential basis (p. 78, 101)

- statement reader: 2 period(s) read in 2.2s load + 0.5s read

### case-ccd-fy19 (16 clauses (standalone))

- **medium** [Ratios the company discloses] p.34: Interest coverage ratio 1.47 (last year 1.64): interest cover of 1.47 leaves little room

- statement reader: 4 period(s) read in 4.5s load + 0.9s read

### case-dhfl-fy18 (annexure not found)

- **medium** [Events the company discloses] p.215: Within a year, 37% of what falls due is not covered by what falls in

- statement reader: 2 period(s) read in 2.1s load + 1.0s read

### case-futureretail-fy21 (16 clauses (standalone))

- **high** [Ratios the company discloses] p.6: Interest coverage ratio -0.27: earnings before interest and tax are negative: interest cover -0.27
- **high** [Ratios the company discloses] p.6: Debt-equity ratio 9.34 (last year 2.08): debt is 9.34 times equity
- **medium** [Ratios the company discloses] p.6: Current ratio 0.81: current ratio of 0.81: current liabilities exceed current assets
- **medium** [Related-party transactions] p.128: Guarantee under section 186 to a company that is not its own subsidiary, joint venture or associate: Future Enterprises Limited, 1,495.19
- **medium** [Events the company discloses] p.9: Debt has been restructured, or a moratorium taken on it (p. 9)
- **medium** [Events the company discloses] p.8: Shares or warrants were issued on a preferential basis (p. 8, 10, 52, 129)
- **medium** [Events the company discloses] p.125: Interest of 2.19 is due and unpaid to micro and small suppliers: they were paid late

- statement reader: 7 period(s) read in 1.1s load + 0.4s read

### case-gammon-fy18 (annexure not found)

- **medium** [Events the company discloses] p.13: An insolvency or winding-up proceeding is disclosed (p. 13, 51, 101)
- **medium** [Events the company discloses] p.4: A default or delay in paying lenders is disclosed (p. 4, 14, 54, 101, 164, 173 ...)
- **medium** [Events the company discloses] p.12: Debt has been restructured, or a moratorium taken on it (p. 12, 14, 84, 101, 102, 185)

- statement reader: 2 period(s) read in 1.7s load + 0.9s read

### case-gensol-fy24 (20 clauses (standalone))

- **high** [Related-party transactions] p.158: Loans, advances or guarantees given in the year to management, their relatives or companies they control: 7 parties, 232.66 in all
- **high** [Related-party transactions] p.156: The largest related-party customer in the year is a company the management or promoters control: Blu-Smart Mobility Private Limited, 85.23 (last year 18.7)
- **high** [Related-party transactions] p.156: The largest related-party supplier in the year is a company the management or promoters control: Gosolar Venture Private Limited, 12.47 (last year 0)
- **medium** [Auditor's CARO answers] p.101: The auditor's CARO answer on loans repayable on demand or without stated terms is not the clean one (standalone)
- **medium** [Events the company discloses] p.274: Shares or warrants were issued on a preferential basis (p. 274, 286, 287, 288)

- statement reader: 3 period(s) read in 1.9s load + 1.0s read

### case-gvkpower-fy16 (16 clauses (unknown))

- **medium** [Events the company discloses] p.144: A default or delay in paying lenders is disclosed (p. 144, 171)

- statement reader: 2 period(s) read in 1.7s load + 0.6s read

### case-hcc-fy18 (16 clauses (standalone))

- **high** [Auditor's CARO answers] p.74: The auditor's CARO 2016 answer on default on borrowings is not the clean one (standalone)
- **medium** [Auditor's CARO answers] p.73: The auditor's CARO 2016 answer on loans granted without a repayment schedule, or not repaid regularly is not the clean one (standalone)
- **medium** [Events the company discloses] p.135: A default or delay in paying lenders is disclosed (p. 135, 136, 189, 190, 199, 226 ...)
- **medium** [Events the company discloses] p.15: Debt has been restructured, or a moratorium taken on it (p. 15, 26, 28, 31, 36, 43 ...)
- **medium** [Events the company discloses] p.193: Interest of 1.2 is due and unpaid to micro and small suppliers: they were paid late

- statement reader: 2 period(s) read in 1.8s load + 0.8s read

### case-ilfstransport-fy18 (16 clauses (standalone))

- **medium** [Events the company discloses] p.290: A regulator or investigating agency has acted (p. 290)
- **medium** [Events the company discloses] p.290: A default or delay in paying lenders is disclosed (p. 290)

- statement reader: 2 period(s) read in 2.8s load + 1.3s read

### case-jaypeeinfratech-fy17 (17 clauses (unknown))

- **medium** [Events the company discloses] p.12: An insolvency or winding-up proceeding is disclosed (p. 12)
- **medium** [Events the company discloses] p.19: A default or delay in paying lenders is disclosed (p. 19)
- **medium** [Events the company discloses] p.20: Debt has been restructured, or a moratorium taken on it (p. 20, 57)

- statement reader: 3 period(s) read in 1.5s load + 0.5s read

### case-jyotistructures-fy16 (annexure not found)

- **medium** [Events the company discloses] p.40: A default or delay in paying lenders is disclosed (p. 40)
- **medium** [Events the company discloses] p.77: Debt has been restructured, or a moratorium taken on it (p. 77)

- statement reader: 2 period(s) read in 0.8s load + 0.3s read

### case-lancoinfratech-fy16 (16 clauses (unknown))

- **high** [Auditor's CARO answers] p.80: The auditor's CARO 2016 answer on default on borrowings is not the clean one
- **medium** [Events the company discloses] p.80: A default or delay in paying lenders is disclosed (p. 80, 151, 152, 154, 155, 156 ...)
- **medium** [Events the company discloses] p.12: Debt has been restructured, or a moratorium taken on it (p. 12, 13, 20, 57, 74, 80 ...)

- statement reader: 2 period(s) read in 1.3s load + 0.9s read

### case-monnetispat-fy16 (annexure not found)

- **medium** [Events the company discloses] p.58: A default or delay in paying lenders is disclosed (p. 58, 96, 122)
- **medium** [Events the company discloses] p.5: Debt has been restructured, or a moratorium taken on it (p. 5, 19)

- statement reader: 2 period(s) read in 1.1s load + 0.3s read

### case-parabolic-fy16 (annexure not found)

- **medium** [Events the company discloses] p.48: A default or delay in paying lenders is disclosed (p. 48, 82, 83)
- **medium** [Events the company discloses] p.7: Debt has been restructured, or a moratorium taken on it (p. 7, 10, 48, 66)

- statement reader: 2 period(s) read in 1.0s load + 0.3s read

### case-sintex-fy20 (16 clauses (unknown))

- **high** [Ratios the company discloses] p.42: Interest coverage ratio -0.9 (last year 1.19): earnings before interest and tax are negative: interest cover -0.9
- **high** [Auditor's CARO answers] p.67: The auditor's CARO 2016 answer on default on borrowings is not the clean one
- **medium** [Ratios the company discloses] p.42: Debt-equity ratio 2.29 (last year 1.49): debt is 2.29 times equity
- **medium** [Ratios the company discloses] p.42: Current ratio 0.41 (last year 0.96): current ratio of 0.41: current liabilities exceed current assets
- **medium** [Events the company discloses] p.5: An insolvency or winding-up proceeding is disclosed (p. 5, 64)
- **medium** [Events the company discloses] p.12: A default or delay in paying lenders is disclosed (p. 12, 63, 67, 88, 91, 92 ...)
- **medium** [Events the company discloses] p.51: A credit rating was downgraded (p. 51)

- statement reader: 2 period(s) read in 1.2s load + 0.5s read

### case-srei-fy21 (16 clauses (standalone))

- **high** [Auditor's CARO answers] p.110: The auditor's CARO 2016 answer on default on borrowings is not the clean one (standalone)
- **medium** [Auditor's CARO answers] p.110: The auditor's CARO 2016 answer on managerial remuneration under section 197 is not the clean one (standalone)
- **medium** [Events the company discloses] p.261: A credit rating was downgraded (p. 261)
- **medium** [Events the company discloses] p.262: Foreign-currency borrowing the company says is not hedged

- statement reader: 2 period(s) read in 3.2s load + 1.3s read

### case-unitech-fy17 (16 clauses (standalone))

- **high** [Auditor's CARO answers] p.55: The auditor's CARO 2016 answer on terms of loans, guarantees or investments prejudicial to the company is not the clean one (standalone)
- **high** [Auditor's CARO answers] p.57: The auditor's CARO 2016 answer on default on borrowings is not the clean one (standalone)
- **medium** [Events the company discloses] p.27: A default or delay in paying lenders is disclosed (p. 27, 50, 141, 146, 226)

- statement reader: 3 period(s) read in 2.5s load + 1.1s read

### case-videocon-fy17 (16 clauses (unknown))

- **high** [Auditor's CARO answers] p.52: The auditor's CARO 2016 answer on default on borrowings is not the clean one

- statement reader: 2 period(s) read in 1.5s load + 0.7s read

### case-wockhardt-fy14 (annexure not found)

- **medium** [Events the company discloses] p.37: Debt has been restructured, or a moratorium taken on it (p. 37, 66, 110)
- **medium** [Events the company discloses] p.80: Interest of 0.21 is due and unpaid to micro and small suppliers: they were paid late
- **medium** [Events the company discloses] p.21: The report mentions a US FDA warning letter, import alert or OAI status

- statement reader: 2 period(s) read in 1.3s load + 0.5s read

### control-adityabirlacapital-fy21 (16 clauses (unknown))

- **medium** [Events the company discloses] p.209: A default or delay in paying lenders is disclosed (p. 209, 331)
- **medium** [Events the company discloses] p.153: Shares or warrants were issued on a preferential basis (p. 153)

- statement reader: 2 period(s) read in 2.7s load + 1.0s read

### control-avenuesupermarts-fy21 (16 clauses (unknown))

- **medium** [Events the company discloses] p.51: A regulator or investigating agency has acted (p. 51)
- **medium** [Events the company discloses] p.35: An insolvency or winding-up proceeding is disclosed (p. 35)

- statement reader: 2 period(s) read in 1.3s load + 0.6s read

### control-bajajfinance-fy21 (annexure not found)

- **medium** [Events the company discloses] p.132: Debt has been restructured, or a moratorium taken on it (p. 132, 251)
- **medium** [Events the company discloses] p.32: A credit rating was downgraded (p. 32, 70)
- **medium** [Events the company discloses] p.13: A moratorium on about 45.6% of the book

- statement reader: 2 period(s) read in 2.5s load + 0.8s read

### control-bajajfinserv-fy22 (21 clauses (standalone))

- **medium** [Receivables ageing] p.137: 6.8% of trade receivables has been outstanding over a year past its due date
- **medium** [Events the company discloses] p.261: The auditor has resigned (p. 261)

- statement reader: 3 period(s) read in 2.6s load + 0.8s read

### control-cholamandalam-fy21 (16 clauses (unknown))

- **medium** [Events the company discloses] p.40: An insolvency or winding-up proceeding is disclosed (p. 40)
- **medium** [Events the company discloses] p.164: A default or delay in paying lenders is disclosed (p. 164)
- **medium** [Events the company discloses] p.57: Debt has been restructured, or a moratorium taken on it (p. 57, 176)
- **medium** [Events the company discloses] p.131: Shares or warrants were issued on a preferential basis (p. 131, 221, 222)
- **medium** [Events the company discloses] p.25: A moratorium on about 76% of the book
- **medium** [Events the company discloses] p.167: Within a month, 34% of what falls due is not covered by what falls in
- **medium** [Events the company discloses] p.167: Within a year, 17% of what falls due is not covered by what falls in

- statement reader: 9 period(s) read in 2.1s load + 0.8s read

### control-cigniti-fy22 (17 clauses (standalone))

- **high** [When borrowings fall due] p.188: 100% of borrowings fall due within a year (26% of the liabilities in the table)
- **medium** [Events the company discloses] p.191: A regulator or investigating agency has acted (p. 191)

- statement reader: 2 period(s) read in 1.9s load + 0.9s read

### control-jswsteel-fy16 (15 clauses (unknown))

- **medium** [Events the company discloses] p.41: A credit rating was downgraded (p. 41)

- statement reader: 2 period(s) read in 2.2s load + 0.9s read

### control-kpigreen-fy24 (annexure not found)

- nothing at high or medium

- statement reader: 2 period(s) read in 1.9s load + 0.9s read

### control-lt-fy16 (16 clauses (unknown))

- **medium** [Events the company discloses] p.220: A default or delay in paying lenders is disclosed (p. 220)

- statement reader: 12 period(s) read in 3.5s load + 1.6s read

### control-nucleus-fy22 (20 clauses (unknown))

- **medium** [Auditor's CARO answers] p.105: The auditor's CARO answer on loans granted without a repayment schedule, or not repaid regularly is not the clean one
- **medium** [Events the company discloses] p.247: Shares or warrants were issued on a preferential basis (p. 247)

- statement reader: 2 period(s) read in 2.3s load + 1.0s read

### control-sasken-fy22 (20 clauses (standalone))

- nothing at high or medium

- statement reader: 2 period(s) read in 2.4s load + 0.9s read

### control-shriramtransport-fy21 (annexure not found)

- **medium** [Events the company discloses] p.44: A regulator or investigating agency has acted (p. 44)
- **medium** [Events the company discloses] p.305: A default or delay in paying lenders is disclosed (p. 305)

- statement reader: 7 period(s) read in 3.5s load + 1.3s read

### control-suzlon-fy25 (17 clauses (standalone))

- **medium** [Receivables ageing] p.386: 11.2% of trade receivables has been outstanding over a year past its due date
- **medium** [Receivables ageing] p.386: 3.5% of trade receivables is marked credit impaired

- statement reader: 3 period(s) read in 2.5s load + 1.1s read

### control-tatasteel-fy16 (16 clauses (unknown))

- **medium** [Ratios the company discloses] p.144: Current ratio 0.68 (last year 0.88): current ratio of 0.68: current liabilities exceed current assets
- **medium** [Events the company discloses] p.64: A credit rating was downgraded (p. 64, 65)
- **medium** [Events the company discloses] p.172: Interest of 0.72 is due and unpaid to micro and small suppliers: they were paid late

- statement reader: 2 period(s) read in 2.3s load + 0.8s read

### control-trent-fy21 (16 clauses (unknown))

- **medium** [Auditor's CARO answers] p.143: The auditor's CARO 2016 answer on managerial remuneration under section 197 is not the clean one
- **medium** [Events the company discloses] p.102: A default or delay in paying lenders is disclosed (p. 102)
- **medium** [Events the company discloses] p.66: Same-store sales fell 23%

- statement reader: 2 period(s) read in 1.6s load + 0.5s read

### control-waareert-fy24 (17 clauses (unknown))

- **medium** [Auditor's CARO answers] p.142: The auditor's CARO answer on loans repayable on demand or without stated terms is not the clean one
- **medium** [Events the company discloses] p.174: Interest of 40.15 is due and unpaid to micro and small suppliers: they were paid late

- statement reader: 3 period(s) read in 1.9s load + 0.7s read

## What this scorecard does not show

- Precision of the findings. That needs a person to look at `items.csv` against the PDF and fill the verdict column; then run `npm run score:notes -- --marked items.csv`.
- Recall. Nobody has listed every receivables table, CARO answer or contingent liability in these reports, so what was missed is unknown.
- Anything about reports that were not in the folder. The author chose these; a different set will give different numbers.
