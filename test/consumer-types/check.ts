// Compiled by run.sh against the PACKED package (dist/*.d.ts) and a given drizzle-orm version, the
// way a user's project sees it. Type-checked only, never executed.
import { PGlite } from "@electric-sql/pglite";
import Database from "better-sqlite3";
import { desc, eq, getTableName } from "drizzle-orm";
import { drizzle as drizzleMysql } from "drizzle-orm/mysql2";
import { drizzle as drizzlePg } from "drizzle-orm/pglite";
import { drizzle as drizzleSqlite } from "drizzle-orm/better-sqlite3";
import { createPool } from "mysql2";
import { toAuditEntry, withDrizzleAudit, type AuditEntry } from "drizzle-audit";
import { drizzleTableStorage } from "drizzle-audit/storage/drizzle";
import { pgAuditTable, type PgAuditTable } from "drizzle-audit/pg";
import { sqliteAuditTable, type SqliteAuditTable } from "drizzle-audit/sqlite";
import { mysqlAuditTable, type MysqlAuditTable } from "drizzle-audit/mysql";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
function expectType<T extends true>(): T | void {}

/** What a row read from any of the audit tables must look like. */
type ExpectedRow<R> = {
  tableName: Equal<R extends { tableName: infer V } ? V : never, string | null>;
  action: Equal<R extends { action: infer V } ? V : never, string>;
  rowId: Equal<R extends { rowId: infer V } ? V : never, string | null>;
  userId: Equal<R extends { userId: infer V } ? V : never, string | null>;
  changes: Equal<R extends { changes: infer V } ? V : never, unknown>;
  metadata: Equal<R extends { metadata: infer V } ? V : never, unknown>;
};
type AllTrue<T> = T[keyof T] extends true ? true : false;

export async function pg(): Promise<AuditEntry[]> {
  const auditLog: PgAuditTable = pgAuditTable("audit_log", { tenantId: true });
  const rawDb = drizzlePg({ client: new PGlite() });
  const db = withDrizzleAudit(rawDb, {
    storage: drizzleTableStorage(auditLog, { db: rawDb }),
    auditTable: auditLog,
  });
  void db;
  getTableName(auditLog);

  // Only `action` is required on insert (everything else is nullable or has a default).
  await rawDb.insert(auditLog).values({ action: "INSERT" });
  // @ts-expect-error `action` is NOT NULL
  await rawDb.insert(auditLog).values({ tableName: "users" });

  const rows = await rawDb
    .select()
    .from(auditLog)
    .where(eq(auditLog.action, "INSERT"))
    .orderBy(desc(auditLog.timestamp));
  type Row = (typeof rows)[number];
  expectType<AllTrue<ExpectedRow<Row>>>();
  expectType<Equal<Row["timestamp"], Date>>();
  return rows.map(toAuditEntry);
}

export async function sqlite(): Promise<AuditEntry[]> {
  const auditLog: SqliteAuditTable = sqliteAuditTable();
  const rawDb = drizzleSqlite({ client: new Database(":memory:") });
  const db = withDrizzleAudit(rawDb, {
    storage: drizzleTableStorage(auditLog, { db: rawDb }),
    auditTable: auditLog,
  });
  void db;

  await rawDb.insert(auditLog).values({ action: "INSERT" });
  // @ts-expect-error `action` is NOT NULL
  await rawDb.insert(auditLog).values({ tableName: "users" });

  const rows = await rawDb.select().from(auditLog).orderBy(desc(auditLog.timestamp));
  type Row = (typeof rows)[number];
  expectType<AllTrue<ExpectedRow<Row>>>();
  // SQLite stores the timestamp as ISO text; toAuditEntry turns it into a Date.
  expectType<Equal<Row["timestamp"], string>>();
  return rows.map(toAuditEntry);
}

export async function mysql(): Promise<AuditEntry[]> {
  const auditLog: MysqlAuditTable = mysqlAuditTable();
  const rawDb = drizzleMysql({ client: createPool("mysql://localhost/test") });
  const db = withDrizzleAudit(rawDb, {
    storage: drizzleTableStorage(auditLog, { db: rawDb }),
    auditTable: auditLog,
  });
  void db;

  await rawDb.insert(auditLog).values({ action: "INSERT" });
  // @ts-expect-error `action` is NOT NULL
  await rawDb.insert(auditLog).values({ tableName: "users" });

  const rows = await rawDb.select().from(auditLog).orderBy(desc(auditLog.timestamp));
  type Row = (typeof rows)[number];
  expectType<AllTrue<ExpectedRow<Row>>>();
  expectType<Equal<Row["timestamp"], Date>>();
  return rows.map(toAuditEntry);
}
