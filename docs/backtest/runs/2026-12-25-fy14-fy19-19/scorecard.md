# Sentinel notes reader - scorecard

Run on 2026-12-25 over the PDFs in `a local folder of the public BSE copies`. Not a claim of accuracy: see the end of this file.

## What each reader found, per report

A zero means the reader did not recognise that note in that report. It is not a statement that the note is clean.

| Report | Pages | Receivables ageing | Ratios the company discloses | Auditor's CARO answers | Contingent liabilities | When borrowings fall due | Related-party transactions | Events the company discloses | High | Medium | Time |
|---|---|---|---|---|---|---|---|---|---|---|---|
| case-alok-fy16 | 179 | 0 | 0 | 0 | 2 | 0 | 18 | 2061 | 1 | 3 | 0.7s |
| case-bhushansteel-fy16 | 103 | 0 | 0 | 11 | 11 | 0 | 62 | 1544 | 1 | 0 | 0.5s |
| case-ccd-fy19 | 321 | 0 | 2 | 12 | 13 | 1 | 12 | 3444 | 0 | 1 | 0.9s |
| case-dhfl-fy18 | 266 | 0 | 0 | 0 | 7 | 0 | 4 | 3073 | 0 | 0 | 1.0s |
| case-gammon-fy18 | 212 | 0 | 0 | 0 | 63 | 11 | 14 | 2802 | 0 | 3 | 1.0s |
| case-gvkpower-fy16 | 181 | 0 | 0 | 11 | 3 | 0 | 50 | 1950 | 0 | 1 | 0.8s |
| case-hcc-fy18 | 270 | 0 | 0 | 12 | 31 | 16 | 22 | 3459 | 1 | 4 | 1.0s |
| case-ilfstransport-fy18 | 344 | 0 | 0 | 13 | 4 | 0 | 76 | 3216 | 0 | 2 | 1.1s |
| case-jaypeeinfratech-fy17 | 132 | 0 | 0 | 8 | 0 | 17 | 0 | 2089 | 0 | 3 | 0.5s |
| case-jyotistructures-fy16 | 120 | 0 | 0 | 0 | 6 | 0 | 0 | 1138 | 0 | 2 | 0.2s |
| case-lancoinfratech-fy16 | 213 | 0 | 0 | 11 | 12 | 0 | 0 | 2351 | 1 | 2 | 0.6s |
| case-monnetispat-fy16 | 136 | 0 | 0 | 0 | 17 | 0 | 0 | 1256 | 0 | 2 | 0.2s |
| case-parabolic-fy16 | 101 | 0 | 0 | 0 | 3 | 0 | 12 | 1144 | 0 | 2 | 0.2s |
| case-unitech-fy17 | 238 | 0 | 0 | 13 | 0 | 15 | 0 | 3443 | 2 | 1 | 0.6s |
| case-videocon-fy17 | 116 | 0 | 0 | 13 | 1 | 0 | 0 | 2419 | 1 | 1 | 0.6s |
| case-wockhardt-fy14 | 142 | 0 | 1 | 0 | 0 | 0 | 6 | 1628 | 0 | 1 | 0.3s |
| control-jswsteel-fy16 | 258 | 0 | 0 | 10 | 6 | 0 | 62 | 2993 | 0 | 1 | 0.5s |
| control-lt-fy16 | 413 | 0 | 1 | 14 | 0 | 0 | 0 | 4645 | 0 | 1 | 1.0s |
| control-tatasteel-fy16 | 301 | 0 | 2 | 11 | 10 | 0 | 78 | 4712 | 0 | 3 | 0.6s |

## Tie-outs: receivables gross less allowance against the net figure printed on the page

| Report | Tables | Tied | No match | Not testable | No-match pages |
|---|---|---|---|---|---|
| case-alok-fy16 | 0 | 0 | 0 | 0 | - |
| case-bhushansteel-fy16 | 0 | 0 | 0 | 0 | - |
| case-ccd-fy19 | 0 | 0 | 0 | 0 | - |
| case-dhfl-fy18 | 0 | 0 | 0 | 0 | - |
| case-gammon-fy18 | 0 | 0 | 0 | 0 | - |
| case-gvkpower-fy16 | 0 | 0 | 0 | 0 | - |
| case-hcc-fy18 | 0 | 0 | 0 | 0 | - |
| case-ilfstransport-fy18 | 0 | 0 | 0 | 0 | - |
| case-jaypeeinfratech-fy17 | 0 | 0 | 0 | 0 | - |
| case-jyotistructures-fy16 | 0 | 0 | 0 | 0 | - |
| case-lancoinfratech-fy16 | 0 | 0 | 0 | 0 | - |
| case-monnetispat-fy16 | 0 | 0 | 0 | 0 | - |
| case-parabolic-fy16 | 0 | 0 | 0 | 0 | - |
| case-unitech-fy17 | 0 | 0 | 0 | 0 | - |
| case-videocon-fy17 | 0 | 0 | 0 | 0 | - |
| case-wockhardt-fy14 | 0 | 0 | 0 | 0 | - |
| control-jswsteel-fy16 | 0 | 0 | 0 | 0 | - |
| control-lt-fy16 | 0 | 0 | 0 | 0 | - |
| control-tatasteel-fy16 | 0 | 0 | 0 | 0 | - |

