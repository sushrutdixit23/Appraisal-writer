-- Sentinel - two more risk events the filing watcher keeps: results that are late, deferred or not approved by the audit committee, and a
-- forensic audit, search or investigation. Each is also raised on the alert desk with its clock, like the others.
--
-- Widens the kind check on sentinel_filings. Safe to run twice. Run after 20261117000000_sentinel_filing_risk_events.sql. Until it is run the
-- database refuses an announcement of these two kinds, and the watcher reports that company as failed.

alter table sentinel_filings drop constraint if exists sentinel_filings_kind_check;
alter table sentinel_filings add constraint sentinel_filings_kind_check
  check (kind in ('results', 'annual_report', 'insolvency', 'default', 'auditor_resigned', 'results_delayed', 'investigation', 'rating_downgrade', 'pledge', 'kmp_resigned'));
