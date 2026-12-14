import { NextResponse } from "next/server";
import { z } from "zod";
import { asc, eq } from "drizzle-orm";

import { db } from "@/db/client";
import { cases } from "@/db/schema/cases";
import { CaseSchema } from "@/lib/cases/schema";
import { caseToInsert, rowToCase } from "@/lib/cases/model";
import { getSession } from "@/lib/server/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cases
 *   Optional query: review_status=draft|reviewed|published
 *
 * Faculty-gated: students see cases through their assignments, not this
 * authoring endpoint.
 */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "faculty") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const reviewStatus = url.searchParams.get("review_status");
  const parsedStatus = reviewStatus
    ? CaseSchema.innerType().shape.review_status.safeParse(reviewStatus)
    : null;

  if (parsedStatus && !parsedStatus.success) {
    return NextResponse.json(
      { error: "invalid review_status", issues: parsedStatus.error.issues },
      { status: 400 },
    );
  }

  const where = parsedStatus?.success ? eq(cases.reviewStatus, parsedStatus.data) : undefined;
  const rows = await db().select().from(cases).where(where).orderBy(asc(cases.slug));
  return NextResponse.json({ cases: rows.map(rowToCase) });
}

/**
 * POST /api/cases
 *
 * Body: the authored case JSON. Validated end-to-end with CaseSchema. Duplicate
 * `id` (slug) returns 409. Any other DB error bubbles up as 500.
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "faculty") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const parsed = CaseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const [row] = await db().insert(cases).values(caseToInsert(parsed.data)).returning();
    if (!row) {
      return NextResponse.json({ error: "insert returned no row" }, { status: 500 });
    }
    return NextResponse.json({ case: rowToCase(row) }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Postgres unique_violation
    if (message.includes("duplicate key") || message.includes("unique")) {
      return NextResponse.json(
        { error: "a case with that id already exists", detail: message },
        { status: 409 },
      );
    }
    // Postgres check_violation for the published-requires-reviewer CHECK — DB
    // belt-and-braces behind the Zod refine.
    if (message.includes("cases_published_requires_reviewer")) {
      return NextResponse.json(
        { error: "clinical_reviewer is required to publish a case" },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "internal error", detail: message }, { status: 500 });
  }
}

// Exported for route-config consistency with other validated endpoints.
export const _ValidationShape = z.object({ ok: z.boolean() });
