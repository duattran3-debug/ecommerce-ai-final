#!/bin/sh
# Container start-up: migrate -> seed (only when the users table is empty) -> API.
set -eu

if ! find prisma/migrations -mindepth 1 -maxdepth 1 -type d 2>/dev/null | grep -q .; then
  echo "[entrypoint] ERROR: prisma/migrations is empty or missing." >&2
  echo "[entrypoint] Create and COMMIT it:  npx prisma migrate dev --name init && npm run db:add-checks && npx prisma migrate dev" >&2
  exit 1
fi

echo "[entrypoint] prisma migrate deploy"
npx prisma migrate deploy

node docker/seed-if-empty.js

echo "[entrypoint] starting API on port ${PORT:-3000}"
exec node dist/main
