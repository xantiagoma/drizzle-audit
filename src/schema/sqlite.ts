import type { $Type, HasDefault, HasRuntimeDefault, NotNull } from "drizzle-orm";
import { sqliteTable, integer, text, index } from "drizzle-orm/sqlite-core";
import type { IdMode } from "../id.ts";
import { getIdGenerator } from "../id.ts";

/**
 * Options for {@link sqliteAuditTable}.
 */
export interface SqliteAuditTableOptions {
  /**
   * How the primary key ID is generated.
   *
   * - `"uuidv7"` (default) — Text column with time-sortable UUID v7.
   * - `"uuidv4"` — Text column with random UUID v4.
   * - `"serial"` — Integer auto-increment column.
   * - `{ generate: () => string }` — Custom generator stored in text column.
   */
  idMode?: IdMode;
  /** Extra columns to add to the audit table. */
  extraColumns?: () => Record<string, any>;
  /**
   * Extra indexes to add. Receives the table reference.
   *
   * @example
   * ```ts
   * import { index } from "drizzle-orm/sqlite-core"
   * extraIndexes: (table) => [index("custom_idx").on(table.userId, table.action)]
   * ```
   */
  extraIndexes?: (table: any) => any[];
  /**
   * Add a nullable `tenant_id` column (`text`), keyed `tenantId`, plus a
   * `<name>_tenant_id_idx` index on `(tenant_id, timestamp)`. `drizzleTableStorage` fills it
   * from `AuditEntry.tenantId`. Default: `false` — tables created without it keep
   * working (no migration needed until you opt in).
   *
   * @example
   * ```ts
   * export const auditLog = sqliteAuditTable("audit_log", { tenantId: true });
   * ```
   */
  tenantId?: boolean;
}

// The return type is spelled out in terms of drizzle's own builder functions (`ReturnType<typeof
// text>`, `ReturnType<B["notNull"]>`, ...) instead of being inferred. An inferred return type gets
// inlined into the published .d.ts with the internals of the drizzle version this package was built
// against (0.x `TableConfig`, `ColumnBuilderInitial<...>`), which don't match drizzle 1.0. Written
// this way, the .d.ts keeps the expressions and they resolve against the consumer's drizzle-orm.
// Explicit type arguments pick the plain-text overload in both drizzle 0.x (`<U, T, L>`, L = length)
// and 1.0 (`<U, T, TMode>`); `never` satisfies both third parameters. A bare
// `ReturnType<typeof text>` would land on a generic overload with a conditional return and lose the
// column config.
type SqliteText = ReturnType<typeof text<string, [string, ...string[]], never>>;
// `text(name, { mode: "json" })`: its overload generics differ between drizzle 0.x and 1.0, so the
// JSON columns are typed as a text column with `unknown` data (what json mode yields).
type SqliteJson = $Type<SqliteText, unknown>;
type SqliteAuditColumns = {
  tableName: SqliteText;
  action: NotNull<SqliteText>;
  rowId: SqliteText;
  changes: SqliteJson;
  oldData: SqliteJson;
  newData: SqliteJson;
  userId: SqliteText;
  metadata: SqliteJson;
  timestamp: HasRuntimeDefault<HasDefault<NotNull<SqliteText>>>;
};

/**
 * The table returned by {@link sqliteAuditTable}. Typed columns: `tableName`, `action`, `rowId`,
 * `changes`, `oldData`, `newData`, `userId`, `metadata`, `timestamp`. The `id`, `tenantId` and
 * `extraColumns` columns exist at runtime but are not part of this type.
 */
export type SqliteAuditTable = ReturnType<typeof sqliteTable<string, SqliteAuditColumns>>;

/**
 * Creates a Drizzle ORM table definition for storing audit log entries in SQLite.
 *
 * @param name - The SQL table name. Defaults to `"audit_log"`.
 * @param options - Optional configuration for id mode and extra columns.
 */
export function sqliteAuditTable(
  name = "audit_log",
  options?: SqliteAuditTableOptions,
): SqliteAuditTable {
  const mode = options?.idMode ?? "uuidv7";

  let idColumn: Record<string, any>;
  if (mode === "serial" || mode === "integer") {
    idColumn = { id: integer("id").primaryKey({ autoIncrement: true }) };
  } else {
    const generator = getIdGenerator(mode)!;
    idColumn = { id: text("id").primaryKey().$defaultFn(generator) };
  }

  const tenantColumn: Record<string, any> = options?.tenantId
    ? { tenantId: text("tenant_id") }
    : {};

  // Cast: the declared column types differ from the inferred ones only in type-level metadata
  // (column `name` literal, varchar/json `columnType`), not in data, nullability or defaults.
  return sqliteTable(
    name,
    {
      ...idColumn,
      tableName: text("table_name"),
      action: text("action").notNull(),
      rowId: text("row_id"),
      changes: text("changes", { mode: "json" }),
      oldData: text("old_data", { mode: "json" }),
      newData: text("new_data", { mode: "json" }),
      userId: text("user_id"),
      ...tenantColumn,
      metadata: text("metadata", { mode: "json" }),
      timestamp: text("timestamp")
        .notNull()
        .$defaultFn(() => new Date().toISOString()),
      ...options?.extraColumns?.(),
    },
    (table) => [
      index(`${name}_table_name_idx`).on(table.tableName),
      index(`${name}_row_id_idx`).on(table.rowId),
      index(`${name}_user_id_idx`).on(table.userId),
      index(`${name}_action_idx`).on(table.action),
      index(`${name}_timestamp_idx`).on(table.timestamp),
      ...(options?.tenantId
        ? [index(`${name}_tenant_id_idx`).on((table as any).tenantId, table.timestamp)]
        : []),
      ...(options?.extraIndexes?.(table) ?? []),
    ],
  ) as unknown as SqliteAuditTable;
}
