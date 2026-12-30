# The last sums that did not add up, and the printed ratios (30 December 2026)

Every period in the seed was re-read and its four sums checked: **24 of 464 were off before, 1 of 478 now**. Of the 100 ratios the companies print, 5 differed
from Sentinel's working; **1 does now**, 56 agree and 43 cannot be checked (they need lines the statements do not hold, such as loan repayments). The
back-test gives the same flags and rates on all 37 reports. `tests/sentinel/sum-layouts.test.ts` fails if any seeded sum goes off again.

| Layout | Where it showed | Now |
|---|---|---|
| **Income printed between other income and total income** ("Finance income"; insurance premium) | Cigniti (4 periods), DHFL FY2016-17 consolidated, Suzlon (no "Other income" line at all) | Added, operating lines to revenue and the rest to other income, only when the printed total income proves it. Suzlon's EBITDA now matches the 1,857.23 crore its directors' report prints |
| **A joint ventures' share on its own line** under the associates' share, or worded "Joint Venture Companies" | IL&FS Transportation consolidated (2), Aditya Birla Capital consolidated (2) | Added to the associates' share; a note page's line is not |
| **An "Exceptional items" or "Tax expense" heading with no figures**, its total printed with no label under the lines | Sasken (its tax had not been read at all), HCC, Sintex | Read when the lines above add up to it in every column; the exceptional sign is set by income less expenses less profit before tax |
| **A label wrapped over two lines** ("PROFIT BEFORE EXCEPTIONAL ITEMS" / "AND TAX"; "... ASSOCIATES AND" / "MINORITY INTEREST 842.79") | Wockhardt consolidated: minority interest stored as the profit before it | Read whole; "Revenue from operations (net)" now wins over the gross line above it |
| **Non-controlling interest inside the equity section** | Unitech consolidated (2) | Counted with the liabilities when the balance sheet only adds up with it |
| **A repeated "Total Tax:" block after a discontinued operation** | Srei FY2019-20 standalone: continuing deferred tax (10.02) read in place of the total 6.37 | The lines under the total heading win |
| **A printed line no field holds**: profit before tax from discontinued operations inside a total profit before tax; a gain on disposal of a holding below profit before tax | Srei FY2019-20, Videocon FY2016-17 consolidated | Recorded in the period's notes ("Sum bridge"), and the sum shows as adding up with that line named. Videocon's minority share sign is set to match |
| **Signs lost with a shifted font** | Wockhardt FY2013-14 consolidated: every tax line decoded with its sign reversed | Only on such a PDF, and only when the reversed total closes the profit lines |
| **Shriram Transport's copy drops capital letters** ("rot before tax"), so its statements cannot be found | Tax read as current + deferred, leaving out "Tax adjustment for earlier years"; the associate's share below tax missing | Its four periods are kept and corrected against pp.97 and 221 (`data/report-seed/corrections.json`); the seed script refuses a correction that does not close the profit lines |
| **Ratio table titled for one basis on a page that names the other** | Bajaj Finserv p.33: "Significant standalone ratios" checked against the consolidated figures | The table's own title decides |
| **Company definitions not tried**: net margin before exceptional items; EBIT without other income | Suzlon FY2023-24 net margin 10.99%, FY2024-25 ROCE 22.68% | Both definitions are tried; both agree |

**Still off, and why.** Wockhardt FY2012-13 consolidated tax: its deferred tax credit and the discontinued operation's profit after tax both depend on
brackets the shifted font lost, so the sum cannot be closed from the text. KPI Green FY2023-24 inventory turnover (1.95) is worked from cost of goods
sold, which its statement does not print as one line.

# Layouts before Ind AS, group profit lines, and a check on every period (29 December 2026, second part)

