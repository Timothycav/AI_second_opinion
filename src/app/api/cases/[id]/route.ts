import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { cases } from "@/db/schema/cases";
import { CaseSchema } from "@/lib/cases/schema";
import { caseToInsert, rowToCase } from "@/lib/cases/model";
import { getSession } from "@/lib/server/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cases/:id
 *   `:id` is the authored case id (slug), e.g. "case-001".
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "faculty") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const rows = await db().select().from(cases).where(eq(cases.slug, id)).limit(1);
  const row = rows[0];
  if (!row) {
    return NextResponse.json({ error: "case not found" }, { status: 404 });
  }
  return NextResponse.json({ case: rowToCase(row) });
}

/**
 * PUT /api/cases/:id
 *
 * Full-document upsert. Mirrors POST semantics (same schema, same DB check
 * mapping) but targets an existing slug. If `:id` does not exist, returns 404.
 * The body's `id` must match `:id`.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || session.role !== "faculty") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;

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

  if (parsed.data.id !== id) {
    return NextResponse.json(
      { error: "case id in body does not match URL" },
      { status: 400 },
    );
  }

  const insert = caseToInsert(parsed.data);
  try {
    const [row] = await db()
      .update(cases)
      .set({
        title: insert.title,
        programs: insert.programs,
        difficulty: insert.difficulty,
        patientBrief: insert.patientBrief,
        visibleData: insert.visibleData,
        hiddenData: insert.hiddenData,
        referenceExcerpt: insert.referenceExcerpt,
        aiRecommendation: insert.aiRecommendation,
        errorType: insert.errorType,
        correctAction: insert.correctAction,
        acceptableModifications: insert.acceptableModifications,
        keyCue: insert.keyCue,
        expertRationale: insert.expertRationale,
        rubric: insert.rubric,
        author: insert.author,
        clinicalReviewer: insert.clinicalReviewer,
        reviewStatus: insert.reviewStatus,
        updatedAt: new Date(),
      })
      .where(eq(cases.slug, id))
      .returning();
    if (!row) {
      return NextResponse.json({ error: "case not found" }, { status: 404 });
    }
    return NextResponse.json({ case: rowToCase(row) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("cases_published_requires_reviewer")) {
      return NextResponse.json(
        { error: "clinical_reviewer is required to publish a case" },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "internal error", detail: message }, { status: 500 });
  }
}