No match is not proof of an error (a report may print its net on another page); it is the list to look at first.

## Backtest (pre-registered protocol: docs/backtest/PROTOCOL.md)

- Cases flagged before the event: **8 of 12 (67%; 95% interval 39%-86%)**
  - cases the readers were never tuned on: **5 of 6 (83%; 95% interval 44%-97%)**
  - cases the readers were tuned on (shows the layout is read, not that a new failure would be caught): 3 of 6 (50%; 95% interval 19%-81%)
- Controls flagged (false alarms): **0 of 3 (0%; 95% interval 0%-56%)**
- Hard controls (distressed, survived) flagged: 0 of 2 (0%; 95% interval 0%-66%)

Run but left out of every rate above, because the protocol counts only a company with a dated failure and a report published before it:

- case-gammon-fy18 (not flagged): No event: IBBI lists 25 tribunal orders on it up to April 2024 and none is an admission.
- case-hcc-fy18 (flagged): No event found: its lenders restructured the debt outside the insolvency code (completed September 2022). The 2018 insolvency was its affiliate Lavasa, not HCC.
- case-jaypeeinfratech-fy17 (not flagged): Its report came out after the event: its notice is dated 29 November 2017 and signed by the resolution professional.
- case-wockhardt-fy14 (not flagged): No event found after the report. A winding-up petition was admitted and then stayed in March 2011, three years before it.

