import { NextResponse } from "next/server";

import { requireSession } from "@/lib/server/auth/session";
import { startOrResumeAttempt } from "@/lib/attempts/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /student/attempts/start
 *
 * Form target from the case list — accepts `case_id` (authored slug) and
 * redirects into the attempt page. Keeps the list page a pure server form so
 * no client JS is needed just to start.
 */
export async function POST(req: Request) {
  const session = await requireSession("student");

  const form = await req.formData();
  const caseId = String(form.get("case_id") ?? "").trim();
  if (!caseId) {
    return NextResponse.redirect(new URL("/student", req.url), { status: 303 });
  }

  const result = await startOrResumeAttempt({
    userId: session.uid,
    caseSlug: caseId,
  });
  if (!result.ok) {
    return NextResponse.redirect(
      new URL(`/student?error=${encodeURIComponent(result.error)}`, req.url),
      { status: 303 },
    );
  }
  return NextResponse.redirect(
    new URL(`/student/attempts/${result.attempt.id}`, req.url),
    { status: 303 },
  );
}
