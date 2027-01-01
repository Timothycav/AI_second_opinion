import { NextResponse } from "next/server";

import { requireSession } from "@/lib/server/auth/session";
import { loadDebrief } from "@/lib/scribe/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/scribe/attempts/:id/debrief
 * Student-only. Returns the debrief payload for a signed attempt. 404 if the
 * attempt is not signed or not owned by the session user.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireSession("student");
  const { id } = await params;
  const payload = await loadDebrief({ attemptId: id, userId: session.uid });
  if (!payload) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(payload);
}
