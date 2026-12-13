-- Sentinel - the filing watcher also keeps the risk events a lender's early-warning policy names, not only new results and annual reports:
-- an insolvency petition, a default or delay in paying lenders, the statutory auditor resigning, a credit rating cut or put under watch,
-- promoter shares pledged or a pledge invoked, and the CFO, CEO, MD or an independent director resigning. Each is also raised on the
-- alert desk (20261116000000_sentinel_alerts.sql) with its clock.
--
-- Widens the kind check on sentinel_filings. Safe to run twice. Run after 20261107000000_sentinel_filings_and_discussion.sql.

alter table sentinel_filings drop constraint if exists sentinel_filings_kind_check;
alter table sentinel_filings add constraint sentinel_filings_kind_check
  check (kind in ('results', 'annual_report', 'insolvency', 'default', 'auditor_resigned', 'rating_downgrade', 'pledge', 'kmp_resigned'));
