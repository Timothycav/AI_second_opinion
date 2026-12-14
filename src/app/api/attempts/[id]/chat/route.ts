import { NextResponse } from "next/server";
import { z } from "zod";

import { loadOwnedAttempt } from "@/lib/attempts/server";
import { loadChatHistory, sendChatTurn } from "@/lib/chat/service";
import { requireSession } from "@/lib/server/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ChatInput = z.object({
  message: z.string().min(1).max(4000),
});

/**
 * POST /api/attempts/:id/chat
 *
 * Student sends a chat message to the "Ask the AI" panel. The handler:
 *   - authenticates and authorizes the student against the attempt
 *   - refuses once the attempt is submitted
 *   - runs the guardrail pipeline (sanitize → prompt → LLM → redact → log)
 *   - returns the (possibly redacted) assistant reply
 *
 * The response body never contains the raw model text if redaction fired —
 * only the safe refusal message plus a `blocked: true` flag. This is the only
 * place in the app that lets a student influence an LLM call.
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
  const parsed = ChatInput.safeParse(body);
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

  const result = await sendChatTurn({
    attempt: loaded.attempt,
    caseRow: loaded.case,
    rawMessage: parsed.data.message,
  });

  if (!result.ok) {
    const status =
      result.error === "empty_message"
        ? 400
        : result.error === "turn_cap_reached"
          ? 429
          : 502;
    return NextResponse.json(
      { error: result.error, detail: result.detail },
      { status },
    );
  }

  return NextResponse.json(
    {
      reply: result.reply,
      turn: result.turnIndex,
      blocked: result.blocked,
    },
    { status: 200 },
  );
}

/**
 * GET /api/attempts/:id/chat
 *
 * Returns the chat transcript the student can see. `chat_blocked` turns are
 * intentionally omitted — they never reached the UI in the first place and
 * showing them would defeat the redaction.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireSession("student");
  const { id } = await params;

  const loaded = await loadOwnedAttempt(id, session.uid);
  if (!loaded.ok) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const turns = await loadChatHistory(loaded.attempt.id);
  return NextResponse.json({ turns }, { status: 200 });
}
