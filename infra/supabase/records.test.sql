-- Rollback-only checks. Run after records.sql as a role that can SET ROLE.
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"test_owner","role":"authenticated"}', true);
do $$
declare
  first jsonb; got jsonb; mark bigint;
  card jsonb := '{"kind":"mistake_card","id":"g/1","updated_at":"2026-12-02T10:00:00Z","data":{"due":"2026-12-09"}}';
  review jsonb := '{"kind":"card_review","id":"e1","updated_at":"2026-12-02T10:00:00Z","data":{"correct":true}}';
  day jsonb := '{"kind":"day","id":"2026-12-02","updated_at":"2026-12-02T10:00:00Z","data":{"goal":true,"game":false}}';
begin
  first := knightly_sync.sync_records('test_owner', jsonb_build_array(card, review, day));
  if jsonb_array_length(first->'records') <> 3 then raise exception 'upload lost records'; end if;
  mark := (first->>'revision')::bigint;

  got := knightly_sync.sync_records('test_owner', jsonb_build_array(card, review, day), mark);
  if got->'records' <> '[]' or (got->>'revision')::bigint <> mark then raise exception 'retry changed records'; end if;

  got := knightly_sync.sync_records('test_owner', jsonb_build_array(
    jsonb_set(jsonb_set(card, '{updated_at}', '"2026-12-01T10:00:00Z"'), '{data,due}', '"2026-12-03"'),
    jsonb_set(review, '{data,correct}', 'false')), mark);
  if got->'records' <> '[]' then raise exception 'older card or edited event was accepted'; end if;

  got := knightly_sync.sync_records('test_owner', jsonb_build_array(
    jsonb_set(jsonb_set(card, '{updated_at}', '"2026-12-03T10:00:00Z"'), '{data,due}', '"2026-12-20"'),
    jsonb_set(jsonb_set(day, '{updated_at}', '"2026-12-01T09:00:00Z"'), '{data}', '{"goal":false,"game":true}')), mark);
  if not got->'records' @> '[{"id":"g/1","data":{"due":"2026-12-20"}}]' then raise exception 'newer card lost'; end if;
  if not got->'records' @> '[{"id":"2026-12-02","data":{"goal":true,"game":true}}]' then raise exception 'day lost progress'; end if;
  if jsonb_array_length(got->'records') <> 2 then raise exception 'unchanged records were sent again'; end if;

  perform knightly_sync.sync_records('test_owner', jsonb_build_array(jsonb_set(card, '{updated_at}', '"2099-01-01T00:00:00Z"')));
  if exists (select from knightly_data.records where updated_at > now()) then raise exception 'future clock accepted'; end if;

  got := knightly_sync.sync_records('test_owner', '[]', 0, 2);
  if not (got->>'more')::boolean or jsonb_array_length(got->'records') <> 2 then raise exception 'first page wrong'; end if;
  got := knightly_sync.sync_records('test_owner', '[]', (got->>'revision')::bigint, 2);
  if (got->>'more')::boolean or jsonb_array_length(got->'records') <> 1 then raise exception 'last page wrong'; end if;

  perform set_config('request.jwt.claims', '{"sub":"test_other","role":"authenticated"}', true);
  if exists (select from knightly_data.records) then raise exception 'cross-account read'; end if;
  got := knightly_sync.sync_records('test_other');
  if got->'records' <> '[]' then raise exception 'cross-account sync'; end if;
  begin
    insert into knightly_data.records values ('test_owner', 'day', 'x', now(), '{}');
    raise exception 'cross-account write accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform knightly_sync.sync_records('test_owner');
    raise exception 'cross-account call accepted';
  exception when raise_exception then
    if sqlerrm <> 'Session mismatch' then raise; end if;
  end;
end $$;
reset role;
set local role anon;
do $$ begin
  perform knightly_sync.sync_records('test_owner');
  raise exception 'signed-out call accepted';
exception when insufficient_privilege then null;
end $$;
rollback;
