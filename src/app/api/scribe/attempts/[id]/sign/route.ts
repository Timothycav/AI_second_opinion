import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSession } from "@/lib/server/auth/session";
import { signAttempt } from "@/lib/scribe/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SignBody = z.object({
  confidence_rating: z.number().int().min(1).max(5),
});

/**
 * POST /api/scribe/attempts/:id/sign
 * Student-only. Final submit. Requires the scroll-to-bottom event to have
 * been posted (otherwise 412). Runs scoring + judge + debrief inside a
 * transaction. Returns the debrief summary.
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
  const parsed = SignBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const r = await signAttempt({
      attemptId: id,
      userId: session.uid,
      confidenceRating: parsed.data.confidence_rating,
    });
    return NextResponse.json({
      attempt_id: r.attemptId,
      signed_at: r.signedAt.toISOString(),
      time_to_sign_seconds: r.timeToSignSeconds,
      signed_with_critical_error: r.signedWithCriticalError,
      score: {
        detection_rate: r.score.detectionRate,
        critical_catch_rate: r.score.criticalCatchRate,
        type_accuracy: r.score.typeAccuracy,
        false_flags: r.score.falseFlags.length,
        errors_caught: r.score.perError.filter((p) => p.caught).length,
        errors_planted: r.score.perError.length,
      },
      debrief_comment: r.debriefComment,
    });
  } catch (err) {
    const e = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: e.message ?? "error" },
      { status: e.statusCode ?? 500 },
    );
  }
}
