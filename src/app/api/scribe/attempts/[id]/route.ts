import { NextResponse } from "next/server";

import { requireSession } from "@/lib/server/auth/session";
import {
  listFlags,
  loadAttempt,
  toStudentProjection,
} from "@/lib/scribe/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/scribe/attempts/:id
 *
 * Student-only. Returns the student's own attempt with the student-projection
 * case payload and the current flag list.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireSession("student");
  const { id } = await params;
  const loaded = await loadAttempt({ attemptId: id, userId: session.uid });
  if (!loaded) return NextResponse.json({ error: "not found" }, { status: 404 });
  const flags = await listFlags(loaded.attempt.id);
  return NextResponse.json({
    attempt: loaded.attempt,
    case: toStudentProjection(loaded.case),
    flags,
  });
}
