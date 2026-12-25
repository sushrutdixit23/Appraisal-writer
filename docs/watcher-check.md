# The filing watcher and the annual-report fetch, checked against the live BSE feed (25 December 2026)

Until this date both had only been tested on made-up replies. They were then run from a development machine, through the app's own code. They have **not** been run from the hosted app, whose address BSE may treat differently.

## The feed answers, and its labels were wrong in places

1,449 real announcements of 18 companies (the FY2020 to FY2025 backtest reports' companies, in the months around each report) were labelled and read by eye.

| Problem found | Fix |
|---|---|
| 79 of 175 announcements labelled *results* were adverts, meeting notices, trading-window closures, calls or slides | BSE's own category is read as well as the text: 96 remain |
| 6 of 10 *insolvency* alerts were mergers before the same tribunal (Future Retail's scheme meetings, Waaree's scheme order) | A convened meeting or a scheme of arrangement is not an insolvency unless the text says so. The 4 left are all Srei's |
| Sintex's 4 quarterly disclosures of defaults were missed: "Defaults On Payment", plural | Raised as *default* |
| 5 resignations of independent directors were missed: BSE writes "Resignation of Director - ... Independent Director" | Raised |
| Annual reports headed "Notice of the Annual General Meeting and Annual Report" were dropped as meeting notices | Anything BSE files under Regulation 34 is the annual report |

## Then 16 companies the rules had not been written on

Reliance Power, Vodafone Idea, Reliance Communications, SpiceJet, Zee, IndusInd Bank, Adani Enterprises, Infosys, Hindustan Unilever, Dish TV, PC Jeweller, Rajesh Exports, Reliance Infrastructure, GTL Infrastructure, Dilip Buildcon and Religare, April to December 2024: 1,893 announcements.

- **Risk events: 26 raised, and the headline of all 26 matches its label** (11 insolvency, 9 default, 5 key people leaving, 1 pledge). That is the headline only. Two are PC Jeweller *leaving* insolvency, one is about Zee's promoter and not the company, and a default disclosure's figures are in the attached file, which is not opened.
- **Results: 61 of 68 right.** The other 7 were call recordings, a transcript and a slide deck under "General". Fixed afterwards.
- **Annual reports: 15 found, 4 missed.** The four are Regulation 34 filings headed as meeting notices. Fixed afterwards; one of the 15 is a press release about Infosys's US filing.

The last two fixes were made after seeing these companies, so the corrected figures are not a fresh test. The labels were judged by the same tool that wrote the rules, not by an outsider.

## What it cannot see

A credit-rating letter often says only "Credit Rating - intimation attached". The direction is in the PDF, so nothing is raised: of 34 unlabelled announcements that looked relevant in the first set, 19 were rating letters, a few of them upgrades. A question from the exchange about a news report ("Clarification sought") is not raised either.

## The annual-report fetch

Found and downloaded through `findAnnualReport`, `attachmentUrls` and `downloadPdf`:

| Company | Filed | Size |
|---|---|---|
| Tata Consultancy Services | 15 May 2026 | 17.4 MB |
| Bajaj Finance | 7 July 2026 | 23.1 MB |

Two bugs surfaced. For TCS the first version chose a *letter telling shareholders where the report is*, because it was newer; BSE's Regulation 34 filing is now preferred. For Bajaj Finance it found nothing, because the filing is headed as a meeting notice. BSE's separate annual-report list refuses automated requests (403) and is not used.
