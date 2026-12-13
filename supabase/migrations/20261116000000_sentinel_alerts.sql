-- The early-warning alert desk: each warning sign Sentinel finds on a borrower becomes an alert with a clock, and an alert is closed only when two different
-- people have signed it: the maker (the company's owner, the analyst) proposes an outcome with a note, and a checker (a second person the owner named) agrees,
-- or sends it back. RBI's Fraud Risk Management Directions, 2026 ask lenders to examine an EWS alert within a set time (para 14 for commercial banks: preferably
-- not more than 30 days); the default here is 30 days and each lender's own indicator can set another.
-- NOT APPLIED: run it in the Supabase SQL editor (safe to run twice). Nothing breaks before it is run: the alerts page says the desk is not set up yet.
--
--   sentinel_workspace_checkers  who may check alerts on a company. Added by the owner by email; the row is claimed (checker_id filled) the first time that
--                                person signs in with that email and opens the alerts page. Revoking keeps the row, with revoked_at set.
--   sentinel_ews_indicators      the lender's own early-warning list: its code and wording, which Sentinel checks feed it, and its turnaround in days.
--   sentinel_alerts              one row per warning sign per company, raised once (unique alert_key), never deleted by the app.
--   sentinel_alert_events        the history of every alert, written ONLY by the trigger below, and append-only: it cannot be changed or deleted, except
--                                when its company (and so its alert) is deleted.
--
-- The state machine is enforced here, not only in the server route, so a bug in the app cannot close an alert with one signature:
--   open      -> proposed   the maker proposes an outcome (no_concern, monitor or escalate) with a note of at least 3 characters
--   proposed  -> open       the checker sends it back, with a note
--   proposed  -> closed     the checker agrees with no_concern or monitor; the checker must not be the maker
--   proposed  -> escalated  the checker agrees with escalate (the account goes to the lender's red-flag review); the checker must not be the maker
--   closed and escalated are final.
-- All four tables are read and written only through the app's server routes (service role); no policy is added, so with row-level security on they are
-- closed to direct browser access.

create table if not exists sentinel_workspace_checkers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references sentinel_workspaces(id) on delete cascade,
  owner_id uuid not null,
  checker_email text not null check (checker_email = lower(btrim(checker_email)) and checker_email like '%_@_%'),
  checker_id uuid,
  added_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint sentinel_workspace_checkers_not_owner check (checker_id is null or checker_id <> owner_id),
  unique (workspace_id, checker_email)
);
create index if not exists sentinel_workspace_checkers_email_idx on sentinel_workspace_checkers (checker_email);
create index if not exists sentinel_workspace_checkers_checker_idx on sentinel_workspace_checkers (checker_id);

create table if not exists sentinel_ews_indicators (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  code text not null check (length(btrim(code)) between 1 and 40),
  label text not null check (length(btrim(label)) between 3 and 400),
  checks text[] not null default '{}',
  tat_days integer not null default 30 check (tat_days between 1 and 180),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists sentinel_alerts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references sentinel_workspaces(id) on delete cascade,
  owner_id uuid not null,
  alert_key text not null,
  source text not null check (source in ('annual_report', 'filing', 'manual')),
  check_id text not null,
  indicator_code text,
  indicator_label text,
  title text not null,
  detail text,
  page integer,
  evidence_url text,
  severity text not null check (severity in ('high', 'medium')),
  status text not null default 'open' check (status in ('open', 'proposed', 'closed', 'escalated')),
  raised_at timestamptz not null default now(),
  due_at timestamptz not null,
  maker_id uuid,
  maker_outcome text check (maker_outcome in ('no_concern', 'monitor', 'escalate')),
  maker_note text,
  made_at timestamptz,
  checker_id uuid,
  checker_note text,
  checked_at timestamptz,
  constraint sentinel_alerts_due_after_raised check (due_at > raised_at),
  unique (workspace_id, alert_key)
);
create index if not exists sentinel_alerts_owner_idx on sentinel_alerts (owner_id, status);
create index if not exists sentinel_alerts_workspace_idx on sentinel_alerts (workspace_id, status);

create table if not exists sentinel_alert_events (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references sentinel_alerts(id) on delete cascade,
  workspace_id uuid not null,
  actor_id uuid,
  action text not null check (action in ('raised', 'proposed', 'sent_back', 'closed', 'escalated')),
  from_status text,
  to_status text not null,
  outcome text,
  note text,
  at timestamptz not null default now()
);
create index if not exists sentinel_alert_events_alert_idx on sentinel_alert_events (alert_id, at);

