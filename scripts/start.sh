#!/bin/sh
# Container entrypoint (Docker Compose and Railway): migrate → seed → serve on :3000.
set -e

echo "ninaivu: applying migrations"
node_modules/.bin/prisma migrate deploy

echo "ninaivu: seeding demo family"
node_modules/.bin/tsx prisma/seed.ts

echo "ninaivu: starting on port ${PORT:-3000}"
exec node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
