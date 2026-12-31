#!/bin/sh
# Converts a Knightly dump into one CSV per account, in a throwaway local Postgres.
# Usage: convert.sh DUMP NEW_OUTPUT_DIR    (output is private account data; keep it out of git)
set -eu
umask 077
export LC_ALL=C
here=$(cd "$(dirname "$0")" && pwd)
dump=$1
out=$2
mkdir "$out"
work=$(mktemp -d /tmp/knightly-rescue.XXXXXX)
trap 'pg_ctl -D "$work/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$work"' EXIT INT TERM
initdb -D "$work/db" -E UTF8 -U postgres --auth=trust --no-sync >/dev/null
pg_ctl -D "$work/db" -w -l "$work/log" -o "-k $work -c listen_addresses='' -c fsync=off" start >/dev/null || { cat "$work/log" >&2; exit 1; }
export PGHOST="$work" PGUSER=postgres PGDATABASE=postgres
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

# Stand-ins for what Supabase provides.
sql -c "create role anon; create role authenticated; create schema auth;
  grant usage on schema auth to anon, authenticated;
  create function auth.jwt() returns jsonb language sql stable as
  \$\$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb \$\$;"
pg_restore --no-owner --no-privileges -f - "$dump" | sed '/^CREATE SCHEMA public;$/d' | sql >/dev/null
sql -f "$here/../study.sql"
sql -f "$here/../records.sql"
sql -f "$here/../study.test.sql" >/dev/null
sql -f "$here/../records.test.sql" >/dev/null
echo "Database checks passed"
sql -f "$here/convert.sql"
sql -f "$here/verify.sql"

sql -At -c "select clerk_id from public.users" >"$out/owners"
sql -At -c "select id, clerk_id from public.users order by id" | while IFS='|' read -r id owner; do
  file="$out/account-$id.csv"
  sql -v owner="$owner" >"$file" <<SQL
copy (select kind, id, updated_at, data from knightly_data.records where owner_id = :'owner' order by kind, id) to stdout with (format csv);
SQL
  # Load it twice as a different user: the second run must change nothing.
  for run in 1 2; do
    sql -v owner="rehearsal_$id" -f "$here/load.sql" <"$file" | sed "s/^/account-$id load $run: /" | grep '[0-9] |'
  done
  # Each loaded account must sync back out complete, as that signed-in user.
  sql -At -v owner="rehearsal_$id" <<'SQL'
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'owner')::text, false) is null as x \gset
with recursive pages as (
  select 1 as n, knightly_sync.sync_records(:'owner') as page
  union all
  select n + 1, knightly_sync.sync_records(:'owner', '[]', (page->>'revision')::bigint) from pages where (page->>'more')::boolean
)
select format('synced %s records in %s pages, largest %s', sum(jsonb_array_length(page->'records')), count(*), pg_size_pretty(max(octet_length(page::text))::bigint)) from pages;
SQL
done
(cd "$out" && shasum -a 256 ./*.csv >SHA256SUMS)