create or replace function sentinel_alerts_guard() returns trigger language plpgsql as $$
begin
  if old.status in ('closed', 'escalated') then
    raise exception 'alert % is % and cannot change', old.id, old.status;
  end if;
  if new.workspace_id <> old.workspace_id or new.owner_id <> old.owner_id or new.alert_key <> old.alert_key or new.check_id <> old.check_id
     or new.raised_at <> old.raised_at or new.due_at <> old.due_at or new.source <> old.source then
    raise exception 'an alert''s company, key, check, source and clock cannot be changed';
  end if;
  if new.status = old.status then
    return new;
  end if;
  if old.status = 'proposed' and not exists (
    select 1 from sentinel_workspace_checkers c where c.workspace_id = new.workspace_id and c.checker_id = new.checker_id and c.revoked_at is null) then
    raise exception 'only a checker the owner named for this company, and not revoked, can decide on a proposal';
  end if;
  if old.status = 'open' and new.status = 'proposed' then
    if new.maker_id is null or new.maker_outcome is null or new.maker_note is null or length(btrim(new.maker_note)) < 3 then
      raise exception 'a proposal needs the maker, an outcome and a note';
    end if;
    if new.maker_id <> new.owner_id then
      raise exception 'only the company''s owner proposes an outcome';
    end if;
  elsif old.status = 'proposed' and new.status = 'open' then
    if new.checker_id is null or new.checker_note is null or length(btrim(new.checker_note)) < 3 then
      raise exception 'sending an alert back needs the checker and a note';
    end if;
  elsif old.status = 'proposed' and new.status in ('closed', 'escalated') then
    if new.checker_id is null or new.maker_id is null or new.checker_id = new.maker_id then
      raise exception 'an alert is closed only by a checker who is not its maker';
    end if;
    if new.status = 'closed' and new.maker_outcome not in ('no_concern', 'monitor') then
      raise exception 'an alert the maker proposed to escalate cannot be closed; escalate it or send it back';
    end if;
    if new.status = 'escalated' and new.maker_outcome <> 'escalate' then
      raise exception 'only an alert proposed for escalation can be escalated';
    end if;
  else
    raise exception 'an alert cannot go from % to %', old.status, new.status;
  end if;
  return new;
end $$;

drop trigger if exists sentinel_alerts_guard on sentinel_alerts;
create trigger sentinel_alerts_guard before update on sentinel_alerts for each row execute function sentinel_alerts_guard();

create or replace function sentinel_alerts_log() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    insert into sentinel_alert_events (alert_id, workspace_id, actor_id, action, from_status, to_status, outcome, note)
      values (new.id, new.workspace_id, null, 'raised', null, new.status, null, null);
  elsif new.status <> old.status then
    insert into sentinel_alert_events (alert_id, workspace_id, actor_id, action, from_status, to_status, outcome, note)
      values (new.id, new.workspace_id,
        case when new.status = 'proposed' then new.maker_id else new.checker_id end,
        case new.status when 'proposed' then 'proposed' when 'open' then 'sent_back' else new.status end,
        old.status, new.status, new.maker_outcome,
        case when new.status = 'proposed' then new.maker_note else new.checker_note end);
  end if;
  return new;
end $$;

drop trigger if exists sentinel_alerts_log on sentinel_alerts;
create trigger sentinel_alerts_log after insert or update on sentinel_alerts for each row execute function sentinel_alerts_log();

create or replace function sentinel_alert_events_append_only() returns trigger language plpgsql as $$
begin
  -- A delete is allowed only when the alert itself is already gone (its company was deleted and the cascade is removing the history with it).
  if tg_op = 'DELETE' and not exists (select 1 from sentinel_alerts where id = old.alert_id) then
    return old;
  end if;
  raise exception 'alert history is append-only';
end $$;

drop trigger if exists sentinel_alert_events_append_only on sentinel_alert_events;
create trigger sentinel_alert_events_append_only before update or delete on sentinel_alert_events for each row execute function sentinel_alert_events_append_only();

alter table sentinel_workspace_checkers enable row level security;
alter table sentinel_ews_indicators enable row level security;
alter table sentinel_alerts enable row level security;
alter table sentinel_alert_events enable row level security;
