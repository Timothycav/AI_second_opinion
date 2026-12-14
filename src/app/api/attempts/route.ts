import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSession } from "@/lib/server/auth/session";
import { startOrResumeAttempt } from "@/lib/attempts/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const StartBody = z.object({
  case_id: z
    .string()
    .trim()
    .min(1)
    .describe("Authored case slug, e.g. 'case-001'."),
});

/**
 * POST /api/attempts
 *
 * Student starts (or resumes) an attempt on a published case. Returns the
 * attempt id so the client can navigate into /student/attempts/[id].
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

  const result = await startOrResumeAttempt({
    userId: session.uid,
    caseSlug: parsed.data.case_id,
  });
  if (!result.ok) {
    const status = result.error === "case_not_found" ? 404 : 409;
    return NextResponse.json({ error: result.error }, { status });
  }

  return NextResponse.json(
    {
      attempt_id: result.attempt.id,
      resumed: result.resumed,
    },
    { status: result.resumed ? 200 : 201 },
  );
}
