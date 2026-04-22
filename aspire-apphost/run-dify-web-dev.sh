#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

corepack enable >/dev/null 2>&1 || true

if [ ! -f web/.env.local ]; then
    cp web/.env.example web/.env.local
fi

if [ ! -d node_modules/.pnpm ]; then
    pnpm install --frozen-lockfile
fi

exec pnpm -C web run dev --hostname 0.0.0.0 --port 3100
