-- A request ceiling shared by every server instance. The app used to count requests in each instance's own memory, so on serverless hosting the
-- real ceiling was the limit times the number of instances a burst reached. The server now asks this function instead: it records one hit and
-- answers 0 (allowed) or the number of seconds to wait. If the function is missing, the app falls back to the old in-memory count, so running
-- this migration is an improvement, not a requirement.
--
-- Called only by the server (service role). Row-level security is on with no policy, and the function is not executable by the browser's roles.

create table if not exists sentinel_rate_hits (
  id bigserial primary key,
  bucket text not null,
  key text not null,
  hit_at timestamptz not null default now()
);
create index if not exists sentinel_rate_hits_lookup on sentinel_rate_hits (bucket, key, hit_at);
alter table sentinel_rate_hits enable row level security;

create or replace function sentinel_rate_hit(p_bucket text, p_key text, p_max integer, p_window_seconds integer)
returns integer language plpgsql as $$
declare
  n integer;
  oldest timestamptz;
begin
  -- One caller at a time per person and bucket, so two simultaneous requests cannot both slip under the limit.
  perform pg_advisory_xact_lock(hashtext(p_bucket || ':' || p_key));
  delete from sentinel_rate_hits where bucket = p_bucket and key = p_key and hit_at < now() - make_interval(secs => p_window_seconds);
  -- Housekeeping for people who never come back: an occasional sweep of anything older than a day.
  if random() < 0.01 then delete from sentinel_rate_hits where hit_at < now() - interval '1 day'; end if;
  select count(*), min(hit_at) into n, oldest from sentinel_rate_hits where bucket = p_bucket and key = p_key;
  if n >= p_max then
    return greatest(1, ceil(extract(epoch from (oldest + make_interval(secs => p_window_seconds) - now())))::integer);
  end if;
  insert into sentinel_rate_hits (bucket, key) values (p_bucket, p_key);
  return 0;
end $$;

do $$
begin
  revoke all on function sentinel_rate_hit(text, text, integer, integer) from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on function sentinel_rate_hit(text, text, integer, integer) from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then revoke all on function sentinel_rate_hit(text, text, integer, integer) from authenticated; end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function sentinel_rate_hit(text, text, integer, integer) to service_role; end if;
end $$;
