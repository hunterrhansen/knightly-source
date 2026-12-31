-- Loads one converted account. Running it twice changes nothing, and it never
-- replaces a record that already exists. Usage:
--   psql "$KNIGHTLY_DATABASE_URL" -v ON_ERROR_STOP=1 -v owner=CLERK_USER_ID -f load.sql < FILE.csv
begin;
create temp table incoming (kind text, id text, updated_at timestamptz, data jsonb) on commit drop;
\copy incoming from pstdin with (format csv)
select pg_advisory_xact_lock(hashtextextended(:'owner', 0)) is null as locked \gset
insert into knightly_data.records (owner_id, kind, id, updated_at, data)
  select :'owner', kind, id, updated_at, data from incoming on conflict do nothing;
select count(*) as in_file, count(r.id) as matching, count(*) - count(r.id) as different
from incoming i left join knightly_data.records r
  on r.owner_id = :'owner' and r.kind = i.kind and r.id = i.id and r.data = i.data;
commit;
