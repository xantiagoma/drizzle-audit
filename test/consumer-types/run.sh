#!/usr/bin/env bash
# Type-check test/consumer-types/check.ts the way a user's project sees drizzle-audit: the packed
# package (dist/*.d.ts) installed with npm next to the given drizzle-orm version, in a clean
# directory (one drizzle-orm copy, no workspace types leaking in).
#
#   bun run build && test/consumer-types/run.sh 1.0.0-rc.6 [extra tsc args]
set -euo pipefail

version="${1:?usage: run.sh <drizzle-orm version or dist-tag>}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

tarball="$(cd "$root" && npm pack --silent --ignore-scripts --pack-destination "$work")"

cd "$work"
npm init -y >/dev/null
npm pkg set type=module # ESM project; a CJS one resolves some deps' .d.cts while drizzle-orm uses .d.ts
npm install --no-audit --no-fund --ignore-scripts --loglevel=error \
  "./$tarball" "drizzle-orm@$version" \
  @electric-sql/pglite better-sqlite3 @types/better-sqlite3 mysql2 @types/node typescript@5
cp "$here/check.ts" "$here/tsconfig.json" .

echo "drizzle-orm $(node -p 'require("./node_modules/drizzle-orm/package.json").version'), typescript $(npx tsc -v)"
npx tsc -p tsconfig.json "${@:2}" # extra args go to tsc, e.g. --noErrorTruncation
echo "consumer types OK"
