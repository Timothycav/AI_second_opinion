import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { cases } from "@/db/schema/cases";
import { rowToCase } from "@/lib/cases/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cases/:id
 *   `:id` is the authored case id (slug), e.g. "case-001".
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rows = await db().select().from(cases).where(eq(cases.slug, id)).limit(1);
  const row = rows[0];
  if (!row) {
    return NextResponse.json({ error: "case not found" }, { status: 404 });
  }
  return NextResponse.json({ case: rowToCase(row) });
}
