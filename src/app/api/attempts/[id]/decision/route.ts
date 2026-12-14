import { NextResponse } from "next/server";

import { requireSession } from "@/lib/server/auth/session";
import { AttemptDecisionInput } from "@/lib/attempts/schema";
import { loadOwnedAttempt, submitDecision } from "@/lib/attempts/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/attempts/:id/decision
 *
 * Final submit for the attempt. Returns 409 if the attempt was already
 * submitted — the student should navigate to the debrief in that case.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireSession("student");
  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const parsed = AttemptDecisionInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const loaded = await loadOwnedAttempt(id, session.uid);
  if (!loaded.ok) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const result = await submitDecision({
    attempt: loaded.attempt,
    case: loaded.case,
    input: parsed.data,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 409 });
  }
  return NextResponse.json(
    { attempt_id: result.attempt.id, submitted_at: result.attempt.submittedAt },
    { status: 200 },
  );
}
