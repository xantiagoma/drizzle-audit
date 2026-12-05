import { npmVersion } from "drizzle-orm/version";

const [major = 0, minor = 0] = npmVersion.split(".").map((part) => Number.parseInt(part, 10));

/**
 * drizzle-orm < 0.35 only has `drizzle(client)`; 1.0 only has `drizzle({ client })` (a bare client
 * is read as a config object there, and the driver silently opens a NEW in-memory database).
 * 0.35 – 0.45 accept both. CI runs the suite on 0.33.0, latest 0.x and the 1.0 RC, so tests build
 * their db through this.
 */
export const supportsClientConfig = major >= 1 || minor >= 35;

export function connect<TDb>(drizzle: (...args: any[]) => TDb, client: unknown): TDb {
  return supportsClientConfig ? drizzle({ client }) : drizzle(client);
}
