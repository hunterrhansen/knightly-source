-- Run in an isolated test database after study.sql as a role that can SET ROLE.
begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"test_phone_owner","role":"authenticated"}',true);
do $$
declare
  sample jsonb := '[{"day":"2026-12-29","id":"phone","seconds":300,"ply":15,"solved":7}]';
  result jsonb;
begin
  perform knightly_sync.sync_study('test_phone_owner',sample);
  result := knightly_sync.sync_study('test_phone_owner',jsonb_set(sample,'{0,seconds}','2'));
  if not result @> sample then raise exception 'older upload overwrote progress'; end if;
  result := knightly_sync.sync_study('test_phone_owner',jsonb_set(sample,'{0,id}','"web"'));
  if jsonb_array_length(result) <> 2 then raise exception 'duplicate or missing sessions'; end if;
  perform set_config('request.jwt.claims','{"sub":"test_other","role":"authenticated"}',true);
  if exists(select from public.study_runs where owner_id='test_phone_owner') then
    raise exception 'cross-account read';
  end if;
  begin
    perform knightly_sync.sync_study('test_phone_owner',sample);
    raise exception 'cross-account upload accepted';
  exception when raise_exception then
    if sqlerrm <> 'Session mismatch' then raise; end if;
  end;
end $$;
rollback;
