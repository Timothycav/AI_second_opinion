import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { env } from "@/env";

let _db: ReturnType<typeof drizzle> | null = null;

/**
 * Lazy singleton so the app can boot (and serve /api/healthz) without a
 * database. The first caller that needs the DB will throw if DATABASE_URL
 * is missing — that is the right failure mode for feature code.
 */
export function db() {
  if (_db) return _db;
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Add it to .env.local.");
  }
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  _db = drizzle(pool);
  return _db;
}

export type DbClient = ReturnType<typeof db>;
export type DbTx = Parameters<Parameters<DbClient["transaction"]>[0]>[0];
