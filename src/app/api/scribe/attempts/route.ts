import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSession } from "@/lib/server/auth/session";
import { loadScribeCaseByIdOrSlug, startOrResumeAttempt } from "@/lib/scribe/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const StartBody = z.object({
  case_id: z.string().trim().min(1),
});

/**
 * POST /api/scribe/attempts
 *
 * Student-only. Start or resume an attempt on a published Scribe case.
 * Idempotent per (user, case, day).
 */
export async function POST(req: Request) {
  const session = await requireSession("student");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const parsed = StartBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const c = await loadScribeCaseByIdOrSlug(parsed.data.case_id);
  if (!c) return NextResponse.json({ error: "case not found" }, { status: 404 });
  if (c.reviewStatus !== "published") {
    return NextResponse.json({ error: "case not published" }, { status: 409 });
  }

  const result = await startOrResumeAttempt({ userId: session.uid, caseId: c.id });
  return NextResponse.json(
    { attempt_id: result.attemptId, case_id: c.id, resumed: result.resumed },
    { status: result.resumed ? 200 : 201 },
  );
}