| Fault | Where it showed | Now |
|---|---|---|
| **Balance sheets before Ind AS were not read**: their section totals have no label ("SHAREHOLDERS' FUNDS" over a bare 21,752.96; "TOTAL" twice) | JSW Steel, Lanco, Alok, Bhushan, DHFL, Jaypee, Jyoti, Parabolic, Videocon: no total assets, equity, current assets or liabilities, so liquidity and leverage said "No data" | Each bare line under its heading is read as that section's total; a group's minority interest section is counted with the liabilities. Total assets read: 76 to 108 periods; whole balance sheets checked: 58 to 82, every one balancing. Still not read: Bajaj Finserv, GVK, L&T, Monnet, Tata Steel |
| **Schedule letters in place of note numbers** ("Finance costs  P", "Current tax  Q(5)") stopped the label matching | L&T: no finance costs, depreciation or tax | Read: finance costs 1,449.04, tax 1,377.65 |
| **"Extraordinary item"** and "profit before exceptional and extraordinary items" were not read | Videocon FY2016-17, Monnet, L&T | Read as the exceptional line, signed by the profit lines |
| **No place for a group's associates' and minority shares**, so a group's profit could not be checked | JSW Steel, GVK, Alok, Coffee Day, HCC | Two new figures, `share_of_associates` and `minority_interest` (database file `20261229000000_sentinel_group_profit_lines.sql`), signed so that profit before tax - tax + associates - minority = profit for the year |
| A finding whose title names its page showed the page twice ("(p. 41) (p.41)") | JSW Steel's rating downgrade | Shown once |

**Do the figures add up?** The Statements page now shows the four sums for every period, and for any that is off, the gap and the line to check
(`app/sentinel/lib/sumChecks.ts`). Over the seeded companies, sums that are off fell from 50 to 16 of about 400 checked: income 5, profit before tax 6,
profit for the year 5, balance sheet 0. Those left: Cigniti prints total income with a line the reader does not add; DHFL FY2016-17 consolidated, IL&FS
Transportation and Aditya Birla Capital read a total that leaves a line out; Srei FY2019-20 adds discontinued operations; Sasken FY2020-21 prints its
exceptional total with no label; Videocon FY2016-17 adds a gain on disposal of subsidiaries below profit before tax; Shriram Transport's periods come from
the earlier copies and were not re-read. They show on the page as "Off by", which is the point.

**Back-test.** The same flags, findings and rates on all 37 reports.

# Accuracy check against the printed pages (29 December 2026)

Every seeded figure, total and finding page was held against the 37 back-test reports in the project folder, read with the same text the app reads
(pdf-parse). Four sums were checked on every period: revenue + other income = total income; total income - total expenses - exceptional items = profit
before tax; profit before tax - tax = profit for the year; total assets = total liabilities + total equity.

| Fault | Where it showed | Now |
|---|---|---|
| **Tax left out the MAT credit lines.** A tax block printed with no labelled total was taken as current + deferred tax only | JSW Steel FY2015-16 standalone: stored (1,676.98), printed (1,568.25); FY2014-15 1,801.32 against 1,082.44. Also DHFL, Cholamandalam, Gensol, Jyoti, Parabolic, Sintex, Srei, Unitech | MAT credit, MAT credit reversed and tax of earlier years on the same page are added, a "Less:" credit taken off. 19 tax figures changed or newly read; each is the printed tax, and 17 now tie to the printed profit (JSW consolidated prints profit after associates and minority interest) |
| **A note page's tax was used in place of the statement's** | Coffee Day FY2018-19 consolidated: 24.37 from a note on p.247; the statement prints current 81.05 and deferred (15.29) | The statement's own lines win: 65.76 |
| **Total expenses in the EBITDA layout** was stored before finance costs and depreciation, which inventory and payable days are worked from | Lanco Infratech FY2015-16 standalone: 2,238.55 | Both lines are added only when the printed profit before tax proves it: 3,274.47 |
| **Exceptional items stored with the wrong sign** where the associates' share is printed between them and profit before tax, or the line before them reads "Profit before tax and exceptional item" | Coffee Day FY2018-19 and FY2017-18, DHFL FY2016-17, HCC FY2017-18 and FY2016-17 consolidated: gains stored as charges and charges as gains, which also moved the worked-out EBITDA | The sign is settled against the line straight after the exceptional items; 6 periods corrected |
| **A CARO finding cited the page its clause starts on**, not the page of the sentence it quotes | Gensol, Waaree (clause (iii)(f)), Tech Mahindra (clause (xi), p.437 for words on p.438) | The page of the quoted words |

