#!/bin/sh
# Loads the rescued 804-game account into Supabase staging. Asks for the address and
# password, which are used only for this run and never saved. Refuses other projects.
# Usage: load-staging.sh [CLERK_DEVELOPMENT_USER_ID]
set -eu
project=mwkkgxrkhhvvagouvtmo
rescue="$HOME/Knightly-rescue"
# The address holds no password, so it may be given up front.
address=${KNIGHTLY_STAGING_ADDRESS:-}
if [ -z "$address" ]; then
  printf 'Paste the staging "Session pooler" address (leave [YOUR-PASSWORD] as it is): '
  read -r address
fi
rest=${address#*://}
PGUSER=${rest%%[:@]*}
place=${rest##*@}
PGHOST=${place%%[:/]*}
if [ "$PGUSER" != "postgres.$project" ]; then
  echo "That address is not for the staging project; nothing was done." >&2
  exit 1
fi
case $PGHOST in
  *.pooler.supabase.com) ;;
  *) echo "That is not a Supabase pooler address; nothing was done." >&2; exit 1 ;;
esac
trap 'stty echo 2>/dev/null || true' EXIT INT TERM
printf 'Staging database password (hidden): '
stty -echo
read -r PGPASSWORD
stty echo
echo
export PGUSER PGHOST PGPASSWORD PGPORT=5432 PGDATABASE=postgres PGSSLMODE=require PGCONNECT_TIMEOUT=20
"$(dirname "$0")/load-account.sh" "$rescue/knightly-2026-12-06T0330Z.dump" "$rescue" 1 "$@"
