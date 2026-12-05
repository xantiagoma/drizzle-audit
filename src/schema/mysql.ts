import type { HasDefault, NotNull } from "drizzle-orm";
import { mysqlTable, bigint, varchar, text, json, timestamp, index } from "drizzle-orm/mysql-core";
import type { IdMode } from "../id.ts";
import { getIdGenerator } from "../id.ts";

/**
 * Options for {@link mysqlAuditTable}.
 */
export interface MysqlAuditTableOptions {
  /**
   * How the primary key ID is generated.
   *
   * - `"uuidv7"` (default) — varchar(36) column with time-sortable UUID v7.
   * - `"uuidv4"` — varchar(36) column with random UUID v4.
   * - `"serial"` — bigint auto-increment column.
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
   * import { index } from "drizzle-orm/mysql-core"
   * extraIndexes: (table) => [index("custom_idx").on(table.userId, table.action)]
   * ```
   */
  extraIndexes?: (table: any) => any[];
  /**
   * Add a nullable `tenant_id` column (`varchar(255)`), keyed `tenantId`, plus a
   * `<name>_tenant_id_idx` index on `(tenant_id, timestamp)`. `drizzleTableStorage` fills it
   * from `AuditEntry.tenantId`. Default: `false` — tables created without it keep
   * working (no migration needed until you opt in).
   *
   * @example
   * ```ts
   * export const auditLog = mysqlAuditTable("audit_log", { tenantId: true });
   * ```
   */
  tenantId?: boolean;
}

// The return type is spelled out in terms of drizzle's own builder functions (`ReturnType<typeof
// text>`, `ReturnType<B["notNull"]>`, ...) instead of being inferred. An inferred return type gets
// inlined into the published .d.ts with the internals of the drizzle version this package was built
// against (0.x `TableConfig`, `ColumnBuilderInitial<...>`), which don't match drizzle 1.0. Written
// this way, the .d.ts keeps the expressions and they resolve against the consumer's drizzle-orm.
// Explicit type arguments pick the same `text` overload in drizzle 0.x and 1.0 (a bare
// `ReturnType<typeof text>` lands on a generic overload and loses the column config).
type MysqlText = ReturnType<typeof text<string, [string, ...string[]]>>;
type MysqlJson = ReturnType<typeof json>;
type MysqlAuditColumns = {
  tableName: MysqlText;
  // varchar(50) at runtime; typed through `text` because no `varchar` overload has the same type
  // parameters in drizzle 0.x and 1.0. Same data type (`string`).
  action: NotNull<MysqlText>;
  rowId: MysqlText;
  changes: MysqlJson;
  oldData: MysqlJson;
  newData: MysqlJson;
  userId: MysqlText;
  metadata: MysqlJson;
  timestamp: HasDefault<NotNull<ReturnType<typeof timestamp>>>;
};

/**
 * The table returned by {@link mysqlAuditTable}. Typed columns: `tableName`, `action`, `rowId`,
 * `changes`, `oldData`, `newData`, `userId`, `metadata`, `timestamp`. The `id`, `tenantId` and
 * `extraColumns` columns exist at runtime but are not part of this type.
 */
export type MysqlAuditTable = ReturnType<typeof mysqlTable<string, MysqlAuditColumns>>;

/**
 * Creates a Drizzle ORM table definition for storing audit log entries in MySQL.
 *
 * @param name - The SQL table name. Defaults to `"audit_log"`.
 * @param options - Optional configuration for id mode and extra columns.
 */
export function mysqlAuditTable(
  name = "audit_log",
  options?: MysqlAuditTableOptions,
): MysqlAuditTable {
  const mode = options?.idMode ?? "uuidv7";

  let idColumn: Record<string, any>;
  if (mode === "serial" || mode === "integer") {
    idColumn = { id: bigint("id", { mode: "number" }).primaryKey().autoincrement() };
  } else {
    const generator = getIdGenerator(mode)!;
    idColumn = {
      id: varchar("id", { length: 36 }).primaryKey().$defaultFn(generator),
    };
  }

  const tenantColumn: Record<string, any> = options?.tenantId
    ? { tenantId: varchar("tenant_id", { length: 255 }) }
    : {};

  // Cast: the declared column types differ from the inferred ones only in type-level metadata
  // (column `name` literal, varchar/json `columnType`), not in data, nullability or defaults.
  return mysqlTable(
    name,
    {
      ...idColumn,
      tableName: text("table_name"),
      action: varchar("action", { length: 50 }).notNull(),
      rowId: text("row_id"),
      changes: json("changes"),
      oldData: json("old_data"),
      newData: json("new_data"),
      userId: text("user_id"),
      ...tenantColumn,
      metadata: json("metadata"),
      timestamp: timestamp("timestamp").notNull().defaultNow(),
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
  ) as unknown as MysqlAuditTable;
}
