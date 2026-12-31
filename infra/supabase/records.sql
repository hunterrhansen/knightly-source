-- Saved games and learning progress. Apply after study.sql, which creates knightly_sync.
-- knightly_data is never an exposed Data API schema: clients only call sync_records.
begin;
create schema knightly_data;
revoke all on schema knightly_data from public, anon, authenticated;
grant usage on schema knightly_data to authenticated;

create sequence knightly_data.revisions;
revoke all on sequence knightly_data.revisions from public, anon, authenticated;
grant usage on sequence knightly_data.revisions to authenticated;

-- Events are append-only, a day only gains progress, and the newest edit of anything else wins.
create table knightly_data.records (
  owner_id text not null,
  kind text not null check (kind in (
    'game', 'mistake_card', 'threat_card', 'day',
    'setting', 'account', 'player', 'puzzle_feedback', 'rating_snapshot',
    'card_review', 'threat_review', 'puzzle_attempt', 'game_review', 'unannounced_answer'
  )),
  id text not null check (length(id) between 1 and 200),
  updated_at timestamptz not null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 1000000),
  revision bigint not null default nextval('knightly_data.revisions'),
  primary key (owner_id, kind, id)
);
create index records_changes on knightly_data.records (owner_id, revision);
alter table knightly_data.records enable row level security;
revoke all on knightly_data.records from public, anon, authenticated;
grant select, insert, update on knightly_data.records to authenticated;
create policy own_records on knightly_data.records to authenticated
  using (owner_id = (select auth.jwt()->>'sub'))
  with check (owner_id = (select auth.jwt()->>'sub'));

create function knightly_data.merge_day(old jsonb, new jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select old || coalesce(jsonb_object_agg(
    key, case when old->key = 'true'::jsonb then old->key else value end), '{}'::jsonb)
  from jsonb_each(new)
$$;
revoke all on function knightly_data.merge_day(jsonb, jsonb) from public, anon;
grant execute on function knightly_data.merge_day(jsonb, jsonb) to authenticated;

-- Saves this device's changes, then returns what changed after `since`, oldest first.
-- Call again with the returned revision until `more` is false. A retry changes nothing.
create function knightly_sync.sync_records(
  owner_id text, changes jsonb default '[]', since bigint default 0, page_size int default 100
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  events constant text[] := array[
    'card_review', 'threat_review', 'puzzle_attempt', 'game_review', 'unannounced_answer'];
  page jsonb;
  last bigint;
begin
  if $1 is null or $1 is distinct from (auth.jwt()->>'sub') then
    raise exception 'Session mismatch';
  end if;
  if jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes) > 500 then
    raise exception 'Send at most 500 changes';
  end if;
  page_size := least(greatest(page_size, 1), 500);
  if jsonb_array_length(changes) > 0 then
    -- One writer per owner, so revisions become visible in order and no device skips one.
    perform pg_advisory_xact_lock(hashtextextended($1, 0));
    insert into knightly_data.records as r (owner_id, kind, id, updated_at, data)
      select distinct on (x.kind, x.id)
        -- A device clock running ahead must not win every later merge.
        $1, x.kind, x.id, least(x.updated_at, now()), x.data
      from jsonb_to_recordset(changes) as x(kind text, id text, updated_at timestamptz, data jsonb)
      order by x.kind, x.id, x.updated_at desc
      on conflict on constraint records_pkey do update set
        updated_at = greatest(r.updated_at, excluded.updated_at),
        data = case
          when r.kind <> 'day' then excluded.data
          when excluded.updated_at >= r.updated_at then knightly_data.merge_day(r.data, excluded.data)
          else knightly_data.merge_day(excluded.data, r.data)
        end,
        revision = nextval('knightly_data.revisions')
      where not r.kind = any (events) and r.data is distinct from excluded.data
        and (r.kind = 'day' or excluded.updated_at > r.updated_at);
  end if;
  select coalesce(jsonb_agg(to_jsonb(s) - 'owner_id' order by s.revision), '[]'), max(s.revision)
    into page, last
    from (select * from knightly_data.records r
          where r.owner_id = $1 and r.revision > since
          order by r.revision limit page_size) s;
  return jsonb_build_object(
    'records', page,
    'revision', coalesce(last, since),
    'more', exists (select from knightly_data.records r where r.owner_id = $1 and r.revision > last));
end $$;
revoke all on function knightly_sync.sync_records(text, jsonb, bigint, int) from public, anon;
grant execute on function knightly_sync.sync_records(text, jsonb, bigint, int) to authenticated;
commit;
