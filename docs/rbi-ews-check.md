# RBI early-warning wording: what was checked

Checked on 8 December 2026 against the pages on www.rbi.org.in (read directly, not through a summary).

| RBI document | Reference | Says |
| --- | --- | --- |
| [Circular on loan frauds](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=9713&Mode=0), 7 May 2015, to scheduled commercial banks and All India Select Financial Institutions | RBI/2014-15/590, DBS.CO.CFMC.BC.No.007/23.04.001/2014-15 | Appendix I: "Some Early Warning signals which should alert the bank officials about some wrongdoings in the loan accounts which may turn out to be fraudulent", about 40 items. |
| [NBFC Fraud Risk Management Directions, 2026](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13590), 31 July 2026 | RBI/DoS/2026-27/463 | In force on issue. Chapter III (Upper and Middle Layer NBFCs): each NBFC "shall identify appropriate early warning indicators" under a Board-approved framework (paragraphs 13 to 15). It lists no indicators; paragraph 19 says the broad indicators "may illustratively" be based on "transactional data of accounts, financial performance of borrowers, market intelligence and conduct of the borrowers". Paragraph 59 repeals the earlier NBFC fraud directions. |
| [NBFC Master Directions on Fraud Risk Management](https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12704), 15 July 2024 | RBI/DOS/2024-25/120 | Same position as 2026: no indicator list. Now repealed by the 2026 Directions. |

## What changed in Sentinel

- Five of the seven indicators in the checklist matched Appendix I word for word (one had lost its closing words, "in the borrower's balance sheet"). Two did not appear in Appendix I as we had them: "Default in undisputed payment to the statutory bodies as declared in the Annual report", and "Significant reduction in the stake of promoter/director or increase in the encumbered shares". All seven now carry Appendix I's own wording, and `tests/sentinel/ews.test.ts` fails if any is edited.
- The earlier source note said the list came from "a law-firm summary of the RBI Master Directions (15 July 2024)". That was wrong: neither NBFC text lists these indicators. The note now names the 2015 circular and says that RBI's 2026 NBFC directions leave the indicators to each lender.

## Not checked

- Whether a later circular or master direction for banks has replaced Appendix I. The 2015 circular was for banks; I did not look for its successors.
- The two wordings that did not match Appendix I may come from another RBI document. I did not find one.
- The page text came from the site's HTML, not the PDF. Quote the PDF if you cite the wording publicly.