| Report | Label | High | Medium | Flagged | Top finding | Readers that did not recognise their note |
|---|---|---|---|---|---|---|
| case-alok-fy16 | case (unseen) | 1 | 3 | yes | [Events the company discloses] p.67 The auditor has resigned (p. 67) | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due |
| case-bhushansteel-fy16 | case (unseen) | 2 | 0 | yes | [Auditor's CARO answers] p.34 The auditor's CARO 2016 answer on default on borrowings is not the clean one | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| case-ccd-fy19 | case (tuned on) | 0 | 1 | no | - | Receivables ageing |
| case-dhfl-fy18 | case (unseen) | 0 | 0 | no | - | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due |
| case-gammon-fy18 | case (tuned on) | 0 | 3 | no | - | Receivables ageing, Ratios the company discloses, Auditor's CARO answers |
| case-gvkpower-fy16 | case (tuned on) | 1 | 1 | yes | auditor's report: qualified | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| case-hcc-fy18 | case (tuned on) | 2 | 4 | yes | [Auditor's CARO answers] p.74 The auditor's CARO 2016 answer on default on borrowings is not the clean one (standalone) | Receivables ageing, Ratios the company discloses |
| case-ilfstransport-fy18 | case (tuned on) | 0 | 2 | no | - | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| case-jaypeeinfratech-fy17 | case (tuned on) | 0 | 3 | no | - | Receivables ageing, Ratios the company discloses, Contingent liabilities, Related-party transactions |
| case-jyotistructures-fy16 | case (unseen) | 1 | 2 | yes | auditor's report: qualified | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due, Related-party transactions |
| case-lancoinfratech-fy16 | case (unseen) | 2 | 2 | yes | [Auditor's CARO answers] p.81 The auditor's CARO 2016 answer on default on borrowings is not the clean one | Receivables ageing, Ratios the company discloses, When borrowings fall due, Related-party transactions |
| case-monnetispat-fy16 | case (unseen) | 1 | 2 | yes | auditor's report: qualified | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due, Related-party transactions |
| case-parabolic-fy16 | case (tuned on) | 0 | 2 | no | - | Receivables ageing, Ratios the company discloses, Auditor's CARO answers, When borrowings fall due |
| case-unitech-fy17 | case (tuned on) | 2 | 1 | yes | [Auditor's CARO answers] p.55 The auditor's CARO 2016 answer on terms of loans, guarantees or investments prejudicial to the company is not the clean one (standalone) | Receivables ageing, Ratios the company discloses, Contingent liabilities, Related-party transactions |
| case-videocon-fy17 | case (tuned on) | 2 | 1 | yes | [Auditor's CARO answers] p.52 The auditor's CARO 2016 answer on default on borrowings is not the clean one | Receivables ageing, Ratios the company discloses, When borrowings fall due, Related-party transactions |
| case-wockhardt-fy14 | case (tuned on) | 0 | 1 | no | - | Receivables ageing, Auditor's CARO answers, Contingent liabilities, When borrowings fall due |
| control-jswsteel-fy16 | control (hard) | 0 | 1 | no | - | Receivables ageing, Ratios the company discloses, When borrowings fall due |
| control-lt-fy16 | control | 0 | 1 | no | - | Receivables ageing, Contingent liabilities, When borrowings fall due, Related-party transactions |
| control-tatasteel-fy16 | control (hard) | 0 | 3 | no | - | Receivables ageing, When borrowings fall due |

With this few reports the intervals are wide. This shows whether the idea is worth pursuing; it does not establish an accuracy.

### Which check raised each flag

A check that fires on controls about as often as on cases is noise. Controls are healthy companies, so every count in the Controls column is a false alarm.

| Check | Cases | Controls | Controls it fired on |
|---|---|---|---|
| auditor_report | 6 | 0 | - |
| caro:caro16_viii | 4 | 0 | - |
| caro:caro16_iii_a | 1 | 0 | - |
| disclosures:disclosure_auditor_resigned | 1 | 0 | - |

## Findings raised (high and medium)

### case-alok-fy16 (annexure not found)

- **high** [Events the company discloses] p.67: The auditor has resigned (p. 67)
- **medium** [Events the company discloses] p.26: An insolvency or winding-up proceeding is disclosed (p. 26, 27, 127, 172)
- **medium** [Events the company discloses] p.84: A default or delay in paying lenders is disclosed (p. 84, 86, 104)
- **medium** [Events the company discloses] p.56: Debt has been restructured, or a moratorium taken on it (p. 56, 113)

- statement reader: 2 period(s) read in 1.6s load + 0.7s read

### case-bhushansteel-fy16 (16 clauses (unknown))

- **high** [Auditor's CARO answers] p.34: The auditor's CARO 2016 answer on default on borrowings is not the clean one

- statement reader: 3 period(s) read in 0.8s load + 0.5s read

### case-ccd-fy19 (16 clauses (standalone))

- **medium** [Ratios the company discloses] p.35: Interest coverage ratio 1.47 (last year 1.64): interest cover of 1.47 leaves little room

- statement reader: 4 period(s) read in 4.8s load + 0.9s read

### case-dhfl-fy18 (annexure not found)

- nothing at high or medium

- statement reader: 2 period(s) read in 2.3s load + 1.0s read

### case-gammon-fy18 (annexure not found)

- **medium** [Events the company discloses] p.13: An insolvency or winding-up proceeding is disclosed (p. 13, 51, 101)
- **medium** [Events the company discloses] p.4: A default or delay in paying lenders is disclosed (p. 4, 14, 54, 101, 164, 173 ...)
- **medium** [Events the company discloses] p.12: Debt has been restructured, or a moratorium taken on it (p. 12, 14, 84, 101, 102, 185)

- statement reader: 2 period(s) read in 2.0s load + 1.0s read

### case-gvkpower-fy16 (16 clauses (unknown))

- **medium** [Events the company discloses] p.144: A default or delay in paying lenders is disclosed (p. 144, 171)

- statement reader: 2 period(s) read in 1.8s load + 0.8s read

### case-hcc-fy18 (16 clauses (standalone))

- **high** [Auditor's CARO answers] p.74: The auditor's CARO 2016 answer on default on borrowings is not the clean one (standalone)
- **medium** [Auditor's CARO answers] p.73: The auditor's CARO 2016 answer on loans granted without a repayment schedule, or not repaid regularly is not the clean one (standalone)
- **medium** [Events the company discloses] p.135: A default or delay in paying lenders is disclosed (p. 135, 136, 189, 190, 199, 226 ...)
- **medium** [Events the company discloses] p.15: Debt has been restructured, or a moratorium taken on it (p. 15, 26, 28, 31, 36, 43 ...)
- **medium** [Events the company discloses] p.193: Interest of 1.2 is due and unpaid to micro and small suppliers: they were paid late

- statement reader: 2 period(s) read in 1.8s load + 1.0s read

### case-ilfstransport-fy18 (16 clauses (standalone))

- **medium** [Events the company discloses] p.290: A regulator or investigating agency has acted (p. 290)
- **medium** [Events the company discloses] p.290: A default or delay in paying lenders is disclosed (p. 290)

- statement reader: 2 period(s) read in 2.4s load + 1.1s read

### case-jaypeeinfratech-fy17 (17 clauses (unknown))

- **medium** [Events the company discloses] p.12: An insolvency or winding-up proceeding is disclosed (p. 12)
- **medium** [Events the company discloses] p.19: A default or delay in paying lenders is disclosed (p. 19)
- **medium** [Events the company discloses] p.20: Debt has been restructured, or a moratorium taken on it (p. 20, 57)

- statement reader: 3 period(s) read in 1.3s load + 0.5s read

### case-jyotistructures-fy16 (annexure not found)

- **medium** [Events the company discloses] p.40: A default or delay in paying lenders is disclosed (p. 40)
- **medium** [Events the company discloses] p.77: Debt has been restructured, or a moratorium taken on it (p. 77)

- statement reader: 2 period(s) read in 0.8s load + 0.2s read

### case-lancoinfratech-fy16 (16 clauses (unknown))

- **high** [Auditor's CARO answers] p.81: The auditor's CARO 2016 answer on default on borrowings is not the clean one
- **medium** [Events the company discloses] p.81: A default or delay in paying lenders is disclosed (p. 81, 152, 153, 155, 156, 157 ...)
- **medium** [Events the company discloses] p.13: Debt has been restructured, or a moratorium taken on it (p. 13, 14, 21, 58, 75, 81 ...)

- statement reader: 2 period(s) read in 1.1s load + 0.6s read

### case-monnetispat-fy16 (annexure not found)

- **medium** [Events the company discloses] p.59: A default or delay in paying lenders is disclosed (p. 59, 97, 123)
- **medium** [Events the company discloses] p.6: Debt has been restructured, or a moratorium taken on it (p. 6, 20)

- statement reader: 2 period(s) read in 0.7s load + 0.2s read

### case-parabolic-fy16 (annexure not found)

- **medium** [Events the company discloses] p.48: A default or delay in paying lenders is disclosed (p. 48, 82, 83)
- **medium** [Events the company discloses] p.7: Debt has been restructured, or a moratorium taken on it (p. 7, 10, 48, 66)

- statement reader: 2 period(s) read in 0.6s load + 0.2s read

### case-unitech-fy17 (16 clauses (standalone))

- **high** [Auditor's CARO answers] p.55: The auditor's CARO 2016 answer on terms of loans, guarantees or investments prejudicial to the company is not the clean one (standalone)
- **high** [Auditor's CARO answers] p.57: The auditor's CARO 2016 answer on default on borrowings is not the clean one (standalone)
- **medium** [Events the company discloses] p.27: A default or delay in paying lenders is disclosed (p. 27, 50, 141, 146, 226)

- statement reader: 3 period(s) read in 1.5s load + 0.6s read

### case-videocon-fy17 (16 clauses (unknown))

- **high** [Auditor's CARO answers] p.52: The auditor's CARO 2016 answer on default on borrowings is not the clean one
- **medium** [Events the company discloses] p.52: A default or delay in paying lenders is disclosed (p. 52)

- statement reader: 2 period(s) read in 0.8s load + 0.6s read

### case-wockhardt-fy14 (annexure not found)

- **medium** [Events the company discloses] p.45: The report mentions a US FDA warning letter, import alert or OAI status

- statement reader: 2 period(s) read in 1.0s load + 0.3s read

### control-jswsteel-fy16 (15 clauses (unknown))

- **medium** [Events the company discloses] p.42: A credit rating was downgraded (p. 42)

- statement reader: 2 period(s) read in 1.3s load + 0.5s read

### control-lt-fy16 (16 clauses (unknown))

- **medium** [Events the company discloses] p.221: A default or delay in paying lenders is disclosed (p. 221)

- statement reader: 12 period(s) read in 1.9s load + 1.0s read

### control-tatasteel-fy16 (16 clauses (unknown))

- **medium** [Ratios the company discloses] p.145: Current ratio 0.68 (last year 0.88): current ratio of 0.68: current liabilities exceed current assets
- **medium** [Events the company discloses] p.65: A credit rating was downgraded (p. 65, 66)
- **medium** [Events the company discloses] p.173: Interest of 0.72 is due and unpaid to micro and small suppliers: they were paid late

- statement reader: 2 period(s) read in 1.6s load + 0.6s read

## What this scorecard does not show

- Precision of the findings. That needs a person to look at `items.csv` against the PDF and fill the verdict column; then run `npm run score:notes -- --marked items.csv`.
- Recall. Nobody has listed every receivables table, CARO answer or contingent liability in these reports, so what was missed is unknown.
- Anything about reports that were not in the folder. The author chose these; a different set will give different numbers.
