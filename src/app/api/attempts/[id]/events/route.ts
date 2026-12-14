import { NextResponse } from "next/server";

import { requireSession } from "@/lib/server/auth/session";
import { appendEvent, loadOwnedAttempt } from "@/lib/attempts/server";
import { AttemptEventInput } from "@/lib/attempts/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/attempts/:id/events
 *
 * Append an action-log event. The client sends one of these every time the
 * student reveals hidden data, opens the reference, or touches the chat.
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
  const parsed = AttemptEventInput.safeParse(body);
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
  if (loaded.attempt.submittedAt) {
    return NextResponse.json(
      { error: "attempt already submitted" },
      { status: 409 },
    );
  }

  await appendEvent({
    attemptId: loaded.attempt.id,
    kind: parsed.data.kind,
    payload: parsed.data.payload,
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}
