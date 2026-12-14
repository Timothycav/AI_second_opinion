import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";

import { CLAUDE_MODEL } from "@config/model";
import { db } from "@/db/client";
import { env } from "@/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type DbStatus =
  | { ok: true; now: string; branch?: string }
  | { ok: false; error: string }
  | { ok: false; skipped: "DATABASE_URL not set" };

async function probeDb(): Promise<DbStatus> {
  if (!env.DATABASE_URL) return { ok: false, skipped: "DATABASE_URL not set" };
  try {
    const rows = await db().execute<{ now: string }>(sql`SELECT NOW()::text AS now`);
    const now = rows.rows[0]?.now ?? new Date(0).toISOString();
    return { ok: true, now, branch: process.env.NEON_BRANCH };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function GET() {
  const database = await probeDb();
  return NextResponse.json({
    ok: true,
    service: "ai-second-opinion",
    model: CLAUDE_MODEL,
    time: new Date().toISOString(),
    database,
  });
}
