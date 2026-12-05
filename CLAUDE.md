# drizzle-audit

TypeScript library for configurable audit logging with Drizzle ORM.

## Tooling

- **Package manager**: Bun (`bun install`, `bun run <script>`, `bunx <pkg>`)
- **Toolchain**: Vite+ (`vp`) — all-in-one: test, lint, fmt, build
- **Node**: Managed via mise (requires >= 22.18.0 for TS config support)

## Scripts

- `bun run test` — run tests (vitest via `vp test run`)
- `bun run test:coverage` — tests with v8 coverage report + HTML
- `bun run test:coverage:open` — same + opens in browser
- `bun run lint` — lint (oxlint via `vp lint`)
- `bun run format` — format (oxfmt via `vp fmt`)
- `bun run check` — lint + format check + typecheck
- `bun run build` — build library (tsdown via `vp pack`, outputs CJS + ESM + DTS to `dist/`)
- `bun run example:basic` — Hono + PGlite example (port auto-detected)
- `bun run example:mongo` — Elysia + PGlite + MongoDB example
- `bun run example:express` — Express + MySQL + SQLite example
- `bun run release` — bump version, update CHANGELOG, commit, tag and push (`changelogen --release --push`)

## Releasing

`bun run release` pushes a `v*` tag; `.github/workflows/publish.yml` then builds, runs
`npm publish --provenance --access public` and creates the GitHub release.

npm auth is **trusted publishing** (OIDC) — there is no `NPM_TOKEN` secret. npmjs.com trusts this
repo's `publish.yml`, set up once with

```bash
npm trust github drizzle-audit --repo xantiagoma/drizzle-audit --file publish.yml
```

(or npmjs.com → package Settings → Trusted Publisher). It needs npm >= 11.5.1, which the workflow
gets from Node 24.

For a 0.x minor release (new `feat:`s), pass the version explicitly, since changelogen may make it
a patch: `bunx changelogen --release --push --no-open --no-github -r 0.3.0`. The script passes
`--no-github` because otherwise changelogen opens a browser "new release" page, and publishing that
page tags the pre-bump commit; `publish.yml` creates the GitHub release instead.

If the publish fails after the tag is pushed, fix the cause and re-publish the same tag from the
workflow's manual trigger (no new tag needed):

```bash
gh workflow run publish.yml -f tag=v0.1.13
```

## Config

All tool configuration lives in `vite.config.ts` (vite-plus unified config).
Do NOT create separate config files for vitest, oxlint, or oxfmt.

## Testing

Use vitest (via `vp test run`). Import from `vitest`, not `bun:test`.

```ts
import { test, expect, describe } from "vitest";
```

PGlite for in-memory PG tests. Test files go in `test/`.

## Project Structure

```
src/
  index.ts              — main barrel export
  pg.ts, sqlite.ts, mysql.ts — dialect entry points
  types.ts              — all types
  with-drizzle-audit.ts — main Proxy wrapper
  audit-action.ts       — custom audit entries
  audit-action-internal.ts — shared global storage ref
  track-action.ts       — using/await using scoped tracking
  context.ts            — AsyncLocalStorage context
  diff.ts               — diff computation
  read.ts               — toAuditEntry: normalize DB rows (any driver) to AuditEntry
  schema/               — audit table factories per dialect
  transforms/           — redact, mask, hash, omit
  storage/              — drizzle, console, callback, multi, http adapters
  middleware/            — hono, elysia, fetch, node, trpc, orpc, graphql, worker
test/                   — all test files (323 tests); helpers/connect.ts builds a db on any drizzle version
  consumer-types/       — check.ts + run.sh: type-check the packed package against a given drizzle-orm
examples/
  basic/                — Hono + PGlite + same-DB audit
  mongo/                — Elysia + PGlite + MongoDB audit
  express-mysql-sqlite/ — Express + MySQL + SQLite audit
tmp/                    — gitignored scratch/reference (not committed)
```

