-- Apply to an isolated Supabase project with Clerk third-party auth enabled.
begin;
create schema knightly_sync;
revoke all on schema knightly_sync from public, anon, authenticated;
grant usage on schema knightly_sync to authenticated;
create table public.study_runs (
  owner_id text not null,
  day date not null,
  id text not null check (id ~ '^[a-z0-9-]{1,60}$'),
  ply integer not null check (ply between 0 and 86400),
  seconds integer not null check (seconds between 0 and 86400),
  solved integer not null check (solved between 0 and 86400),
  primary key (owner_id, day, id)
);
alter table public.study_runs enable row level security;
revoke all on public.study_runs from public, anon, authenticated;
grant select, insert, update on public.study_runs to authenticated;
create policy own_runs on public.study_runs to authenticated
  using (owner_id = (select auth.jwt()->>'sub'))
  with check (owner_id = (select auth.jwt()->>'sub'));

create function knightly_sync.sync_study(owner_id text, entries jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if $1 is null or $1 is distinct from (auth.jwt()->>'sub') then
    raise exception 'Session mismatch';
  end if;
  insert into public.study_runs as r
    select $1,x.day,x.id,x.ply,x.seconds,x.solved
    from jsonb_to_recordset(entries) as x(day date,id text,ply int,seconds int,solved int)
    order by x.day,x.id
    on conflict on constraint study_runs_pkey do update set
      ply=greatest(r.ply,excluded.ply),seconds=greatest(r.seconds,excluded.seconds),
      solved=greatest(r.solved,excluded.solved)
    where r.ply<excluded.ply or r.seconds<excluded.seconds or r.solved<excluded.solved;
  return (select coalesce(jsonb_agg(to_jsonb(s)-'owner_id'),'[]'::jsonb)
          from public.study_runs s where s.owner_id=$1);
end $$;
revoke all on function knightly_sync.sync_study(text,jsonb) from public, anon;
grant execute on function knightly_sync.sync_study(text,jsonb) to authenticated;
commit;
