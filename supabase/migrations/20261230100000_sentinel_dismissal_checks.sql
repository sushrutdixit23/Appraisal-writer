-- Finding decisions: a dismissal now needs a second person. The owner who dismisses a finding proposes it, with the reason; a checker the owner named on
-- the alert desk (sentinel_workspace_checkers) agrees or sends it back with a note. Until a checker agrees, the memo lists the finding as "dismissal
-- proposed", not as dismissed. Keeping a finding needs no second person.
--
-- Safe to run twice. Run after 20261115000000_sentinel_finding_decisions.sql and 20261116000000_sentinel_alerts.sql. Dismissals made before this file
-- had no checker, so they are set to wait for one. Until it is run, the app reports that dismissals cannot be saved yet and keeps working otherwise.

alter table sentinel_finding_decisions add column if not exists review_status text not null default 'agreed';
alter table sentinel_finding_decisions add column if not exists checker_id uuid;
alter table sentinel_finding_decisions add column if not exists checker_note text;
alter table sentinel_finding_decisions add column if not exists checked_at timestamptz;
alter table sentinel_finding_decisions drop constraint if exists sentinel_finding_decisions_review_status;
alter table sentinel_finding_decisions add constraint sentinel_finding_decisions_review_status check (review_status in ('proposed', 'agreed', 'sent_back'));
-- A checker is never the person who dismissed the finding.
alter table sentinel_finding_decisions drop constraint if exists sentinel_finding_decisions_checker_not_owner;
alter table sentinel_finding_decisions add constraint sentinel_finding_decisions_checker_not_owner check (checker_id is null or checker_id <> owner_id);
update sentinel_finding_decisions set review_status = 'proposed' where decision = 'dismiss' and checker_id is null and review_status = 'agreed';
create index if not exists sentinel_finding_decisions_review_idx on sentinel_finding_decisions (workspace_id, review_status);
