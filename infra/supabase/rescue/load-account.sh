#!/bin/sh
# Backs up the database named by the PG* environment, adds the records tables if they
# are missing, loads one converted account and checks it. The old tables are not changed.
# Usage: load-account.sh DUMP BACKUP_DIR SOURCE_USER_ID [CLERK_USER_ID]
# Without CLERK_USER_ID it uses the account that owns the most games in the old tables.
set -eu
umask 077
here=$(cd "$(dirname "$0")" && pwd)
dump=$1
backups=$2
source=$3
owner=${4:-}
work=$(mktemp -d /tmp/knightly-load.XXXXXX)
trap 'rm -rf "$work"' EXIT INT TERM
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

echo "Connecting…"
sql -At -c "select 'Connected, Postgres ' || current_setting('server_version')"
if [ -z "$owner" ]; then
  owner=$(sql -At -c "select u.clerk_id from public.users u join public.games g on g.user_id = u.id
    group by u.clerk_id order by count(*) desc limit 1")
  [ -n "$owner" ] || { echo "No account with games found: pass its Clerk user ID." >&2; exit 1; }
  sql -At -v owner="$owner" <<'SQL'
select 'Loading into the existing account with ' || count(*) || ' old games'
from public.games g join public.users u on u.id = g.user_id where u.clerk_id = :'owner';
SQL
fi

echo "Converting the rescued data on this computer…"
(unset PGPORT PGPASSWORD PGSSLMODE PGOPTIONS; "$here/convert.sh" "$dump" "$work/converted") >"$work/convert.log" 2>&1 ||
  { cat "$work/convert.log" >&2; exit 1; }
if grep -qxF "$owner" "$work/converted/owners"; then
  echo "This database uses production sign-in IDs, so pass the development Clerk user ID instead." >&2
  exit 1
fi

backup="$backups/before-load-$(date -u +%Y-%m-%dT%H%M%SZ).dump"
echo "Saving a copy of the current database…"
pg_dump --format=custom --no-owner --no-privileges --schema=public --schema='knightly_*' --file="$backup" "$PGDATABASE"
pg_restore --list "$backup" | grep -q 'TABLE DATA public games ' || { echo "The copy has no games; stopping." >&2; exit 1; }
echo "Saved $backup"

if [ "$(sql -At -c "select to_regclass('knightly_data.records') is null")" = t ]; then
  sql -f "$here/../records.sql"
  echo "Added the records tables"
fi
sql -f "$here/../records.test.sql" >/dev/null
echo "Privacy and merge checks passed"
sql -v owner="$owner" -f "$here/load.sql" <"$work/converted/account-$source.csv"

# Read everything back as that signed-in account, then undo the session.
sql -At -v owner="$owner" <<'SQL'
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true) is null as x \gset
with recursive pages as (
  select knightly_sync.sync_records(:'owner') as page
  union all
  select knightly_sync.sync_records(:'owner', '[]', (page->>'revision')::bigint) from pages where (page->>'more')::boolean
)
select 'Synced back ' || count(*) || ' records, including ' || count(*) filter (where r->>'kind' = 'game') || ' games'
from pages, jsonb_array_elements(page->'records') r;
rollback;
SQL
echo "Done"
