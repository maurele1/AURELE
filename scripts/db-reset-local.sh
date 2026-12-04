#!/usr/bin/env bash
# Rebuilds a plain-Postgres test database: Supabase shim, migrations, seed.
# Usage: DATABASE_URL=postgresql://postgres@host:port/aurele_test scripts/db-reset-local.sh
# For a real local Supabase stack use `supabase db reset` instead.
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL to a disposable test database}"
admin_url="${DATABASE_URL%/*}/postgres"
db="${DATABASE_URL##*/}"; db="${db%%\?*}"
psql "$admin_url" -v ON_ERROR_STOP=1 -q -c "drop database if exists \"$db\"" -c "create database \"$db\""
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f tests/db/supabase-shim.sql
for f in supabase/migrations/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f supabase/seed.sql
echo "Test database $db rebuilt."
