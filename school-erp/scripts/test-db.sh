#!/usr/bin/env bash
# Runs migrations + permission tests on a disposable local PostgreSQL (15+). Usage: scripts/test-db.sh <empty database name>
set -euo pipefail
DB="${1:?database name}"; cd "$(dirname "$0")/.."
createdb "$DB"
for f in supabase/tests/00_supabase_stub.sql supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" >/dev/null; done
psql -q -d "$DB" -f supabase/tests/01_permissions_and_money.sql 2>&1 | grep -E 'PASS|FAIL|ERROR|ALL' 
