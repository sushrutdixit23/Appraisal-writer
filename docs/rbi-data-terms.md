# RBI data: what Sentinel may do with it

**Checked.** The RBI website's own Disclaimer page (`rbi.org.in/Scripts/Disclaimer.aspx`), fetched from this environment.

**Not checked.** `data.rbi.org.in` (the Database on Indian Economy) and `dbieold.rbi.org.in`: this environment's network does not allow those hosts, so their terms could not be read. A search summary says the old DBIE disclaimer permits reproduction with acknowledgement of the source, but that is a summary of a page on the old domain. The Handbook of Statistics and individual reports (Financial Stability Report and so on) may carry their own notices; none was read.

## What the RBI website's Copyright Policy says

- Material "may be reproduced accurately and without modification, subject to appropriate acknowledgement of the RBI as the source."
- That permission does not cover material marked as a third party's copyright.
- Reproducing it "shall not be construed as endorsement, sponsorship, affiliation or approval by RBI."
- Separately, the contents are provided "as is", with no warranty of accuracy or currency, and are not financial advice.

## What that means for Sentinel

1. **A figure shown as RBI printed it, with its table, date and a link, is allowed on the website's terms.** Name the RBI publication and the date.
2. **A figure Sentinel changes is not covered by "without modification".** A sector median, a re-based ratio or a merged series is Sentinel's own work built on RBI data. Label it that way ("computed by Sentinel from RBI data"), never as an RBI statistic, and do not imply RBI backs it. Whether that use needs RBI's permission is a legal question these terms do not settle; if it matters, ask RBI or a lawyer.
3. **Never present RBI data as endorsement.** No RBI name or logo in positioning.
4. **Keep the "as is" limit in front of the reader**: say which publication and date, and that Sentinel has not audited it.
5. **Nothing was built.** Sentinel's sector patterns today come from the user's own portfolio (`sectorPatterns.ts`), not from RBI. A feature that brings RBI series in (for example sector credit quality for context on a bank or NBFC) needs three things first: the terms of the specific publication, a choice of which series, and a place in the reader that keeps "the words printed and their page" as its rule. Say which series you want and I will check that publication's own notice before writing any code.
