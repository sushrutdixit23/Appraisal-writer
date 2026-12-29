# RBI early-warning wording: what was checked

Checked on www.rbi.org.in, reading the pages directly: first on 8 December 2026, and again on 25 December 2026 to settle whether the 2015 list was still in force. **It is not.**

## The chain

| In force | RBI document | Reference | Early-warning indicators |
| --- | --- | --- | --- |
| 7 May 2015 to 1 July 2016 | [Framework for dealing with loan frauds](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=9713&Mode=0) | RBI/2014-15/590, DBS.CO.CFMC.BC.No.007/23.04.001/2014-15 | Appendix I: an illustrative list. **Repealed** by the 2016 Directions (item 2 of their Annex III). |
| 1 July 2016 to 15 July 2024 | [Master Directions on Frauds, commercial banks and select FIs](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=10477), updated 3 July 2017 | DBS.CO.CFMC.BC.No.1/23.04.001/2016-17 | **Annex II: 42 items. The last list RBI published.** Superseded by the 2024 Directions. |
| 15 July 2024 to 31 July 2026 | [Fraud Risk Management in Commercial Banks and AIFIs](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12702) (and a parallel [NBFC text](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12704)) | RBI/DOS/2024-25/118 (NBFCs: 120) | None listed. The board's Risk Management Committee approves the bank's own indicators. |
| Since 31 July 2026 | [Commercial Banks – Fraud Risk Management Directions, 2026](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13641) (and [NBFCs](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13590)) | RBI/DoS/2026-27/412 (NBFCs: 463) | None listed. Paragraph 14: the committee "shall approve the EWS indicators". Paragraph 19: the broad indicators "may illustratively" be based on "transactional data of accounts, financial performance of borrowers, market intelligence and conduct of the borrowers". Paragraph 67 repeals the earlier directions. |

## What changed in Sentinel

- **8 December.** The seven indicators were reworded to match the 2015 Appendix I, and a wrong source note (a law firm's summary of the 2024 directions) was corrected.
- **25 December.** They are now worded as in the 2016 Annex II, the last list RBI published: items 1(a), 17, 34, 38, 39, 30 and 41. The two wordings that could not be traced on 8 December ("Default in undisputed payment to the statutory bodies as declared in the Annual report" and the one on encumbered promoter shares) are items 1(a) and 41 of that annex, so the original wording had come from the later list.
- The app says beside the checklist that the list is no longer in force and that each lender approves its own. `tests/sentinel/ews.test.ts` fails if any of the seven is edited.

## Still true

- The list is illustrative and withdrawn. A bank using Sentinel would replace it with the indicators its own committee approved.
- 35 of the 42 items are not in the checklist. Most need the bank's own records (cheques, stock audits, letters of credit), not a filing.
- The page text came from the site's HTML, not the PDF. Quote the PDF if you cite the wording publicly.

## Each lender's own list (the Warning list page)

Because paragraph 14 leaves the indicators to each lender's committee, the checklist above is a template. The Warning list page
(`/sentinel/warning-list`, lib/ewsPolicy.ts, migration `20261230000000_sentinel_ews_policy.sql`) lets a lender make it theirs:

- switch any indicator off (the template's seven, the six read from the filing, and the seven signs in the figures);
- put an indicator in the committee's own words, and mark it high or medium;
- record who approved the list and on what date.

The list changes what is shown and counted, never what is read: an indicator switched off is still tested, and the Overview
says how many are hidden and whose list it is. One list per person, private to them, closed to the browser.