## Key Patterns

- Proxy-based interception (not object spread) for wrapping drizzle db
- AsyncLocalStorage with `Symbol.for('drizzle-audit:als')` for context
- Separate ALS `Symbol.for('drizzle-audit:tx-db')` for transaction-scoped storage
- Delta-based changes by default (`dataMode: 'changes-only'`)
- UUID v7 default for audit entry IDs (configurable: uuidv7, uuidv4, serial, or custom generator)
- Schema factories support `extraColumns` + `extraIndexes` for full customization
- `auditTable` option auto-excludes audit table from being audited (prevents recursion)
- No-op UPDATE detection (skips audit when nothing changed)
- Automatic interception requires `.returning()` — MySQL needs manual `drizzleAuditAction()`
- `drizzle-orm` peer range is `>=0.33.0 <2 || >=1.0.0-0 <2`: the second comparator is what admits 1.0
  prereleases (`1.0.0-rc.x`); semver only matches a prerelease against a comparator with the same
  major.minor.patch, so `>= 0.33.0 < 2` (and `>=0.33.0-0 <2`) reject every RC
- CI `drizzle-versions` job runs the suite on drizzle-orm 0.33.0 (floor), 0.45.4 and the `rc` dist-tag.
  Tests build their db with `connect(drizzle, client)` (`test/helpers/connect.ts`): 1.0 only accepts
  `drizzle({ client })` (a bare client silently opens a new in-memory db), < 0.35 only `drizzle(client)`
- Schema factories have EXPLICIT return types (`PgAuditTable` etc.) built from drizzle's public builders
  (`ReturnType<typeof text<...>>`, `NotNull<>`, `HasDefault<>`, `typeof pgTable<string, Cols>`).
  An inferred return type would inline the build-time drizzle's internals into dist/\*.d.ts and break
  consumers on another major (1.0 RCs). Explicit type arguments pick an overload that has the same
  type parameters in 0.34+ and 1.0. Check with `bun run build && test/consumer-types/run.sh <version>`
  (CI job `consumer-types`: 0.45.4 and `rc`)
- `withDrizzleAuditContext` MERGES with existing context, `newDrizzleAuditContext` REPLACES
- First-class `tenantId` on context/entries (`resolveTenantId`: `ctx.tenantId ?? metadata.tenantId`); `AuditEntry.tenantId` is optional in the type for back-compat but always set by the library
- Schema `tenantId: true` is opt-in (adding a column to the default schema would break unmigrated tables, since Drizzle names every table column in INSERTs); `drizzleTableStorage` always passes `tenantId` (Drizzle ignores keys the table lacks)
- Rows read back are normalized with `toAuditEntry` (Date timestamps, parsed JSON) rather than widening `AuditEntry` types
- Failed writes go through `handleWriteFailure` (`src/write-failure.ts`): optional `fallbackStorage` first, then the unchanged `onError` policy (AggregateError if the fallback fails too)
- `test/docs-imports.test.ts` checks every documented `drizzle-audit…` import against the real entry exports
- `db.$audit` namespace exposes all audit functionality from the db instance
- ALS propagation: `run()` (safe) for Hono/Express/Koa/tRPC/oRPC/Fetch/Worker; `enterWith` (fragile) for Elysia/Yoga/GraphQL
- `setDrizzleAuditContext` / `db.$audit.setContext` for imperative context setting (escape hatch for embedded frameworks)
- All examples use `get-port-please` for automatic port selection

## IMPORTANT: Before Every Commit / Release

**ALWAYS update these when making changes:**

1. **README.md** — update relevant sections, API reference tables, and code examples
2. **TSDoc** — update JSDoc on any modified public exports
3. **CLAUDE.md** — update if patterns, structure, or key decisions change
4. **Tests** — add/update tests for any new or changed behavior
5. **CHANGELOG** — handled automatically by `changelogen` via conventional commits

**Never commit code changes without updating the corresponding docs.**
