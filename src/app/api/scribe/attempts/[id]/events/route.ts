import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSession } from "@/lib/server/auth/session";
import { loadAttempt, logEvent } from "@/lib/scribe/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = [
  "transcript_search",
  "transcript_line_viewed",
  "flag_added",
  "flag_removed",
  "scroll_progress",
  "note_scrolled_to_bottom",
  "sign_attempted",
  "signed",
  "debrief_viewed",
] as const;

const EventBody = z.object({
  kind: z.enum(KINDS),
  payload: z.record(z.unknown()).optional(),
});

/**
 * POST /api/scribe/attempts/:id/events
 * Student-only. Append to the scribe_attempt_events log. Used for the scroll
 * gate (note_scrolled_to_bottom) and research counters.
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
  const parsed = EventBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const loaded = await loadAttempt({ attemptId: id, userId: session.uid });
  if (!loaded) return NextResponse.json({ error: "not found" }, { status: 404 });
  await logEvent({
    attemptId: id,
    kind: parsed.data.kind,
    payload: parsed.data.payload,
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}
