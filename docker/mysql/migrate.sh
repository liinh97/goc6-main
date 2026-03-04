#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${DB_NAME:-foodcart}"
DB_USER="${DB_USER:-root}"
DB_PASS="${DB_PASS:-rootpass}"

for f in docker/mysql/migration/*.sql; do
  echo "==> $f"
  docker compose exec -T mysql mysql -u"$DB_USER" -p"$DB_PASS" "$DB_NAME" < "$f"
done