**Page numbers in the seed.** The seed is now read from the report copies in the project folder, so every page it cites opens on the right page of
those copies. Of the findings that quote the report, 102 cite the page the words are on, 4 cited the next or previous page before this change (fixed
above), and 2 Future Retail findings cite the lease note while quoting the company's own definition on p.6, which is correct. The seed made on 25 December was
read from other copies of the same reports (Bajaj Finance's runs 14 pages longer), so its pages did not match these. Shriram Transport's copy in
the folder cannot be read (no revenue line is found), so its four periods are kept from that earlier reading.

**Back-test.** All 37 reports give the same flags, findings and rates as before.

**Still not adding up, and why.** Profit before tax - tax = profit for the year fails on 12 of 90 periods. JSW Steel and GVK consolidated print profit for the year after the share of associates and minority interest, so the sum is not expected to hold there; Alok and Videocon consolidated are not yet checked.
Srei FY2019-20 standalone (prior-year column) reads the continuing operations' deferred tax, not the total. Shriram Transport's periods come from
the earlier copies and were not re-read. Income less expenses fails on 18 of 122 periods. Coffee Day and HCC print the share of associates between exceptional items
and profit before tax, so it is not expected to hold there. Monnet Ispat prints its exceptional items as three lines with no total, Sasken FY2020-21
prints its exceptional total on a line with no label, and Videocon FY2016-17 consolidated calls its gain an "extraordinary item"; these are not read yet. Srei
adds discontinued operations after the total. Aditya Birla Capital, Future Retail FY2019-20, IL&FS Transportation and L&T are not yet checked;
L&T also has no finance cost,
depreciation or tax read. These are listed, not guessed at.

# Statement figures re-read from fresh PDFs (25 December 2026)

46 real annual reports (the 37 backtest reports and 9 lenders'), 3,348 figures in total, were read before and after each change and every figure that moved was compared with the printed page. The changes were found by trying to add Shriram Transport to the reference companies.

| Fault | Where it showed | Now |
|---|---|---|
| The day the accounts were signed, printed above the table, was taken as a column: a year ending 29 April 2021 | Shriram Transport FY2020-21 (an "FY22" that does not exist), FY2018-19 | A column date must be a month's last day, or its first for an opening balance sheet |
| **The note number was taken as the year's figure**, and the figure moved to the year before | Tata Steel, Coffee Day, Trent, Mahindra Finance, Cholamandalam FY2018-19, ICICI Bank | None left, on these 46 reports, in any year the Import page accepts |
| "March 31,2020" (no space) was read as March 2031 | Cholamandalam, Gensol, Yes Bank | Read as printed |
| On a cash flow page, "Payables" is the year's movement; it was stored as the balance | Cholamandalam FY2020-21 (137.28; the balance sheet prints 236.01) | Not read from a cash flow page |
| "Subordinated debts" was left out of a lender's debt | Bajaj Finance | 131,645.38, the sum of the four printed lines |

**Reference companies corrected.** Tata Steel's FY2015-16 trade payables were stored as 11 (printed 20,367.57) and its EBITDA as 3,638.78. The corrected 7,585.65 ties to a line the reader does not use: the directors' report prints profit before finance cost, depreciation, exceptional items and tax of 11,511.31, which less other income of 3,925.66 is 7,585.65. The other three of its period and basis pairs tie the same way. Coffee Day's exceptional items were 57 (printed 98.10) and tax 32 (printed 24.37).

Shriram Transport and Future Retail's consolidated years are added. Wockhardt is still left out: no year can be read from its FY2013-14 report.

**Effect on the backtest.** The flags on all 37 reports are unchanged. Trent is one of the backtest's held-out controls, and its page layout was used to fix the reader, so it is no longer unseen for statement figures. Its flags did not change.

**Known remainder.** Three note numbers are still read as figures, all in one Trent column that the Import page refuses. Cholamandalam's standalone FY2019-20 payables read 202.20 against 202.90 printed: a line of 70 lakh is missed. Coverage is uneven, and nobody other than the author's tool has checked these figures.
