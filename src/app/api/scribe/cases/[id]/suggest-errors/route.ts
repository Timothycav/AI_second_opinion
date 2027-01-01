import { NextResponse } from "next/server";

import { requireSession } from "@/lib/server/auth/session";
import { loadScribeCaseByIdOrSlug } from "@/lib/scribe/server";
import { suggestErrors } from "@/lib/scribe/seed-candidates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/scribe/cases/:id/suggest-errors
 *
 * Faculty-only. Calls Claude for 3–5 candidate planted errors. UI is hidden
 * behind FEATURE_SCRIBE_SUGGEST_ERRORS but the route ships in MVP so it's
 * ready to wire on.
 *
 * NOTE: The feature flag guards the UI, not the API — a faculty caller with
 * the right session can always hit this endpoint for exploratory authoring.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await requireSession("faculty");
  const { id } = await params;
  const c = await loadScribeCaseByIdOrSlug(id);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  const result = await suggestErrors({
    note_type: c.noteType,
    gold_note: c.goldNote,
    transcript: c.transcript,
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message ?? null },
      { status: 502 },
    );
  }
  return NextResponse.json({ candidates: result.candidates });
}
