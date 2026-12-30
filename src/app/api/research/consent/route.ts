import { NextResponse, type NextRequest } from "next/server";

import { getSessionVerified } from "@/lib/server/auth/session";
import { recordConsent, ResearchConsentError } from "@/lib/research/consent";
import { ResearchIdSaltMissingError } from "@/lib/research/ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/research/consent
 *
 * Body: { courseId: string, consented: boolean }
 *
 * Writes an append-only row to research_consents. The server infers the user
 * from the session cookie — never trust a userId sent in the body.
 */
export async function POST(req: NextRequest) {
  const session = await getSessionVerified();
  if (!session) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  if (session.role !== "student") {
    return NextResponse.json({ error: "Students only." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = body as { courseId?: unknown; consented?: unknown };
  const courseId =
    typeof parsed.courseId === "string" && parsed.courseId.length > 0
      ? parsed.courseId
      : null;
  const consented = typeof parsed.consented === "boolean" ? parsed.consented : null;
  if (!courseId || consented === null) {
    return NextResponse.json(
      { error: "courseId and consented are required." },
      { status: 400 },
    );
  }

  try {
    const status = await recordConsent({
      userId: session.uid,
      courseId,
      consented,
    });
    return NextResponse.json({
      ok: true,
      consented: status.consented,
      decidedAt: status.decidedAt.toISOString(),
    });
  } catch (err) {
    if (err instanceof ResearchConsentError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof ResearchIdSaltMissingError) {
      console.error("[research/consent]", err);
      return NextResponse.json(
        { error: "Research export is not configured on this server." },
        { status: 500 },
      );
    }
    console.error("[research/consent] unexpected", err);
    return NextResponse.json({ error: "Internal error." }, { status: 500 });
  }
}
